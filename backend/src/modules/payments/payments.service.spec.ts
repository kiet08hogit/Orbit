import { Test, TestingModule } from '@nestjs/testing';
import { NotFoundException, BadRequestException, BadGatewayException } from '@nestjs/common';
import { PaymentsService } from './payments.service';
import { PrismaService } from '../../database/prisma.service';
import { TransactionsService } from '../transactions/transactions.service';
import { NotificationsService } from '../notifications/notifications.service';
import { CACHE_MANAGER } from '@nestjs/cache-manager';
import { checkoutCancelWhere, listingHeldByCheckout, listingWithNoOpenCheckout, WEBHOOK_CANCELLABLE_ORDER_STATUSES } from '../../common/checkout-hold';

const mockStripe = {
  accounts: {
    create: jest.fn(),
    retrieve: jest.fn(),
  },
  accountLinks: {
    create: jest.fn(),
  },
  paymentIntents: {
    create: jest.fn(),
    capture: jest.fn(),
    retrieve: jest.fn(),
    cancel: jest.fn(),
  },
  refunds: {
    create: jest.fn(),
  },
  webhooks: {
    constructEvent: jest.fn(),
  },
};

// PaymentsService does `new (require('stripe'))(...)`, so return our mock from the constructor.
jest.mock('stripe', () => jest.fn().mockImplementation(() => mockStripe));

describe('PaymentsService', () => {
  let service: PaymentsService;
  let prisma: any;
  let notificationsService: any;
  let cache: { clear: jest.Mock };
  const originalWebhookSecret = process.env.STRIPE_WEBHOOK_SECRET;

  beforeEach(async () => {
    const mockPrisma: any = {
      user: {
        findUnique: jest.fn(),
        update: jest.fn(),
      },
      listing: {
        findUnique: jest.fn(),
        update: jest.fn(),
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      },
      offer: {
        findFirst: jest.fn(),
      },
      transaction: {
        findUnique: jest.fn(),
        findFirst: jest.fn(),
        findMany: jest.fn().mockResolvedValue([]),
        create: jest.fn(),
        update: jest.fn(),
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      },
      conversation: {
        findFirst: jest.fn(),
        create: jest.fn(),
      },
      message: {
        findFirst: jest.fn().mockResolvedValue(null),
        create: jest.fn(),
      },
      notification: {
        findFirst: jest.fn().mockResolvedValue(null),
      },
      $transaction: jest.fn(async (arg: unknown) => {
        if (typeof arg === 'function') return (arg as (tx: typeof mockPrisma) => unknown)(mockPrisma);
        return Promise.all(arg as unknown[]);
      }),
    };

    cache = { clear: jest.fn() };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        PaymentsService,
        { provide: PrismaService, useValue: mockPrisma },
        { provide: TransactionsService, useValue: {} },
        { provide: NotificationsService, useValue: { createNotification: jest.fn() } },
        { provide: CACHE_MANAGER, useValue: cache },
      ],
    }).compile();

    service = module.get<PaymentsService>(PaymentsService);
    prisma = module.get(PrismaService);
    notificationsService = module.get(NotificationsService);
  });

  afterEach(() => {
    jest.clearAllMocks();
    process.env.STRIPE_WEBHOOK_SECRET = originalWebhookSecret;
  });

  describe('createStripeConnectAccount', () => {
    it('creates an Express account for a new seller and stores its id', async () => {
      prisma.user.findUnique.mockResolvedValueOnce({ id: 'u1', email: 'a@uni.edu', stripeAccountId: null });
      mockStripe.accounts.create.mockResolvedValueOnce({ id: 'acct_new' });
      mockStripe.accountLinks.create.mockResolvedValueOnce({ url: 'https://connect.stripe.com/onboard' });

      const result = await service.createStripeConnectAccount('clerk_1');

      expect(result).toEqual({ url: 'https://connect.stripe.com/onboard' });
      expect(mockStripe.accounts.create).toHaveBeenCalledWith(
        expect.objectContaining({ type: 'express', email: 'a@uni.edu' }),
      );
      expect(prisma.user.update).toHaveBeenCalledWith({
        where: { id: 'u1' },
        data: { stripeAccountId: 'acct_new' },
      });
      expect(mockStripe.accountLinks.create).toHaveBeenCalledWith(
        expect.objectContaining({ account: 'acct_new', type: 'account_onboarding' }),
      );
    });

    it('reuses an existing account instead of creating a second one', async () => {
      prisma.user.findUnique.mockResolvedValueOnce({ id: 'u1', stripeAccountId: 'acct_existing' });
      mockStripe.accountLinks.create.mockResolvedValueOnce({ url: 'https://connect.stripe.com/resume' });

      await service.createStripeConnectAccount('clerk_1');

      expect(mockStripe.accounts.create).not.toHaveBeenCalled();
      expect(prisma.user.update).not.toHaveBeenCalled();
      expect(mockStripe.accountLinks.create).toHaveBeenCalledWith(
        expect.objectContaining({ account: 'acct_existing' }),
      );
    });

    it('throws NotFound for an unknown user', async () => {
      prisma.user.findUnique.mockResolvedValueOnce(null);
      await expect(service.createStripeConnectAccount('nobody')).rejects.toThrow(NotFoundException);
    });
  });

  describe('verifyStripeConnect', () => {
    it('returns linked: false when the user has no Stripe account', async () => {
      prisma.user.findUnique.mockResolvedValueOnce({ id: 'u1', stripeAccountId: null });

      await expect(service.verifyStripeConnect('clerk_1')).resolves.toEqual({ linked: false });
      expect(mockStripe.accounts.retrieve).not.toHaveBeenCalled();
    });

    it('marks the account linked once onboarding is complete and payouts are enabled', async () => {
      prisma.user.findUnique.mockResolvedValueOnce({ id: 'u1', stripeAccountId: 'acct_1', stripeAccountLinked: false });
      mockStripe.accounts.retrieve.mockResolvedValueOnce({ details_submitted: true, payouts_enabled: true });

      await expect(service.verifyStripeConnect('clerk_1')).resolves.toEqual({ linked: true });
      expect(prisma.user.update).toHaveBeenCalledWith({
        where: { id: 'u1' },
        data: { stripeAccountLinked: true },
      });
    });

    it('returns linked: false while payouts are not enabled', async () => {
      prisma.user.findUnique.mockResolvedValueOnce({ id: 'u1', stripeAccountId: 'acct_1', stripeAccountLinked: false });
      mockStripe.accounts.retrieve.mockResolvedValueOnce({ details_submitted: true, payouts_enabled: false });

      await expect(service.verifyStripeConnect('clerk_1')).resolves.toEqual({ linked: false });
      expect(prisma.user.update).not.toHaveBeenCalled();
    });
  });

  describe('createPaymentIntent', () => {
    const buyer = { id: 'buyer_db', clerkUserId: 'buyer_clerk' };
    const listing = {
      id: 'listing_1',
      sellerId: 'seller_db',
      price: 25.5,
      status: 'ACTIVE',
      acceptsProtectedPayment: true,
      seller: { stripeAccountLinked: true, stripeAccountId: 'acct_seller' },
    };

    it('creates a manual-capture PaymentIntent routed to the seller', async () => {
      prisma.user.findUnique.mockResolvedValueOnce(buyer);
      prisma.listing.findUnique.mockResolvedValueOnce(listing);
      prisma.offer.findFirst.mockResolvedValueOnce(null);
      mockStripe.paymentIntents.create.mockResolvedValueOnce({ id: 'pi_1', client_secret: 'secret_1' });

      const result = await service.createPaymentIntent(buyer.clerkUserId, listing.id);

      expect(result).toEqual({ clientSecret: 'secret_1', paymentIntentId: 'pi_1' });
      expect(mockStripe.paymentIntents.create).toHaveBeenCalledWith(
        expect.objectContaining({
          amount: 2550,
          currency: 'usd',
          capture_method: 'manual',
          transfer_data: { destination: 'acct_seller' },
        }),
      );
      expect(prisma.$transaction).toHaveBeenCalled();
      expect(prisma.listing.updateMany).toHaveBeenCalledWith({
        where: { id: listing.id, status: 'ACTIVE' },
        data: { status: 'PENDING_PAYMENT' },
      });
      expect(prisma.transaction.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          paymentMethod: 'STRIPE',
          paymentStatus: 'UNPAID',
          stripePaymentIntentId: 'pi_1',
          amount: 2550,
        }),
      });
    });

    it('charges the accepted offer price instead of the listing price', async () => {
      prisma.user.findUnique.mockResolvedValueOnce(buyer);
      prisma.listing.findUnique.mockResolvedValueOnce(listing);
      prisma.offer.findFirst.mockResolvedValueOnce({ price: 20 });
      mockStripe.paymentIntents.create.mockResolvedValueOnce({ id: 'pi_1', client_secret: 'secret_1' });

      await service.createPaymentIntent(buyer.clerkUserId, listing.id);

      expect(mockStripe.paymentIntents.create).toHaveBeenCalledWith(expect.objectContaining({ amount: 2000 }));
    });

    it('rejects buying your own listing', async () => {
      prisma.user.findUnique.mockResolvedValueOnce({ ...buyer, id: listing.sellerId });
      prisma.listing.findUnique.mockResolvedValueOnce(listing);

      await expect(service.createPaymentIntent(buyer.clerkUserId, listing.id))
        .rejects.toThrow('Cannot buy your own listing');
      expect(mockStripe.paymentIntents.create).not.toHaveBeenCalled();
    });

    it.each(['SOLD', 'RESERVED', 'PENDING_PAYMENT'])('rejects a listing that is %s', async (status) => {
      prisma.user.findUnique.mockResolvedValueOnce(buyer);
      prisma.listing.findUnique.mockResolvedValueOnce({ ...listing, status });

      await expect(service.createPaymentIntent(buyer.clerkUserId, listing.id)).rejects.toThrow(BadRequestException);
      expect(mockStripe.paymentIntents.create).not.toHaveBeenCalled();
    });

    it('rejects listings that do not accept protected payments', async () => {
      prisma.user.findUnique.mockResolvedValueOnce(buyer);
      prisma.listing.findUnique.mockResolvedValueOnce({ ...listing, acceptsProtectedPayment: false });

      await expect(service.createPaymentIntent(buyer.clerkUserId, listing.id))
        .rejects.toThrow('This listing does not accept protected payments');
    });

    it('rejects when the seller has not finished Stripe onboarding', async () => {
      prisma.user.findUnique.mockResolvedValueOnce(buyer);
      prisma.listing.findUnique.mockResolvedValueOnce({
        ...listing,
        seller: { stripeAccountLinked: false, stripeAccountId: 'acct_seller' },
      });

      await expect(service.createPaymentIntent(buyer.clerkUserId, listing.id))
        .rejects.toThrow('Seller has not connected their bank account yet');
      expect(mockStripe.paymentIntents.create).not.toHaveBeenCalled();
    });

    it('throws NotFound for an unknown buyer or listing', async () => {
      prisma.user.findUnique.mockResolvedValueOnce(null);
      await expect(service.createPaymentIntent('nobody', listing.id)).rejects.toThrow(NotFoundException);

      prisma.user.findUnique.mockResolvedValueOnce(buyer);
      prisma.listing.findUnique.mockResolvedValueOnce(null);
      await expect(service.createPaymentIntent(buyer.clerkUserId, 'missing')).rejects.toThrow(NotFoundException);
    });

    it('returns the same buyer checkout secret while the hold is still open', async () => {
      prisma.user.findUnique.mockResolvedValueOnce(buyer);
      prisma.listing.findUnique.mockResolvedValueOnce({ ...listing, status: 'PENDING_PAYMENT' });
      prisma.transaction.findFirst.mockResolvedValueOnce({
        id: 'tx_open',
        stripePaymentIntentId: 'pi_open',
        createdAt: new Date(),
      });
      mockStripe.paymentIntents.retrieve.mockResolvedValueOnce({
        id: 'pi_open',
        client_secret: 'secret_open',
        status: 'requires_payment_method',
      });

      await expect(service.createPaymentIntent(buyer.clerkUserId, listing.id)).resolves.toEqual({
        clientSecret: 'secret_open',
        paymentIntentId: 'pi_open',
      });
      expect(mockStripe.paymentIntents.create).not.toHaveBeenCalled();
    });

    it('cancels an abandoned checkout and lets the same buyer start again', async () => {
      prisma.user.findUnique.mockResolvedValueOnce(buyer);
      prisma.transaction.findMany.mockResolvedValueOnce([{
        id: 'tx_old',
        listingId: listing.id,
        stripePaymentIntentId: 'pi_old',
      }]);
      mockStripe.paymentIntents.retrieve
        .mockResolvedValueOnce({ id: 'pi_old', status: 'requires_payment_method' })
        .mockResolvedValueOnce({ id: 'pi_old', status: 'requires_payment_method' })
        .mockResolvedValueOnce({ id: 'pi_old', status: 'canceled' });
      prisma.listing.findUnique.mockResolvedValueOnce(listing);
      prisma.offer.findFirst.mockResolvedValueOnce(null);
      mockStripe.paymentIntents.create.mockResolvedValueOnce({ id: 'pi_new', client_secret: 'secret_new' });

      const result = await service.createPaymentIntent(buyer.clerkUserId, listing.id);

      expect(mockStripe.paymentIntents.retrieve).toHaveBeenCalledWith('pi_old');
      expect(mockStripe.paymentIntents.cancel).toHaveBeenCalledWith('pi_old');
      expect(prisma.$transaction).toHaveBeenCalled();
      expect(prisma.listing.updateMany).toHaveBeenCalledWith({
        where: listingWithNoOpenCheckout(listing.id, 'PENDING_PAYMENT'),
        data: { status: 'ACTIVE' },
      });
      expect(result).toEqual({ clientSecret: 'secret_new', paymentIntentId: 'pi_new' });
    });

    it('lets another buyer reserve a listing after an abandoned checkout expires', async () => {
      prisma.user.findUnique.mockResolvedValueOnce(buyer);
      prisma.transaction.findMany.mockResolvedValueOnce([{
        id: 'tx_old',
        listingId: listing.id,
        stripePaymentIntentId: 'pi_old',
      }]);
      mockStripe.paymentIntents.retrieve
        .mockResolvedValueOnce({ id: 'pi_old', status: 'requires_payment_method' })
        .mockResolvedValueOnce({ id: 'pi_old', status: 'requires_payment_method' })
        .mockResolvedValueOnce({ id: 'pi_old', status: 'canceled' });
      prisma.listing.findUnique.mockResolvedValueOnce(listing);
      prisma.offer.findFirst.mockResolvedValueOnce(null);
      mockStripe.paymentIntents.create.mockResolvedValueOnce({ id: 'pi_other', client_secret: 'secret_other' });

      await expect(service.createPaymentIntent(buyer.clerkUserId, listing.id)).resolves.toEqual({
        clientSecret: 'secret_other',
        paymentIntentId: 'pi_other',
      });
      expect(prisma.transaction.findMany).toHaveBeenCalledWith({
        where: expect.objectContaining({
          listingId: listing.id,
          orderStatus: 'PENDING_PAYMENT',
          paymentStatus: 'UNPAID',
        }),
      });
    });

    it('leaves a capturable abandoned checkout in place without canceling the hold', async () => {
      prisma.user.findUnique.mockResolvedValueOnce(buyer);
      prisma.transaction.findMany.mockResolvedValueOnce([{
        id: 'tx_old',
        listingId: listing.id,
        stripePaymentIntentId: 'pi_old',
      }]);
      mockStripe.paymentIntents.retrieve
        .mockResolvedValueOnce({ id: 'pi_old', status: 'requires_capture' })
        .mockResolvedValueOnce({ id: 'pi_old', status: 'requires_capture', client_secret: 'secret_old' });
      prisma.listing.findUnique.mockResolvedValueOnce({ ...listing, status: 'PENDING_PAYMENT' });
      prisma.transaction.findFirst.mockResolvedValueOnce({
        id: 'tx_old',
        stripePaymentIntentId: 'pi_old',
        createdAt: new Date(),
      });

      await expect(service.createPaymentIntent(buyer.clerkUserId, listing.id)).resolves.toEqual({
        clientSecret: 'secret_old',
        paymentIntentId: 'pi_old',
      });
      expect(mockStripe.paymentIntents.retrieve).toHaveBeenCalledWith('pi_old');
      expect(mockStripe.paymentIntents.cancel).not.toHaveBeenCalled();
      expect(prisma.transaction.updateMany).not.toHaveBeenCalled();
      expect(prisma.listing.updateMany).not.toHaveBeenCalled();
      expect(mockStripe.paymentIntents.create).not.toHaveBeenCalled();
    });

    it('leaves an abandoned checkout in place when the PaymentIntent becomes capturable before cancel', async () => {
      prisma.user.findUnique.mockResolvedValueOnce(buyer);
      prisma.transaction.findMany.mockResolvedValueOnce([{
        id: 'tx_old',
        listingId: listing.id,
        stripePaymentIntentId: 'pi_old',
      }]);
      mockStripe.paymentIntents.retrieve
        .mockResolvedValueOnce({ id: 'pi_old', status: 'requires_payment_method' })
        .mockResolvedValueOnce({ id: 'pi_old', status: 'requires_capture' });
      prisma.listing.findUnique.mockResolvedValueOnce({ ...listing, status: 'PENDING_PAYMENT' });
      prisma.transaction.findFirst.mockResolvedValueOnce({
        id: 'tx_old',
        stripePaymentIntentId: 'pi_old',
        createdAt: new Date(),
      });
      mockStripe.paymentIntents.retrieve.mockResolvedValueOnce({
        id: 'pi_old',
        status: 'requires_capture',
        client_secret: 'secret_old',
      });

      await expect(service.createPaymentIntent(buyer.clerkUserId, listing.id)).resolves.toEqual({
        clientSecret: 'secret_old',
        paymentIntentId: 'pi_old',
      });
      expect(mockStripe.paymentIntents.cancel).not.toHaveBeenCalled();
      expect(prisma.transaction.updateMany).not.toHaveBeenCalled();
      expect(prisma.listing.updateMany).not.toHaveBeenCalled();
      expect(mockStripe.paymentIntents.create).not.toHaveBeenCalled();
    });

    it('cancels a canceled same-buyer checkout and starts a new PaymentIntent', async () => {
      prisma.user.findUnique.mockResolvedValueOnce(buyer);
      prisma.listing.findUnique
        .mockResolvedValueOnce({ ...listing, status: 'PENDING_PAYMENT' })
        .mockResolvedValueOnce(listing);
      prisma.transaction.findFirst.mockResolvedValueOnce({
        id: 'tx_open',
        listingId: listing.id,
        stripePaymentIntentId: 'pi_canceled',
        createdAt: new Date(),
      });
      mockStripe.paymentIntents.retrieve
        .mockResolvedValueOnce({ id: 'pi_canceled', status: 'canceled', client_secret: 'secret_canceled' })
        .mockResolvedValueOnce({ id: 'pi_canceled', status: 'canceled' });
      prisma.offer.findFirst.mockResolvedValueOnce(null);
      mockStripe.paymentIntents.create.mockResolvedValueOnce({ id: 'pi_new', client_secret: 'secret_new' });

      await expect(service.createPaymentIntent(buyer.clerkUserId, listing.id)).resolves.toEqual({
        clientSecret: 'secret_new',
        paymentIntentId: 'pi_new',
      });
      expect(mockStripe.paymentIntents.cancel).not.toHaveBeenCalled();
      expect(prisma.transaction.updateMany).toHaveBeenCalledWith({
        where: { id: 'tx_open', orderStatus: 'PENDING_PAYMENT', paymentStatus: 'UNPAID' },
        data: { orderStatus: 'CANCELLED', paymentStatus: 'UNPAID' },
      });
      expect(prisma.listing.updateMany).toHaveBeenCalledWith({
        where: listingWithNoOpenCheckout(listing.id, 'PENDING_PAYMENT'),
        data: { status: 'ACTIVE' },
      });
      expect(mockStripe.paymentIntents.create).toHaveBeenCalled();
    });

    it('relists an abandoned checkout when Stripe already canceled the PaymentIntent', async () => {
      prisma.user.findUnique.mockResolvedValueOnce(buyer);
      prisma.transaction.findMany.mockResolvedValueOnce([{
        id: 'tx_old',
        listingId: listing.id,
        stripePaymentIntentId: 'pi_old',
      }]);
      mockStripe.paymentIntents.retrieve.mockResolvedValueOnce({ id: 'pi_old', status: 'canceled' });
      prisma.listing.findUnique.mockResolvedValueOnce(listing);
      prisma.offer.findFirst.mockResolvedValueOnce(null);
      mockStripe.paymentIntents.create.mockResolvedValueOnce({ id: 'pi_new', client_secret: 'secret_new' });

      await expect(service.createPaymentIntent(buyer.clerkUserId, listing.id)).resolves.toEqual({
        clientSecret: 'secret_new',
        paymentIntentId: 'pi_new',
      });
      expect(mockStripe.paymentIntents.cancel).not.toHaveBeenCalled();
      expect(prisma.$transaction).toHaveBeenCalled();
      expect(prisma.transaction.updateMany).toHaveBeenCalledWith({
        where: { id: 'tx_old', orderStatus: 'PENDING_PAYMENT', paymentStatus: 'UNPAID' },
        data: { orderStatus: 'CANCELLED', paymentStatus: 'UNPAID' },
      });
      expect(prisma.listing.updateMany).toHaveBeenCalledWith({
        where: listingWithNoOpenCheckout(listing.id, 'PENDING_PAYMENT'),
        data: { status: 'ACTIVE' },
      });
    });

    it('cancels the new PaymentIntent when another buyer already reserved the listing', async () => {
      prisma.user.findUnique.mockResolvedValueOnce(buyer);
      prisma.listing.findUnique.mockResolvedValueOnce(listing);
      prisma.offer.findFirst.mockResolvedValueOnce(null);
      mockStripe.paymentIntents.create.mockResolvedValueOnce({ id: 'pi_race', client_secret: 'secret_race' });
      prisma.listing.updateMany.mockResolvedValueOnce({ count: 0 });

      await expect(service.createPaymentIntent(buyer.clerkUserId, listing.id))
        .rejects.toThrow('Listing is no longer available');
      expect(mockStripe.paymentIntents.cancel).toHaveBeenCalledWith('pi_race');
      expect(prisma.transaction.create).not.toHaveBeenCalled();
    });

    it('cancels the new PaymentIntent and restores the listing when checkout create fails', async () => {
      prisma.user.findUnique.mockResolvedValueOnce(buyer);
      prisma.listing.findUnique.mockResolvedValueOnce(listing);
      prisma.offer.findFirst.mockResolvedValueOnce(null);
      mockStripe.paymentIntents.create.mockResolvedValueOnce({ id: 'pi_new', client_secret: 'secret_new' });
      prisma.transaction.create.mockRejectedValueOnce(new Error('write failed'));

      await expect(service.createPaymentIntent(buyer.clerkUserId, listing.id)).rejects.toThrow('write failed');
      expect(mockStripe.paymentIntents.cancel).toHaveBeenCalledWith('pi_new');
      expect(prisma.listing.updateMany).toHaveBeenCalledWith({
        where: listingWithNoOpenCheckout(listing.id, 'PENDING_PAYMENT'),
        data: { status: 'ACTIVE' },
      });
    });

    it('holds the listing and creates the checkout in one database transaction', async () => {
      prisma.user.findUnique.mockResolvedValueOnce(buyer);
      prisma.listing.findUnique.mockResolvedValueOnce(listing);
      prisma.offer.findFirst.mockResolvedValueOnce(null);
      mockStripe.paymentIntents.create.mockResolvedValueOnce({ id: 'pi_1', client_secret: 'secret_1' });

      await service.createPaymentIntent(buyer.clerkUserId, listing.id);

      expect(prisma.$transaction).toHaveBeenCalledTimes(1);
      expect(prisma.listing.updateMany).toHaveBeenCalledWith({
        where: { id: listing.id, status: 'ACTIVE' },
        data: { status: 'PENDING_PAYMENT' },
      });
      expect(prisma.transaction.create).toHaveBeenCalled();
    });
  });

  describe('capturePaymentAndPayout', () => {
    const heldTx = {
      id: 'tx_1',
      listingId: 'listing_1',
      paymentStatus: 'PAID_HELD',
      stripePaymentIntentId: 'pi_1',
      orderStatus: 'MEETING_STARTED',
      meetupCode: '482913',
    };

    it('captures the held payment, completes the transaction and marks the listing SOLD', async () => {
      prisma.transaction.findUnique.mockResolvedValueOnce(heldTx);
      mockStripe.paymentIntents.capture.mockResolvedValueOnce({ id: 'pi_1', status: 'succeeded' });

      const result = await service.capturePaymentAndPayout(heldTx.id, heldTx.meetupCode);

      expect(result.success).toBe(true);
      expect(mockStripe.paymentIntents.capture).toHaveBeenCalledWith('pi_1');
      expect(prisma.transaction.updateMany).toHaveBeenCalledWith({
        where: { id: heldTx.id, paymentStatus: 'PAID_HELD' },
        data: { paymentStatus: 'RELEASED_TO_SELLER', orderStatus: 'COMPLETED' },
      });
      expect(prisma.listing.updateMany).toHaveBeenCalledWith({
        where: listingHeldByCheckout(heldTx.listingId, heldTx.id, 'RESERVED'),
        data: { status: 'SOLD' },
      });
    });

    it('refuses to capture when the payment is not held', async () => {
      prisma.transaction.findUnique.mockResolvedValueOnce({ ...heldTx, paymentStatus: 'UNPAID' });

      await expect(service.capturePaymentAndPayout(heldTx.id, heldTx.meetupCode)).rejects.toThrow('Payment is not currently held');
      expect(mockStripe.paymentIntents.capture).not.toHaveBeenCalled();
    });

    it('refuses to capture without a PaymentIntent id', async () => {
      prisma.transaction.findUnique.mockResolvedValueOnce({ ...heldTx, stripePaymentIntentId: null });

      await expect(service.capturePaymentAndPayout(heldTx.id, heldTx.meetupCode)).rejects.toThrow('No Stripe PaymentIntent associated');
    });

    it('throws NotFound for an unknown transaction', async () => {
      prisma.transaction.findUnique.mockResolvedValueOnce(null);
      await expect(service.capturePaymentAndPayout('missing', heldTx.meetupCode)).rejects.toThrow(NotFoundException);
    });

    it('does not complete the sale when the Stripe capture fails', async () => {
      prisma.transaction.findUnique.mockResolvedValueOnce(heldTx);
      mockStripe.paymentIntents.capture.mockRejectedValueOnce(new Error('card_declined'));

      await expect(service.capturePaymentAndPayout(heldTx.id, heldTx.meetupCode)).rejects.toBeInstanceOf(BadGatewayException);
      expect(prisma.transaction.updateMany).not.toHaveBeenCalled();
      expect(prisma.listing.updateMany).not.toHaveBeenCalled();
    });

    it('does not capture when the live meetup code no longer matches', async () => {
      prisma.transaction.findUnique.mockResolvedValueOnce({ ...heldTx, meetupCode: '111111' });

      await expect(service.capturePaymentAndPayout(heldTx.id, '482913'))
        .rejects.toThrow('This reservation can no longer be verified');
      expect(mockStripe.paymentIntents.capture).not.toHaveBeenCalled();
    });

    it('does not capture when the live order is no longer meeting started', async () => {
      prisma.transaction.findUnique.mockResolvedValueOnce({ ...heldTx, orderStatus: 'PAID_PENDING_MEETUP' });

      await expect(service.capturePaymentAndPayout(heldTx.id, heldTx.meetupCode))
        .rejects.toThrow('This reservation can no longer be verified');
      expect(mockStripe.paymentIntents.capture).not.toHaveBeenCalled();
    });

    it('does not report a failed capture when the database update fails after Stripe captured', async () => {
      prisma.transaction.findUnique.mockResolvedValueOnce(heldTx);
      mockStripe.paymentIntents.capture.mockResolvedValueOnce({ id: 'pi_1', status: 'succeeded' });
      const dbError = new Error('connection lost');
      prisma.$transaction.mockRejectedValueOnce(dbError);
      const consoleError = jest.spyOn(console, 'error').mockImplementation(() => undefined);

      const attempt = service.capturePaymentAndPayout(heldTx.id, heldTx.meetupCode);

      await expect(attempt).rejects.toBe(dbError);
      await expect(attempt).rejects.not.toBeInstanceOf(BadGatewayException);
      expect(consoleError).toHaveBeenCalledWith(expect.stringContaining('Stripe capture succeeded for PaymentIntent pi_1'));
      consoleError.mockRestore();
    });
  });

  describe('handleWebhook', () => {
    const body = Buffer.from('{}');
    const tx = { id: 'tx_1', listingId: 'listing_1', buyerId: 'buyer_db', sellerId: 'seller_db', orderStatus: 'PENDING_PAYMENT', paymentStatus: 'UNPAID', createdAt: new Date('2026-12-23T12:00:00Z') };

    beforeEach(() => {
      process.env.STRIPE_WEBHOOK_SECRET = 'whsec_test';
    });

    it('rejects events with an invalid signature', async () => {
      mockStripe.webhooks.constructEvent.mockImplementationOnce(() => {
        throw new Error('No signatures found matching the expected signature');
      });

      await expect(service.handleWebhook('bad_sig', body)).rejects.toThrow(BadRequestException);
      expect(prisma.transaction.findUnique).not.toHaveBeenCalled();
    });

    it('verifies the signature against the configured secret', async () => {
      mockStripe.webhooks.constructEvent.mockReturnValueOnce({ type: 'customer.created', data: { object: {} } });

      await expect(service.handleWebhook('sig', body)).resolves.toEqual({ received: true });
      expect(mockStripe.webhooks.constructEvent).toHaveBeenCalledWith(body, 'sig', 'whsec_test');
    });

    it('moves funds to PAID_HELD and reserves the listing when the payment is authorized', async () => {
      mockStripe.webhooks.constructEvent.mockReturnValueOnce({
        type: 'payment_intent.amount_capturable_updated',
        data: { object: { id: 'pi_1' } },
      });
      prisma.transaction.findUnique
        .mockResolvedValueOnce(tx)
        .mockResolvedValueOnce({ ...tx, orderStatus: 'PAID_PENDING_MEETUP', paymentStatus: 'PAID_HELD' });
      prisma.conversation.findFirst.mockResolvedValueOnce(null);
      prisma.conversation.create.mockResolvedValueOnce({ id: 'conv_1' });
      prisma.user.findUnique.mockResolvedValueOnce({ id: 'buyer_db', name: 'Alex' });
      prisma.listing.findUnique.mockResolvedValueOnce({ id: 'listing_1', title: 'Desk lamp' });

      await service.handleWebhook('sig', body);

      expect(prisma.transaction.findUnique).toHaveBeenCalledWith({ where: { stripePaymentIntentId: 'pi_1' } });
      expect(prisma.transaction.updateMany).toHaveBeenCalledWith({
        where: { id: tx.id, orderStatus: 'PENDING_PAYMENT' },
        data: { paymentStatus: 'PAID_HELD', orderStatus: 'PAID_PENDING_MEETUP' },
      });
      expect(prisma.listing.updateMany).toHaveBeenCalledWith({
        where: listingHeldByCheckout(tx.listingId, tx.id, 'PENDING_PAYMENT'),
        data: { status: 'RESERVED' },
      });
      expect(notificationsService.createNotification).toHaveBeenCalledWith(
        expect.objectContaining({ userId: tx.sellerId, type: 'PURCHASE' }),
      );
      expect(prisma.message.create).toHaveBeenCalledWith({
        data: expect.objectContaining({ senderId: tx.buyerId, conversationId: 'conv_1' }),
      });
    });

    it('reuses an existing buyer/seller conversation', async () => {
      mockStripe.webhooks.constructEvent.mockReturnValueOnce({
        type: 'payment_intent.amount_capturable_updated',
        data: { object: { id: 'pi_1' } },
      });
      prisma.transaction.findUnique
        .mockResolvedValueOnce(tx)
        .mockResolvedValueOnce({ ...tx, orderStatus: 'PAID_PENDING_MEETUP', paymentStatus: 'PAID_HELD' });
      prisma.conversation.findFirst.mockResolvedValueOnce({ id: 'conv_existing' });
      prisma.user.findUnique.mockResolvedValueOnce(null);
      prisma.listing.findUnique.mockResolvedValueOnce(null);

      await service.handleWebhook('sig', body);

      expect(prisma.conversation.create).not.toHaveBeenCalled();
      expect(prisma.message.create).toHaveBeenCalledWith({
        data: expect.objectContaining({ conversationId: 'conv_existing' }),
      });
    });

    it('cancels the transaction and relists the item when the payment fails', async () => {
      mockStripe.webhooks.constructEvent.mockReturnValueOnce({
        type: 'payment_intent.payment_failed',
        data: { object: { id: 'pi_1' } },
      });
      prisma.transaction.findUnique.mockResolvedValue(tx);

      await service.handleWebhook('sig', body);

      expect(prisma.transaction.updateMany).toHaveBeenCalledWith({
        where: checkoutCancelWhere(tx.id, WEBHOOK_CANCELLABLE_ORDER_STATUSES, false),
        data: { paymentStatus: 'UNPAID', orderStatus: 'CANCELLED' },
      });
      expect(prisma.listing.updateMany).toHaveBeenCalledWith({
        where: listingWithNoOpenCheckout(tx.listingId, ['PENDING_PAYMENT', 'RESERVED']),
        data: { status: 'ACTIVE' },
      });
    });

    it('ignores events for unknown PaymentIntents', async () => {
      mockStripe.webhooks.constructEvent.mockReturnValueOnce({
        type: 'payment_intent.payment_failed',
        data: { object: { id: 'pi_unknown' } },
      });
      prisma.transaction.findUnique.mockResolvedValueOnce(null);

      await expect(service.handleWebhook('sig', body)).resolves.toEqual({ received: true });
      expect(prisma.transaction.updateMany).not.toHaveBeenCalled();
    });

    it('does not reopen a sale that already left pending payment', async () => {
      mockStripe.webhooks.constructEvent.mockReturnValueOnce({
        type: 'payment_intent.amount_capturable_updated',
        data: { object: { id: 'pi_1' } },
      });
      prisma.transaction.findUnique.mockResolvedValue({ ...tx, orderStatus: 'COMPLETED', paymentStatus: 'RELEASED_TO_SELLER' });
      prisma.message.findFirst.mockResolvedValueOnce({ id: 'msg_1' });
      prisma.notification.findFirst.mockResolvedValueOnce({ id: 'notif_1' });

      await service.handleWebhook('sig', body);

      expect(prisma.transaction.updateMany).not.toHaveBeenCalled();
      expect(prisma.listing.updateMany).not.toHaveBeenCalled();
    });

    it('cancels a pending checkout when Stripe reports the PaymentIntent canceled', async () => {
      mockStripe.webhooks.constructEvent.mockReturnValueOnce({
        type: 'payment_intent.canceled',
        data: { object: { id: 'pi_1' } },
      });
      prisma.transaction.findUnique.mockResolvedValue(tx);

      await service.handleWebhook('sig', body);

      expect(prisma.transaction.updateMany).toHaveBeenCalledWith({
        where: checkoutCancelWhere(tx.id, WEBHOOK_CANCELLABLE_ORDER_STATUSES, false),
        data: { paymentStatus: 'UNPAID', orderStatus: 'CANCELLED' },
      });
      expect(prisma.listing.updateMany).toHaveBeenCalledWith({
        where: listingWithNoOpenCheckout(tx.listingId, ['PENDING_PAYMENT', 'RESERVED']),
        data: { status: 'ACTIVE' },
      });
    });

    it('refunds a held checkout when Stripe reports the PaymentIntent canceled', async () => {
      mockStripe.webhooks.constructEvent.mockReturnValueOnce({
        type: 'payment_intent.canceled',
        data: { object: { id: 'pi_1' } },
      });
      prisma.transaction.findUnique.mockResolvedValue({
        ...tx,
        orderStatus: 'PAID_PENDING_MEETUP',
        paymentStatus: 'PAID_HELD',
      });

      await service.handleWebhook('sig', body);

      expect(prisma.transaction.updateMany).toHaveBeenCalledWith({
        where: checkoutCancelWhere(tx.id, WEBHOOK_CANCELLABLE_ORDER_STATUSES, true),
        data: { paymentStatus: 'UNPAID', orderStatus: 'REFUNDED' },
      });
      expect(prisma.listing.updateMany).toHaveBeenCalledWith({
        where: listingWithNoOpenCheckout(tx.listingId, ['PENDING_PAYMENT', 'RESERVED']),
        data: { status: 'ACTIVE' },
      });
    });

    it('refunds a meeting-started checkout and relists the item when Stripe cancels the hold', async () => {
      mockStripe.webhooks.constructEvent.mockReturnValueOnce({
        type: 'payment_intent.canceled',
        data: { object: { id: 'pi_1' } },
      });
      prisma.transaction.findUnique.mockResolvedValue({
        ...tx,
        orderStatus: 'MEETING_STARTED',
        paymentStatus: 'PAID_HELD',
      });

      await service.handleWebhook('sig', body);

      expect(prisma.transaction.updateMany).toHaveBeenCalledWith({
        where: checkoutCancelWhere(tx.id, WEBHOOK_CANCELLABLE_ORDER_STATUSES, true),
        data: { paymentStatus: 'UNPAID', orderStatus: 'REFUNDED' },
      });
      expect(prisma.listing.updateMany).toHaveBeenCalledWith({
        where: listingWithNoOpenCheckout(tx.listingId, ['PENDING_PAYMENT', 'RESERVED']),
        data: { status: 'ACTIVE' },
      });
    });

    it('does not cancel a completed sale when a stale canceled event arrives', async () => {
      mockStripe.webhooks.constructEvent.mockReturnValueOnce({
        type: 'payment_intent.canceled',
        data: { object: { id: 'pi_1' } },
      });
      prisma.transaction.findUnique.mockResolvedValueOnce({ ...tx, orderStatus: 'COMPLETED' });

      await service.handleWebhook('sig', body);

      expect(prisma.transaction.updateMany).not.toHaveBeenCalled();
      expect(prisma.listing.updateMany).not.toHaveBeenCalled();
    });

    it('does not reserve a listing after the checkout was already cancelled', async () => {
      mockStripe.webhooks.constructEvent.mockReturnValueOnce({
        type: 'payment_intent.amount_capturable_updated',
        data: { object: { id: 'pi_1' } },
      });
      prisma.transaction.findUnique
        .mockResolvedValueOnce(tx)
        .mockResolvedValueOnce({ ...tx, orderStatus: 'CANCELLED' });
      prisma.transaction.updateMany.mockResolvedValueOnce({ count: 0 });

      await service.handleWebhook('sig', body);

      expect(prisma.listing.updateMany).not.toHaveBeenCalled();
      expect(notificationsService.createNotification).not.toHaveBeenCalled();
    });

    it('finishes reservation notification and chat when a hold retry sees PAID_PENDING_MEETUP', async () => {
      mockStripe.webhooks.constructEvent.mockReturnValueOnce({
        type: 'payment_intent.amount_capturable_updated',
        data: { object: { id: 'pi_1' } },
      });
      prisma.transaction.findUnique.mockResolvedValue({
        ...tx,
        orderStatus: 'PAID_PENDING_MEETUP',
        paymentStatus: 'PAID_HELD',
      });
      prisma.conversation.findFirst.mockResolvedValueOnce({ id: 'conv_1' });
      prisma.user.findUnique.mockResolvedValueOnce({ id: 'buyer_db', name: 'Alex' });
      prisma.listing.findUnique.mockResolvedValueOnce({ id: 'listing_1', title: 'Desk lamp' });

      await service.handleWebhook('sig', body);

      expect(prisma.transaction.updateMany).not.toHaveBeenCalled();
      expect(prisma.listing.updateMany).not.toHaveBeenCalled();
      expect(notificationsService.createNotification).toHaveBeenCalledWith(
        expect.objectContaining({ userId: tx.sellerId, type: 'PURCHASE' }),
      );
      expect(prisma.message.create).toHaveBeenCalledWith({
        data: expect.objectContaining({ senderId: tx.buyerId, conversationId: 'conv_1' }),
      });
    });

    it('posts a new escrow message when the same buyer reserves the listing again', async () => {
      mockStripe.webhooks.constructEvent.mockReturnValueOnce({
        type: 'payment_intent.amount_capturable_updated',
        data: { object: { id: 'pi_2' } },
      });
      prisma.transaction.findUnique
        .mockResolvedValueOnce({
          ...tx,
          id: 'tx_2',
          orderStatus: 'PAID_PENDING_MEETUP',
          paymentStatus: 'PAID_HELD',
          createdAt: new Date('2026-12-23T13:00:00Z'),
        })
        .mockResolvedValueOnce({
          ...tx,
          id: 'tx_2',
          orderStatus: 'PAID_PENDING_MEETUP',
          paymentStatus: 'PAID_HELD',
          createdAt: new Date('2026-12-23T13:00:00Z'),
        });
      prisma.message.findFirst.mockResolvedValueOnce(null);
      prisma.notification.findFirst.mockResolvedValueOnce(null);
      prisma.conversation.findFirst.mockResolvedValueOnce({ id: 'conv_1' });
      prisma.user.findUnique.mockResolvedValueOnce({ id: 'buyer_db', name: 'Alex' });
      prisma.listing.findUnique.mockResolvedValueOnce({ id: 'listing_1', title: 'Desk lamp' });

      await service.handleWebhook('sig', body);

      expect(prisma.message.findFirst).toHaveBeenCalledWith({
        where: expect.objectContaining({
          senderId: tx.buyerId,
          listingId: tx.listingId,
          createdAt: { gte: new Date('2026-12-23T13:00:00Z') },
        }),
      });
      expect(notificationsService.createNotification).toHaveBeenCalled();
      expect(prisma.message.create).toHaveBeenCalled();
    });

    it('finishes missing reservation side effects after the seller starts meetup', async () => {
      mockStripe.webhooks.constructEvent.mockReturnValueOnce({
        type: 'payment_intent.amount_capturable_updated',
        data: { object: { id: 'pi_1' } },
      });
      prisma.transaction.findUnique.mockResolvedValue({
        ...tx,
        orderStatus: 'MEETING_STARTED',
        paymentStatus: 'PAID_HELD',
      });
      prisma.conversation.findFirst.mockResolvedValueOnce({ id: 'conv_1' });
      prisma.user.findUnique.mockResolvedValueOnce({ id: 'buyer_db', name: 'Alex' });
      prisma.listing.findUnique.mockResolvedValueOnce({ id: 'listing_1', title: 'Desk lamp' });

      await service.handleWebhook('sig', body);

      expect(notificationsService.createNotification).toHaveBeenCalled();
      expect(prisma.message.create).toHaveBeenCalled();
    });

    it('does not send a second reservation notification when the chat message is retried', async () => {
      mockStripe.webhooks.constructEvent.mockReturnValueOnce({
        type: 'payment_intent.amount_capturable_updated',
        data: { object: { id: 'pi_1' } },
      });
      prisma.transaction.findUnique.mockResolvedValue({
        ...tx,
        orderStatus: 'PAID_PENDING_MEETUP',
        paymentStatus: 'PAID_HELD',
      });
      prisma.notification.findFirst.mockResolvedValueOnce({ id: 'notif_1' });
      prisma.conversation.findFirst.mockResolvedValueOnce({ id: 'conv_1' });
      prisma.user.findUnique.mockResolvedValueOnce({ id: 'buyer_db', name: 'Alex' });
      prisma.listing.findUnique.mockResolvedValueOnce({ id: 'listing_1', title: 'Desk lamp' });

      await service.handleWebhook('sig', body);

      expect(notificationsService.createNotification).not.toHaveBeenCalled();
      expect(prisma.message.create).toHaveBeenCalled();
    });

    it('completes a webhook cancel after payment status changes', async () => {
      mockStripe.webhooks.constructEvent.mockReturnValueOnce({
        type: 'payment_intent.canceled',
        data: { object: { id: 'pi_1' } },
      });
      prisma.transaction.findUnique
        .mockResolvedValueOnce(tx)
        .mockResolvedValueOnce(tx)
        .mockResolvedValueOnce({
          ...tx,
          orderStatus: 'PAID_PENDING_MEETUP',
          paymentStatus: 'PAID_HELD',
        });
      prisma.transaction.updateMany
        .mockResolvedValueOnce({ count: 0 })
        .mockResolvedValueOnce({ count: 1 });

      await service.handleWebhook('sig', body);

      expect(prisma.transaction.updateMany).toHaveBeenLastCalledWith({
        where: checkoutCancelWhere(tx.id, WEBHOOK_CANCELLABLE_ORDER_STATUSES, true),
        data: { paymentStatus: 'UNPAID', orderStatus: 'REFUNDED' },
      });
      expect(prisma.listing.updateMany).toHaveBeenCalledWith({
        where: listingWithNoOpenCheckout(tx.listingId, ['PENDING_PAYMENT', 'RESERVED']),
        data: { status: 'ACTIVE' },
      });
    });

    it('refunds when a canceled event races with payment authorization', async () => {
      mockStripe.webhooks.constructEvent.mockReturnValueOnce({
        type: 'payment_intent.canceled',
        data: { object: { id: 'pi_1' } },
      });
      prisma.transaction.findUnique
        .mockResolvedValueOnce(tx)
        .mockResolvedValueOnce({
          ...tx,
          orderStatus: 'PAID_PENDING_MEETUP',
          paymentStatus: 'PAID_HELD',
        });

      await service.handleWebhook('sig', body);

      expect(prisma.transaction.updateMany).toHaveBeenCalledWith({
        where: checkoutCancelWhere(tx.id, WEBHOOK_CANCELLABLE_ORDER_STATUSES, true),
        data: { paymentStatus: 'UNPAID', orderStatus: 'REFUNDED' },
      });
    });

    it('rejects unsigned events when no webhook secret is configured', async () => {
      delete process.env.STRIPE_WEBHOOK_SECRET;
      const forged = Buffer.from(JSON.stringify({
        type: 'payment_intent.amount_capturable_updated',
        data: { object: { id: 'pi_1' } },
      }));

      await expect(service.handleWebhook('', forged)).rejects.toThrow();
      expect(prisma.transaction.updateMany).not.toHaveBeenCalled();
    });
  });

  describe('releasePayment', () => {
    it('cancels a held uncaptured PaymentIntent', async () => {
      mockStripe.paymentIntents.retrieve.mockResolvedValueOnce({ id: 'pi_held', status: 'requires_capture' });
      await service.releasePayment('pi_held', 'PAID_HELD');
      expect(mockStripe.paymentIntents.cancel).toHaveBeenCalledWith('pi_held');
      expect(mockStripe.refunds.create).not.toHaveBeenCalled();
    });

    it('cancels an unpaid PaymentIntent', async () => {
      mockStripe.paymentIntents.retrieve.mockResolvedValueOnce({ id: 'pi_unpaid', status: 'requires_payment_method' });
      await service.releasePayment('pi_unpaid', 'UNPAID');
      expect(mockStripe.paymentIntents.cancel).toHaveBeenCalledWith('pi_unpaid');
      expect(mockStripe.refunds.create).not.toHaveBeenCalled();
    });

    it('treats an already canceled PaymentIntent as a successful release', async () => {
      mockStripe.paymentIntents.retrieve.mockResolvedValueOnce({ id: 'pi_canceled', status: 'canceled' });
      await expect(service.releasePayment('pi_canceled', 'UNPAID')).resolves.toBeUndefined();
      expect(mockStripe.paymentIntents.cancel).not.toHaveBeenCalled();
    });
  });
});
