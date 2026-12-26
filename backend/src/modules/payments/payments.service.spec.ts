import { Test, TestingModule } from '@nestjs/testing';
import { NotFoundException, BadRequestException, BadGatewayException } from '@nestjs/common';
import { PaymentsService } from './payments.service';
import { PrismaService } from '../../database/prisma.service';
import { TransactionsService } from '../transactions/transactions.service';
import { NotificationsService } from '../notifications/notifications.service';
import { CACHE_MANAGER } from '@nestjs/cache-manager';

const readySellerAccount = {
  details_submitted: true,
  charges_enabled: true,
  payouts_enabled: true,
  capabilities: { card_payments: 'active' },
  controller: { fees: { payer: 'account' } },
};

const mockStripe = {
  accounts: {
    create: jest.fn(),
    retrieve: jest.fn(),
  },
  v2: {
    core: {
      accounts: {
        create: jest.fn(),
      },
    },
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

const OCCUPYING_ORDER_STATUSES = ['PENDING_PAYMENT', 'PAID_PENDING_MEETUP', 'PENDING_MEETUP', 'MEETING_STARTED', 'COMPLETED', 'MEETUP_CONFIRMED', 'COMPLETED_BY_SELLER'];
const CLOSED_CHECKOUT_STATUSES = ['CANCELLED', 'EXPIRED', 'REFUNDED'];

function listingReleaseWhere(listingId?: string) {
  return {
    ...(listingId ? { id: listingId } : {}),
    AND: [
      {
        transactions: {
          none: {
            orderStatus: { in: OCCUPYING_ORDER_STATUSES },
          },
        },
      },
      {
        status: 'PENDING_PAYMENT',
        transactions: {
          some: {
            orderStatus: { in: CLOSED_CHECKOUT_STATUSES },
          },
        },
      },
    ],
  };
}

function ownedCheckoutListingHoldWhere(listingId: string, checkoutId: string) {
  return {
    id: listingId,
    status: { in: ['PENDING_PAYMENT', 'RESERVED'] },
    AND: [
      {
        transactions: {
          some: {
            id: checkoutId,
          },
        },
      },
      {
        transactions: {
          none: {
            id: { not: checkoutId },
            orderStatus: { in: OCCUPYING_ORDER_STATUSES },
          },
        },
      },
    ],
  };
}

function installHoldReleaseState(prisma: any, state: {
  listingId: string;
  listingStatus: string;
  listingUpdatedAt?: Date;
  listing?: Record<string, unknown>;
  checkout: {
    id: string;
    listingId: string;
    orderStatus: string;
    paymentMethod: string;
    stripePaymentIntentId: string | null;
    listingHoldReleasedAt: Date | null;
    stripeReleasedAt?: Date | null;
    paymentStatus?: string;
  };
}) {
  if (!state.listingUpdatedAt) {
    state.listingUpdatedAt = new Date('2026-01-01T00:00:00.000Z');
  }
  const listingIsHeld = () => state.listingStatus === 'PENDING_PAYMENT' || state.listingStatus === 'RESERVED';
  const checkoutClosed = () => CLOSED_CHECKOUT_STATUSES.includes(state.checkout.orderStatus);
  const checkoutOccupies = () => OCCUPYING_ORDER_STATUSES.includes(state.checkout.orderStatus);
  const canRelistPending = () => checkoutClosed() && state.listingStatus === 'PENDING_PAYMENT';
  const canRelistOwnedHold = (where: any) => (
    listingIsHeld()
    && Array.isArray(where?.status?.in)
    && where.AND?.some((part: any) => part.transactions?.some?.id === state.checkout.id)
    && (checkoutOccupies() || checkoutClosed())
  );

  prisma.listing.findUnique.mockImplementation(async () => ({
    ...(state.listing ?? {}),
    id: state.listingId,
    status: state.listingStatus,
    updatedAt: state.listingUpdatedAt,
  }));
  prisma.listing.findMany.mockImplementation(async () => (
    canRelistPending() ? [{ id: state.listingId }] : []
  ));
  prisma.listing.updateMany.mockImplementation(async ({ where, data }: any) => {
    if (data?.status === 'ACTIVE' && (canRelistPending() || canRelistOwnedHold(where))) {
      state.listingStatus = 'ACTIVE';
      state.listingUpdatedAt = new Date(state.listingUpdatedAt!.getTime() + 1);
      return { count: 1 };
    }
    if (data?.status && data.status !== 'ACTIVE') {
      return { count: 1 };
    }
    return { count: 0 };
  });
  prisma.transaction.findMany.mockImplementation(async ({ where }: any) => {
    if (where?.orderStatus === 'PENDING_PAYMENT') return [];
    if (where?.stripePaymentIntentId?.not === null) {
      return state.checkout.stripePaymentIntentId ? [{ ...state.checkout }] : [];
    }
    if (where?.paymentMethod === 'STRIPE' && (where?.listing?.status?.in || where?.OR)) {
      if (
        state.checkout.paymentMethod === 'STRIPE'
        && checkoutClosed()
        && state.checkout.stripePaymentIntentId
        && state.checkout.stripeReleasedAt == null
        && (listingIsHeld() || state.listingStatus === 'ACTIVE' || state.checkout.paymentStatus === 'PAID_HELD')
      ) {
        return [{ ...state.checkout }];
      }
      return [];
    }
    if (where?.listingHoldReleasedAt === null && where?.listing?.status?.notIn) {
      if (checkoutClosed() && state.checkout.listingHoldReleasedAt == null && !listingIsHeld()) {
        return [{ id: state.checkout.id }];
      }
      return [];
    }
    return [];
  });
  prisma.transaction.findUnique.mockImplementation(async () => ({ ...state.checkout }));
  prisma.transaction.updateMany.mockImplementation(async ({ where, data }: any) => {
    if (data?.listingHoldReleasedAt) {
      if (!checkoutClosed() || state.checkout.listingHoldReleasedAt != null) return { count: 0 };
      state.checkout.listingHoldReleasedAt = data.listingHoldReleasedAt;
      return { count: 1 };
    }
    if (data?.stripeReleasedAt) {
      if (state.checkout.stripeReleasedAt != null) return { count: 0 };
      state.checkout.stripeReleasedAt = data.stripeReleasedAt;
      return { count: 1 };
    }
    if (data?.orderStatus && where?.id === state.checkout.id) {
      const allowed = where?.orderStatus?.in;
      if (Array.isArray(allowed) && !allowed.includes(state.checkout.orderStatus)) {
        return { count: 0 };
      }
      state.checkout.orderStatus = data.orderStatus;
      if (data.paymentStatus) state.checkout.paymentStatus = data.paymentStatus;
      return { count: 1 };
    }
    return { count: 1 };
  });
}

function listingOwnedWhere(listingId: string, transactionId: string, status: string | { in: string[] }) {
  return {
    id: listingId,
    status,
    AND: [
      {
        transactions: {
          some: {
            id: transactionId,
            orderStatus: { in: OCCUPYING_ORDER_STATUSES },
          },
        },
      },
      {
        transactions: {
          none: {
            id: { not: transactionId },
            orderStatus: { in: OCCUPYING_ORDER_STATUSES },
          },
        },
      },
    ],
  };
}

describe('PaymentsService', () => {
  let service: PaymentsService;
  let prisma: any;
  let notificationsService: any;
  const originalWebhookSecret = process.env.STRIPE_WEBHOOK_SECRET;
  const originalConnectWebhookSecret = process.env.STRIPE_CONNECT_WEBHOOK_SECRET;
  const originalFrontendUrl = process.env.FRONTEND_URL;

  beforeEach(async () => {
    const mockPrisma = {
      user: {
        findUnique: jest.fn(),
        update: jest.fn(),
      },
      listing: {
        findUnique: jest.fn(),
        findMany: jest.fn().mockResolvedValue([]),
        update: jest.fn(),
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      },
      offer: {
        findFirst: jest.fn(),
      },
      transaction: {
        findUnique: jest.fn(),
        findFirst: jest.fn().mockResolvedValue(null),
        findMany: jest.fn().mockResolvedValue([]),
        create: jest.fn().mockResolvedValue({ id: 'tx_new' }),
        update: jest.fn(),
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      },
      conversation: {
        findFirst: jest.fn(),
        create: jest.fn(),
      },
      message: {
        create: jest.fn(),
        findFirst: jest.fn().mockResolvedValue(null),
      },
      $transaction: jest.fn(async (arg: any) => (typeof arg === 'function' ? arg(mockPrisma) : Promise.all(arg))),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        PaymentsService,
        { provide: PrismaService, useValue: mockPrisma },
        { provide: TransactionsService, useValue: {} },
        { provide: NotificationsService, useValue: { createNotification: jest.fn() } },
        { provide: CACHE_MANAGER, useValue: { clear: jest.fn() } },
      ],
    }).compile();

    service = module.get<PaymentsService>(PaymentsService);
    prisma = module.get(PrismaService);
    notificationsService = module.get(NotificationsService);
  });

  afterEach(() => {
    jest.clearAllMocks();
    process.env.STRIPE_WEBHOOK_SECRET = originalWebhookSecret;
    if (originalConnectWebhookSecret === undefined) {
      delete process.env.STRIPE_CONNECT_WEBHOOK_SECRET;
    } else {
      process.env.STRIPE_CONNECT_WEBHOOK_SECRET = originalConnectWebhookSecret;
    }
    if (originalFrontendUrl === undefined) {
      delete process.env.FRONTEND_URL;
    } else {
      process.env.FRONTEND_URL = originalFrontendUrl;
    }
  });

  beforeEach(() => {
    mockStripe.accounts.retrieve.mockResolvedValue(readySellerAccount);
    prisma.user.findUnique.mockImplementation(async ({ where }: any) => {
      if (where?.id === 'seller_db') {
        return { id: 'seller_db', stripeAccountId: 'acct_seller' };
      }
      return undefined;
    });
  });

  describe('createStripeConnectAccount', () => {
    it('creates a seller-paid v2 merchant account for a new seller and stores its id', async () => {
      prisma.user.findUnique.mockResolvedValueOnce({ id: 'u1', email: 'a@uni.edu', name: 'Alex', stripeAccountId: null });
      mockStripe.v2.core.accounts.create.mockResolvedValueOnce({ id: 'acct_new' });
      mockStripe.accountLinks.create.mockResolvedValueOnce({ url: 'https://connect.stripe.com/onboard' });

      const result = await service.createStripeConnectAccount('clerk_1');

      expect(result).toEqual({ url: 'https://connect.stripe.com/onboard' });
      expect(mockStripe.v2.core.accounts.create).toHaveBeenCalledWith(
        expect.objectContaining({
          contact_email: 'a@uni.edu',
          dashboard: 'full',
          configuration: {
            merchant: {
              capabilities: {
                card_payments: { requested: true },
              },
            },
          },
          defaults: expect.objectContaining({
            responsibilities: {
              fees_collector: 'stripe',
              losses_collector: 'stripe',
            },
          }),
        }),
      );
      expect(mockStripe.accounts.create).not.toHaveBeenCalled();
      expect(prisma.user.update).toHaveBeenCalledWith({
        where: { id: 'u1' },
        data: { stripeAccountId: 'acct_new', stripeAccountLinked: false },
      });
      expect(mockStripe.accountLinks.create).toHaveBeenCalledWith(
        expect.objectContaining({ account: 'acct_new', type: 'account_onboarding' }),
      );
    });

    it('reuses an existing account that already pays its own Stripe fees', async () => {
      prisma.user.findUnique.mockResolvedValueOnce({ id: 'u1', stripeAccountId: 'acct_existing' });
      mockStripe.accountLinks.create.mockResolvedValueOnce({ url: 'https://connect.stripe.com/resume' });

      await service.createStripeConnectAccount('clerk_1');

      expect(mockStripe.v2.core.accounts.create).not.toHaveBeenCalled();
      expect(prisma.user.update).not.toHaveBeenCalled();
      expect(mockStripe.accountLinks.create).toHaveBeenCalledWith(
        expect.objectContaining({ account: 'acct_existing' }),
      );
    });

    it('replaces a platform-paid Express account so Stripe bills the seller', async () => {
      prisma.user.findUnique.mockResolvedValueOnce({
        id: 'u1',
        email: 'a@uni.edu',
        name: 'Alex',
        stripeAccountId: 'acct_express',
      });
      mockStripe.accounts.retrieve.mockResolvedValueOnce({
        details_submitted: true,
        payouts_enabled: true,
        controller: { fees: { payer: 'application_express' } },
      });
      mockStripe.v2.core.accounts.create.mockResolvedValueOnce({ id: 'acct_v2' });
      mockStripe.accountLinks.create.mockResolvedValueOnce({ url: 'https://connect.stripe.com/onboard' });

      await service.createStripeConnectAccount('clerk_1');

      expect(mockStripe.v2.core.accounts.create).toHaveBeenCalled();
      expect(prisma.user.update).toHaveBeenCalledWith({
        where: { id: 'u1' },
        data: { stripeAccountId: 'acct_v2', stripeAccountLinked: false },
      });
      expect(mockStripe.accountLinks.create).toHaveBeenCalledWith(
        expect.objectContaining({ account: 'acct_v2' }),
      );
    });

    it('throws NotFound for an unknown user', async () => {
      prisma.user.findUnique.mockResolvedValueOnce(null);
      await expect(service.createStripeConnectAccount('nobody')).rejects.toThrow(NotFoundException);
    });

    it('keeps web Connect onboarding on the seller profile', async () => {
      process.env.FRONTEND_URL = 'https://shopwithorbit.vercel.app';
      prisma.user.findUnique.mockResolvedValueOnce({ id: 'u1', stripeAccountId: 'acct_existing' });
      mockStripe.accountLinks.create.mockResolvedValueOnce({ url: 'https://connect.stripe.com/web' });

      await service.createStripeConnectAccount('clerk_1');

      expect(mockStripe.accountLinks.create).toHaveBeenCalledWith({
        account: 'acct_existing',
        type: 'account_onboarding',
        refresh_url: 'https://shopwithorbit.vercel.app/profile/clerk_1?stripe_refresh=true',
        return_url: 'https://shopwithorbit.vercel.app/profile/clerk_1?stripe_return=true',
      });
    });

    it('returns iOS Connect onboarding through the Orbit app handoff pages', async () => {
      process.env.FRONTEND_URL = 'https://shopwithorbit.vercel.app/';
      prisma.user.findUnique.mockResolvedValueOnce({ id: 'u1', stripeAccountId: 'acct_existing' });
      mockStripe.accountLinks.create.mockResolvedValueOnce({ url: 'https://connect.stripe.com/ios' });

      await service.createStripeConnectAccount('clerk_1', 'ios');

      expect(mockStripe.accountLinks.create).toHaveBeenCalledWith({
        account: 'acct_existing',
        type: 'account_onboarding',
        refresh_url: 'https://shopwithorbit.vercel.app/stripe/connect/refresh',
        return_url: 'https://shopwithorbit.vercel.app/stripe/connect/return',
      });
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
      mockStripe.accounts.retrieve.mockResolvedValueOnce(readySellerAccount);

      await expect(service.verifyStripeConnect('clerk_1')).resolves.toEqual({ linked: true });
      expect(prisma.user.update).toHaveBeenCalledWith({
        where: { id: 'u1' },
        data: { stripeAccountLinked: true },
      });
    });

    it('returns linked: false while payouts are not enabled', async () => {
      prisma.user.findUnique.mockResolvedValueOnce({ id: 'u1', stripeAccountId: 'acct_1', stripeAccountLinked: false });
      mockStripe.accounts.retrieve.mockResolvedValueOnce({ ...readySellerAccount, payouts_enabled: false });

      await expect(service.verifyStripeConnect('clerk_1')).resolves.toEqual({ linked: false });
      expect(prisma.user.update).not.toHaveBeenCalled();
    });

    it('unlinks a platform-paid Express account that cannot take seller-paid card charges', async () => {
      prisma.user.findUnique.mockResolvedValueOnce({ id: 'u1', stripeAccountId: 'acct_express', stripeAccountLinked: true });
      mockStripe.accounts.retrieve.mockResolvedValueOnce({
        details_submitted: true,
        charges_enabled: true,
        payouts_enabled: true,
        capabilities: { transfers: 'active' },
        controller: { fees: { payer: 'application_express' } },
      });

      await expect(service.verifyStripeConnect('clerk_1')).resolves.toEqual({ linked: false });
      expect(prisma.user.update).toHaveBeenCalledWith({
        where: { id: 'u1' },
        data: { stripeAccountLinked: false },
      });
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

    it('creates a manual-capture PaymentIntent on the seller account', async () => {
      prisma.user.findUnique.mockResolvedValueOnce(buyer);
      prisma.listing.findUnique.mockResolvedValue(listing);
      prisma.offer.findFirst.mockResolvedValueOnce(null);
      mockStripe.paymentIntents.create.mockResolvedValueOnce({ id: 'pi_1', client_secret: 'secret_1' });

      const result = await service.createPaymentIntent(buyer.clerkUserId, listing.id);

      expect(result).toEqual({ clientSecret: 'secret_1', paymentIntentId: 'pi_1', stripeAccountId: 'acct_seller' });
      expect(mockStripe.paymentIntents.create).toHaveBeenCalledWith(
        expect.objectContaining({
          amount: 2550,
          currency: 'usd',
          capture_method: 'manual',
        }),
        { stripeAccount: 'acct_seller' },
      );
      expect(mockStripe.paymentIntents.create.mock.calls[0][0].transfer_data).toBeUndefined();
      expect(mockStripe.paymentIntents.create.mock.calls[0][0].application_fee_amount).toBeUndefined();
      expect(prisma.listing.updateMany).toHaveBeenCalledWith({
        where: { id: listing.id, status: 'ACTIVE' },
        data: { status: 'PENDING_PAYMENT' },
      });
      expect(prisma.transaction.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          paymentMethod: 'STRIPE',
          paymentStatus: 'UNPAID',
          orderStatus: 'PENDING_PAYMENT',
          amount: 2550,
        }),
      });
      expect(prisma.transaction.create.mock.invocationCallOrder[0])
        .toBeLessThan(mockStripe.paymentIntents.create.mock.invocationCallOrder[0]);
      expect(prisma.transaction.updateMany).toHaveBeenCalledWith({
        where: { id: 'tx_new', orderStatus: 'PENDING_PAYMENT', stripePaymentIntentId: null },
        data: { stripePaymentIntentId: 'pi_1' },
      });
    });

    it('does not return a client secret if cancel or expiry closed the checkout before the PaymentIntent was attached', async () => {
      prisma.user.findUnique.mockResolvedValueOnce(buyer);
      prisma.listing.findUnique.mockResolvedValue(listing);
      prisma.offer.findFirst.mockResolvedValueOnce(null);
      mockStripe.paymentIntents.create.mockResolvedValueOnce({ id: 'pi_1', client_secret: 'secret_1' });
      mockStripe.paymentIntents.cancel.mockResolvedValueOnce({ id: 'pi_1', status: 'canceled' });
      prisma.transaction.updateMany.mockResolvedValueOnce({ count: 0 });

      await expect(service.createPaymentIntent(buyer.clerkUserId, listing.id))
        .rejects.toThrow('Checkout is no longer open');
      expect(mockStripe.paymentIntents.cancel).toHaveBeenCalledWith('pi_1', {}, { stripeAccount: 'acct_seller' });
    });

    it('finishes PaymentIntent creation when checkout is reloaded before the intent was attached', async () => {
      prisma.user.findUnique.mockResolvedValueOnce(buyer);
      prisma.listing.findUnique.mockResolvedValue({ ...listing, status: 'PENDING_PAYMENT' });
      prisma.transaction.findFirst.mockResolvedValueOnce({
        id: 'tx_open',
        buyerId: buyer.id,
        sellerId: listing.sellerId,
        listingId: listing.id,
        amount: 2550,
        createdAt: new Date(),
        stripePaymentIntentId: null,
        orderStatus: 'PENDING_PAYMENT',
        paymentStatus: 'UNPAID',
      });
      mockStripe.paymentIntents.create.mockResolvedValueOnce({ id: 'pi_reload', client_secret: 'secret_reload' });

      const result = await service.createPaymentIntent(buyer.clerkUserId, listing.id);

      expect(result).toEqual({ clientSecret: 'secret_reload', paymentIntentId: 'pi_reload', stripeAccountId: 'acct_seller' });
      expect(mockStripe.paymentIntents.create).toHaveBeenCalledWith(
        expect.objectContaining({
          amount: 2550,
          capture_method: 'manual',
        }),
        { stripeAccount: 'acct_seller' },
      );
      expect(prisma.transaction.updateMany).toHaveBeenCalledWith({
        where: { id: 'tx_open', orderStatus: 'PENDING_PAYMENT', stripePaymentIntentId: null },
        data: { stripePaymentIntentId: 'pi_reload' },
      });
      expect(prisma.transaction.create).not.toHaveBeenCalled();
    });

    it('finishes PaymentIntent creation after a lost listing claim finds the occupying unpaid checkout', async () => {
      prisma.user.findUnique.mockResolvedValueOnce(buyer);
      prisma.listing.findUnique.mockResolvedValue(listing);
      prisma.offer.findFirst.mockResolvedValueOnce(null);
      prisma.listing.updateMany.mockResolvedValueOnce({ count: 0 });
      prisma.transaction.findFirst
        .mockResolvedValueOnce(null)
        .mockResolvedValueOnce(null)
        .mockResolvedValueOnce({
          id: 'tx_open',
          buyerId: buyer.id,
          sellerId: listing.sellerId,
          listingId: listing.id,
          amount: 2550,
          createdAt: new Date(),
          stripePaymentIntentId: null,
          orderStatus: 'PENDING_PAYMENT',
          paymentStatus: 'UNPAID',
        });
      mockStripe.paymentIntents.create.mockResolvedValueOnce({ id: 'pi_raced', client_secret: 'secret_raced' });

      const result = await service.createPaymentIntent(buyer.clerkUserId, listing.id);

      expect(result).toEqual({ clientSecret: 'secret_raced', paymentIntentId: 'pi_raced', stripeAccountId: 'acct_seller' });
      expect(prisma.transaction.updateMany).toHaveBeenCalledWith({
        where: { id: 'tx_open', orderStatus: 'PENDING_PAYMENT', stripePaymentIntentId: null },
        data: { stripePaymentIntentId: 'pi_raced' },
      });
    });

    it('cancels a raced PaymentIntent and reuses the occupying checkout when attach misses', async () => {
      prisma.user.findUnique.mockResolvedValueOnce(buyer);
      prisma.listing.findUnique.mockResolvedValue({ ...listing, status: 'PENDING_PAYMENT' });
      prisma.transaction.findFirst.mockResolvedValueOnce({
        id: 'tx_open',
        buyerId: buyer.id,
        sellerId: listing.sellerId,
        listingId: listing.id,
        amount: 2550,
        createdAt: new Date(),
        stripePaymentIntentId: null,
        orderStatus: 'PENDING_PAYMENT',
        paymentStatus: 'UNPAID',
      });
      mockStripe.paymentIntents.create.mockResolvedValueOnce({ id: 'pi_loser', client_secret: 'secret_loser' });
      mockStripe.paymentIntents.cancel.mockResolvedValueOnce({ id: 'pi_loser', status: 'canceled' });
      prisma.transaction.updateMany.mockResolvedValueOnce({ count: 0 });
      prisma.transaction.findUnique.mockResolvedValueOnce({
        id: 'tx_open',
        orderStatus: 'PENDING_PAYMENT',
        stripePaymentIntentId: 'pi_winner',
      });
      mockStripe.paymentIntents.retrieve.mockResolvedValueOnce({
        id: 'pi_winner',
        status: 'requires_payment_method',
        client_secret: 'secret_winner',
      });

      const result = await service.createPaymentIntent(buyer.clerkUserId, listing.id);

      expect(result).toEqual({ clientSecret: 'secret_winner', paymentIntentId: 'pi_winner', stripeAccountId: 'acct_seller' });
      expect(mockStripe.paymentIntents.cancel).toHaveBeenCalledWith('pi_loser', {}, { stripeAccount: 'acct_seller' });
    });

    it('does not return a client secret when a reload finds the unpaid checkout already closed', async () => {
      prisma.user.findUnique.mockResolvedValueOnce(buyer);
      prisma.listing.findUnique.mockResolvedValue({ ...listing, status: 'PENDING_PAYMENT' });
      prisma.transaction.findFirst.mockResolvedValueOnce({
        id: 'tx_open',
        buyerId: buyer.id,
        sellerId: listing.sellerId,
        listingId: listing.id,
        amount: 2550,
        createdAt: new Date(),
        stripePaymentIntentId: null,
        orderStatus: 'PENDING_PAYMENT',
        paymentStatus: 'UNPAID',
      });
      mockStripe.paymentIntents.create.mockResolvedValueOnce({ id: 'pi_closed', client_secret: 'secret_closed' });
      mockStripe.paymentIntents.cancel.mockResolvedValueOnce({ id: 'pi_closed', status: 'canceled' });
      prisma.transaction.updateMany.mockResolvedValueOnce({ count: 0 });
      prisma.transaction.findUnique.mockResolvedValueOnce({
        id: 'tx_open',
        orderStatus: 'EXPIRED',
        stripePaymentIntentId: null,
      });

      await expect(service.createPaymentIntent(buyer.clerkUserId, listing.id))
        .rejects.toThrow('Listing is not active');
      expect(mockStripe.paymentIntents.cancel).toHaveBeenCalledWith('pi_closed', {}, { stripeAccount: 'acct_seller' });
    });

    it('cancels a created PaymentIntent when attaching it to the checkout throws', async () => {
      prisma.user.findUnique.mockResolvedValueOnce(buyer);
      prisma.listing.findUnique.mockResolvedValue(listing);
      prisma.offer.findFirst.mockResolvedValueOnce(null);
      mockStripe.paymentIntents.create.mockResolvedValueOnce({ id: 'pi_live', client_secret: 'secret_live' });
      mockStripe.paymentIntents.cancel.mockResolvedValueOnce({ id: 'pi_live', status: 'canceled' });
      prisma.transaction.updateMany.mockRejectedValueOnce(new Error('database blip'));
      prisma.transaction.findUnique.mockResolvedValueOnce({
        id: 'tx_new',
        orderStatus: 'PENDING_PAYMENT',
        stripePaymentIntentId: null,
      });

      await expect(service.createPaymentIntent(buyer.clerkUserId, listing.id)).rejects.toThrow('database blip');
      expect(mockStripe.paymentIntents.cancel).toHaveBeenCalledWith('pi_live', {}, { stripeAccount: 'acct_seller' });
      expect(prisma.transaction.updateMany).toHaveBeenCalledWith({
        where: { id: 'tx_new', orderStatus: 'PENDING_PAYMENT', stripePaymentIntentId: null },
        data: expect.objectContaining({ orderStatus: 'CANCELLED', paymentStatus: 'UNPAID' }),
      });
      expect(prisma.listing.updateMany).toHaveBeenCalledWith({
        where: {
          id: listing.id,
          ...listingReleaseWhere(),
        },
        data: { status: 'ACTIVE' },
      });
    });

    it('keeps a created PaymentIntent when attach throws after this checkout stored that same id', async () => {
      prisma.user.findUnique.mockResolvedValueOnce(buyer);
      prisma.listing.findUnique.mockResolvedValue(listing);
      prisma.offer.findFirst.mockResolvedValueOnce(null);
      mockStripe.paymentIntents.create.mockResolvedValueOnce({ id: 'pi_live', client_secret: 'secret_live' });
      prisma.transaction.updateMany.mockRejectedValueOnce(new Error('database blip'));
      prisma.transaction.findUnique.mockResolvedValueOnce({
        id: 'tx_new',
        orderStatus: 'PENDING_PAYMENT',
        stripePaymentIntentId: 'pi_live',
      });

      await expect(service.createPaymentIntent(buyer.clerkUserId, listing.id)).resolves.toEqual({
        clientSecret: 'secret_live',
        paymentIntentId: 'pi_live',
        stripeAccountId: 'acct_seller',
      });
      expect(mockStripe.paymentIntents.cancel).not.toHaveBeenCalled();
    });

    it('cancels a created PaymentIntent when attach throws and the checkout cannot be re-read', async () => {
      prisma.user.findUnique.mockResolvedValueOnce(buyer);
      prisma.listing.findUnique.mockResolvedValue(listing);
      prisma.offer.findFirst.mockResolvedValueOnce(null);
      mockStripe.paymentIntents.create.mockResolvedValueOnce({ id: 'pi_live', client_secret: 'secret_live' });
      mockStripe.paymentIntents.cancel.mockResolvedValueOnce({ id: 'pi_live', status: 'canceled' });
      prisma.transaction.updateMany.mockRejectedValueOnce(new Error('database blip'));
      prisma.transaction.findUnique.mockRejectedValueOnce(new Error('database unavailable'));

      await expect(service.createPaymentIntent(buyer.clerkUserId, listing.id)).rejects.toThrow('database blip');
      expect(mockStripe.paymentIntents.cancel).toHaveBeenCalledWith('pi_live', {}, { stripeAccount: 'acct_seller' });
    });

    it('closes a canceled unpaid PaymentIntent on reload and starts a new checkout', async () => {
      const openTx = {
        id: 'tx_open',
        buyerId: buyer.id,
        sellerId: listing.sellerId,
        listingId: listing.id,
        amount: 2550,
        createdAt: new Date(),
        stripePaymentIntentId: 'pi_dead',
        orderStatus: 'PENDING_PAYMENT',
        paymentStatus: 'UNPAID',
      };
      prisma.user.findUnique.mockResolvedValueOnce(buyer);
      prisma.listing.findUnique
        .mockResolvedValueOnce({ ...listing, status: 'PENDING_PAYMENT' })
        .mockResolvedValueOnce(listing);
      prisma.transaction.findFirst.mockResolvedValueOnce(openTx);
      prisma.transaction.findUnique
        .mockResolvedValueOnce(openTx)
        .mockResolvedValue({ ...openTx, orderStatus: 'CANCELLED' });
      mockStripe.paymentIntents.retrieve.mockResolvedValue({ id: 'pi_dead', status: 'canceled' });
      prisma.offer.findFirst.mockResolvedValueOnce(null);
      mockStripe.paymentIntents.create.mockResolvedValueOnce({ id: 'pi_new', client_secret: 'secret_new' });

      const result = await service.createPaymentIntent(buyer.clerkUserId, listing.id);

      expect(result).toEqual({ clientSecret: 'secret_new', paymentIntentId: 'pi_new', stripeAccountId: 'acct_seller' });
      expect(prisma.transaction.updateMany).toHaveBeenCalledWith({
        where: { id: openTx.id, orderStatus: 'PENDING_PAYMENT' },
        data: expect.objectContaining({ orderStatus: 'CANCELLED' }),
      });
      expect(mockStripe.paymentIntents.create).toHaveBeenCalled();
    });

    it('keeps a processing unpaid checkout and asks the buyer to retry', async () => {
      prisma.user.findUnique.mockResolvedValueOnce(buyer);
      prisma.listing.findUnique.mockResolvedValueOnce({ ...listing, status: 'PENDING_PAYMENT' });
      prisma.transaction.findFirst.mockResolvedValueOnce({
        id: 'tx_open',
        buyerId: buyer.id,
        listingId: listing.id,
        createdAt: new Date(),
        stripePaymentIntentId: 'pi_open',
        orderStatus: 'PENDING_PAYMENT',
        paymentStatus: 'UNPAID',
      });
      mockStripe.paymentIntents.retrieve.mockResolvedValueOnce({
        id: 'pi_open',
        status: 'processing',
        client_secret: 'secret_open',
      });

      await expect(service.createPaymentIntent(buyer.clerkUserId, listing.id))
        .rejects.toThrow('Payment is still processing');
      expect(mockStripe.paymentIntents.create).not.toHaveBeenCalled();
      expect(prisma.transaction.updateMany).not.toHaveBeenCalledWith({
        where: { id: 'tx_open', orderStatus: 'PENDING_PAYMENT' },
        data: expect.objectContaining({ orderStatus: 'CANCELLED' }),
      });
    });

    it('cancels an unattached PaymentIntent when a checkout reload attach throws', async () => {
      prisma.user.findUnique.mockResolvedValueOnce(buyer);
      prisma.listing.findUnique.mockResolvedValue({ ...listing, status: 'PENDING_PAYMENT' });
      prisma.transaction.findFirst.mockResolvedValueOnce({
        id: 'tx_open',
        buyerId: buyer.id,
        sellerId: listing.sellerId,
        listingId: listing.id,
        amount: 2550,
        createdAt: new Date(),
        stripePaymentIntentId: null,
        orderStatus: 'PENDING_PAYMENT',
        paymentStatus: 'UNPAID',
      });
      mockStripe.paymentIntents.create.mockResolvedValueOnce({ id: 'pi_reload', client_secret: 'secret_reload' });
      mockStripe.paymentIntents.cancel.mockResolvedValueOnce({ id: 'pi_reload', status: 'canceled' });
      prisma.transaction.updateMany.mockRejectedValueOnce(new Error('database blip'));
      prisma.transaction.findUnique.mockResolvedValueOnce({
        id: 'tx_open',
        orderStatus: 'PENDING_PAYMENT',
        stripePaymentIntentId: null,
      });

      await expect(service.createPaymentIntent(buyer.clerkUserId, listing.id)).rejects.toThrow('database blip');
      expect(mockStripe.paymentIntents.cancel).toHaveBeenCalledWith('pi_reload', {}, { stripeAccount: 'acct_seller' });
      expect(prisma.transaction.create).not.toHaveBeenCalled();
    });

    it('cancels a created PaymentIntent when a checkout reload attach cannot re-read the row', async () => {
      prisma.user.findUnique.mockResolvedValueOnce(buyer);
      prisma.listing.findUnique.mockResolvedValue({ ...listing, status: 'PENDING_PAYMENT' });
      prisma.transaction.findFirst.mockResolvedValueOnce({
        id: 'tx_open',
        buyerId: buyer.id,
        sellerId: listing.sellerId,
        listingId: listing.id,
        amount: 2550,
        createdAt: new Date(),
        stripePaymentIntentId: null,
        orderStatus: 'PENDING_PAYMENT',
        paymentStatus: 'UNPAID',
      });
      mockStripe.paymentIntents.create.mockResolvedValueOnce({ id: 'pi_reload', client_secret: 'secret_reload' });
      mockStripe.paymentIntents.cancel.mockResolvedValueOnce({ id: 'pi_reload', status: 'canceled' });
      prisma.transaction.updateMany.mockRejectedValueOnce(new Error('database blip'));
      prisma.transaction.findUnique.mockRejectedValueOnce(new Error('database unavailable'));

      await expect(service.createPaymentIntent(buyer.clerkUserId, listing.id)).rejects.toThrow('database blip');
      expect(mockStripe.paymentIntents.cancel).toHaveBeenCalledWith('pi_reload', {}, { stripeAccount: 'acct_seller' });
      expect(prisma.transaction.create).not.toHaveBeenCalled();
    });

    it('rolls back the checkout row and relists when PaymentIntent creation fails', async () => {
      prisma.user.findUnique.mockResolvedValueOnce(buyer);
      prisma.listing.findUnique.mockResolvedValue(listing);
      prisma.offer.findFirst.mockResolvedValueOnce(null);
      mockStripe.paymentIntents.create.mockRejectedValueOnce(new Error('stripe unavailable'));

      await expect(service.createPaymentIntent(buyer.clerkUserId, listing.id)).rejects.toThrow('stripe unavailable');
      expect(prisma.transaction.updateMany).toHaveBeenCalledWith({
        where: { id: 'tx_new', orderStatus: 'PENDING_PAYMENT', stripePaymentIntentId: null },
        data: expect.objectContaining({ orderStatus: 'CANCELLED', paymentStatus: 'UNPAID' }),
      });
      expect(prisma.listing.updateMany).toHaveBeenCalledWith({
        where: {
          id: listing.id,
          ...listingReleaseWhere(),
        },
        data: { status: 'ACTIVE' },
      });
    });

    it('charges the accepted offer price instead of the listing price', async () => {
      prisma.user.findUnique.mockResolvedValueOnce(buyer);
      prisma.listing.findUnique.mockResolvedValue(listing);
      prisma.offer.findFirst.mockResolvedValueOnce({ price: 20 });
      mockStripe.paymentIntents.create.mockResolvedValueOnce({ id: 'pi_1', client_secret: 'secret_1' });

      await service.createPaymentIntent(buyer.clerkUserId, listing.id);

      expect(mockStripe.paymentIntents.create).toHaveBeenCalledWith(
        expect.objectContaining({ amount: 2000 }),
        { stripeAccount: 'acct_seller' },
      );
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
      prisma.listing.findUnique.mockResolvedValue({ ...listing, status });

      await expect(service.createPaymentIntent(buyer.clerkUserId, listing.id)).rejects.toThrow(BadRequestException);
      expect(mockStripe.paymentIntents.create).not.toHaveBeenCalled();
    });

    it('does not reopen a seller-set RESERVED listing that has no checkout', async () => {
      prisma.user.findUnique.mockResolvedValueOnce(buyer);
      prisma.listing.findUnique.mockResolvedValue({ ...listing, status: 'RESERVED' });

      await expect(service.createPaymentIntent(buyer.clerkUserId, listing.id))
        .rejects.toThrow('Listing is not active (Status: RESERVED)');
      expect(prisma.listing.findMany).toHaveBeenCalledWith({
        where: listingReleaseWhere(listing.id),
        select: { id: true },
      });
      expect(prisma.listing.updateMany).not.toHaveBeenCalled();
      expect(mockStripe.paymentIntents.create).not.toHaveBeenCalled();
    });

    it('does not reopen a seller-set RESERVED listing after an earlier checkout already closed', async () => {
      prisma.user.findUnique.mockResolvedValueOnce(buyer);
      prisma.listing.findUnique.mockResolvedValue({ ...listing, status: 'RESERVED' });
      prisma.listing.findMany.mockResolvedValue([]);
      prisma.transaction.findMany.mockResolvedValue([{
        id: 'tx_closed',
        listingId: listing.id,
        orderStatus: 'CANCELLED',
        meetupVerifiedAt: null,
      }]);

      await expect(service.createPaymentIntent(buyer.clerkUserId, listing.id))
        .rejects.toThrow('Listing is not active (Status: RESERVED)');
      expect(prisma.listing.updateMany).not.toHaveBeenCalled();
      expect(mockStripe.paymentIntents.create).not.toHaveBeenCalled();
    });

    it('does not reopen a seller-set RESERVED listing when a cancel retry rewrites the closed checkout', async () => {
      prisma.user.findUnique.mockResolvedValueOnce(buyer);
      prisma.listing.findUnique.mockResolvedValue({ ...listing, status: 'RESERVED' });
      prisma.listing.findMany.mockResolvedValue([]);
      prisma.transaction.findMany.mockResolvedValue([{
        id: 'tx_closed',
        listingId: listing.id,
        orderStatus: 'CANCELLED',
        meetupVerifiedAt: null,
        updatedAt: new Date(),
      }]);

      await expect(service.createPaymentIntent(buyer.clerkUserId, listing.id))
        .rejects.toThrow('Listing is not active (Status: RESERVED)');
      expect(prisma.listing.updateMany).not.toHaveBeenCalled();
      expect(mockStripe.paymentIntents.create).not.toHaveBeenCalled();
    });

    it('does not reopen a seller-set RESERVED listing after a previously released checkout is stamped', async () => {
      const state = {
        listingId: listing.id,
        listingStatus: 'ACTIVE',
        listing,
        checkout: {
          id: 'tx_closed',
          listingId: listing.id,
          orderStatus: 'CANCELLED',
          paymentMethod: 'DIRECT',
          stripePaymentIntentId: null,
          listingHoldReleasedAt: null as Date | null,
        },
      };
      prisma.user.findUnique.mockResolvedValue(buyer);
      installHoldReleaseState(prisma, state);

      await service.expireAbandonedCheckouts(listing.id);
      expect(state.checkout.listingHoldReleasedAt).toEqual(expect.any(Date));

      state.listingStatus = 'RESERVED';
      await expect(service.createPaymentIntent(buyer.clerkUserId, listing.id))
        .rejects.toThrow('Listing is not active (Status: RESERVED)');
      expect(state.listingStatus).toBe('RESERVED');
      expect(mockStripe.paymentIntents.create).not.toHaveBeenCalled();
    });

    it('does not reopen an unstamped RESERVED listing after the seller returned it to ACTIVE then reserved it again', async () => {
      const state = {
        listingId: listing.id,
        listingStatus: 'ACTIVE',
        listing,
        checkout: {
          id: 'tx_closed',
          listingId: listing.id,
          orderStatus: 'CANCELLED',
          paymentMethod: 'DIRECT',
          stripePaymentIntentId: null,
          listingHoldReleasedAt: null as Date | null,
        },
      };
      prisma.user.findUnique.mockResolvedValue(buyer);
      installHoldReleaseState(prisma, state);

      state.listingStatus = 'RESERVED';
      await expect(service.createPaymentIntent(buyer.clerkUserId, listing.id))
        .rejects.toThrow('Listing is not active (Status: RESERVED)');
      expect(state.listingStatus).toBe('RESERVED');
      expect(mockStripe.paymentIntents.create).not.toHaveBeenCalled();
    });

    it('does not reopen a migrate-time seller-RESERVED listing with a historical unstamped closed checkout', async () => {
      const state = {
        listingId: listing.id,
        listingStatus: 'RESERVED',
        listing,
        checkout: {
          id: 'tx_closed',
          listingId: listing.id,
          orderStatus: 'CANCELLED',
          paymentMethod: 'DIRECT',
          stripePaymentIntentId: null,
          listingHoldReleasedAt: null as Date | null,
        },
      };
      prisma.user.findUnique.mockResolvedValue(buyer);
      installHoldReleaseState(prisma, state);

      await expect(service.createPaymentIntent(buyer.clerkUserId, listing.id))
        .rejects.toThrow('Listing is not active (Status: RESERVED)');
      expect(state.listingStatus).toBe('RESERVED');
      expect(mockStripe.paymentIntents.create).not.toHaveBeenCalled();
    });

    it('reuses the buyer\'s open PaymentIntent instead of creating another', async () => {
      prisma.user.findUnique.mockResolvedValueOnce(buyer);
      prisma.listing.findUnique.mockResolvedValue({ ...listing, status: 'PENDING_PAYMENT' });
      prisma.transaction.findFirst.mockResolvedValueOnce({
        id: 'tx_open',
        buyerId: buyer.id,
        listingId: listing.id,
        createdAt: new Date(),
        stripePaymentIntentId: 'pi_open',
      });
      mockStripe.paymentIntents.retrieve.mockResolvedValueOnce({
        id: 'pi_open',
        status: 'requires_payment_method',
        client_secret: 'secret_open',
      });

      const result = await service.createPaymentIntent(buyer.clerkUserId, listing.id);

      expect(result).toEqual({ clientSecret: 'secret_open', paymentIntentId: 'pi_open', stripeAccountId: 'acct_seller' });
      expect(mockStripe.paymentIntents.create).not.toHaveBeenCalled();
      expect(prisma.listing.updateMany).not.toHaveBeenCalled();
    });

    it('returns a null stripeAccountId when an in-flight PaymentIntent lives on the platform', async () => {
      prisma.user.findUnique.mockResolvedValueOnce(buyer);
      prisma.listing.findUnique.mockResolvedValue({ ...listing, status: 'PENDING_PAYMENT' });
      prisma.transaction.findFirst.mockResolvedValueOnce({
        id: 'tx_open',
        buyerId: buyer.id,
        listingId: listing.id,
        createdAt: new Date(),
        stripePaymentIntentId: 'pi_open',
      });
      mockStripe.paymentIntents.retrieve.mockImplementation(async (_id: string, _params: unknown, request?: { stripeAccount?: string }) => {
        if (request?.stripeAccount) {
          throw Object.assign(new Error('No such payment_intent: pi_open'), { code: 'resource_missing' });
        }
        return {
          id: 'pi_open',
          status: 'requires_payment_method',
          client_secret: 'secret_open',
        };
      });

      const result = await service.createPaymentIntent(buyer.clerkUserId, listing.id);

      expect(result).toEqual({ clientSecret: 'secret_open', paymentIntentId: 'pi_open', stripeAccountId: null });
      expect(mockStripe.paymentIntents.retrieve).toHaveBeenCalledWith('pi_open', {}, { stripeAccount: 'acct_seller' });
      expect(mockStripe.paymentIntents.retrieve).toHaveBeenCalledWith('pi_open');
      expect(mockStripe.paymentIntents.create).not.toHaveBeenCalled();
    });

    it('rejects checkout when the seller account cannot take direct charges', async () => {
      prisma.user.findUnique.mockResolvedValueOnce(buyer);
      prisma.listing.findUnique.mockResolvedValue(listing);
      mockStripe.accounts.retrieve.mockResolvedValueOnce({
        details_submitted: true,
        charges_enabled: true,
        payouts_enabled: true,
        capabilities: { transfers: 'active' },
        controller: { fees: { payer: 'application_express' } },
      });

      await expect(service.createPaymentIntent(buyer.clerkUserId, listing.id))
        .rejects.toThrow('Seller has not connected their bank account yet');
      expect(mockStripe.paymentIntents.create).not.toHaveBeenCalled();
    });

    it('lets only one of two concurrent buyers reserve the listing', async () => {
      prisma.user.findUnique.mockResolvedValue(buyer);
      prisma.listing.findUnique.mockResolvedValue(listing);
      prisma.offer.findFirst.mockResolvedValue(null);
      prisma.listing.updateMany
        .mockResolvedValueOnce({ count: 1 })
        .mockResolvedValueOnce({ count: 0 });
      mockStripe.paymentIntents.create.mockResolvedValue({ id: 'pi_1', client_secret: 'secret_1' });

      const first = service.createPaymentIntent(buyer.clerkUserId, listing.id);
      const second = service.createPaymentIntent('other_buyer', listing.id);
      const results = await Promise.allSettled([first, second]);

      expect(results.filter((result) => result.status === 'fulfilled')).toHaveLength(1);
      expect(results.filter((result) => result.status === 'rejected')).toHaveLength(1);
      expect(mockStripe.paymentIntents.create).toHaveBeenCalledTimes(1);
    });

    it('rejects listings that do not accept protected payments', async () => {
      prisma.user.findUnique.mockResolvedValueOnce(buyer);
      prisma.listing.findUnique.mockResolvedValue({ ...listing, acceptsProtectedPayment: false });

      await expect(service.createPaymentIntent(buyer.clerkUserId, listing.id))
        .rejects.toThrow('This listing does not accept protected payments');
    });

    it('rejects when the seller has not finished Stripe onboarding', async () => {
      prisma.user.findUnique.mockResolvedValueOnce(buyer);
      prisma.listing.findUnique.mockResolvedValue({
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

    it('does not hold the listing when accepted-offer lookup fails', async () => {
      prisma.user.findUnique.mockResolvedValueOnce(buyer);
      prisma.listing.findUnique.mockResolvedValue(listing);
      prisma.offer.findFirst.mockRejectedValueOnce(new Error('offer lookup failed'));

      await expect(service.createPaymentIntent(buyer.clerkUserId, listing.id)).rejects.toThrow('offer lookup failed');
      expect(prisma.listing.updateMany).not.toHaveBeenCalled();
      expect(mockStripe.paymentIntents.create).not.toHaveBeenCalled();
    });

    it.each(['requires_capture', 'succeeded'])(
      'completes the reservation when checkout is reloaded after the PaymentIntent is %s',
      async (status) => {
        const openTx = {
          id: 'tx_open',
          buyerId: buyer.id,
          sellerId: listing.sellerId,
          listingId: listing.id,
          createdAt: new Date(),
          stripePaymentIntentId: 'pi_open',
          orderStatus: 'PENDING_PAYMENT',
          paymentStatus: 'UNPAID',
        };
        prisma.user.findUnique.mockImplementation(async ({ where }: any) => {
          if (where?.clerkUserId === buyer.clerkUserId) return buyer;
          if (where?.id === listing.sellerId) return { id: listing.sellerId, stripeAccountId: 'acct_seller' };
          if (where?.id === buyer.id) return { id: buyer.id, name: 'Alex' };
          return undefined;
        });
        prisma.listing.findUnique
          .mockResolvedValueOnce({ ...listing, status: 'PENDING_PAYMENT' })
          .mockResolvedValue({ id: listing.id, title: 'Desk lamp', status: 'RESERVED', seller: listing.seller });
        prisma.transaction.findFirst.mockResolvedValueOnce(openTx);
        mockStripe.paymentIntents.retrieve.mockResolvedValueOnce({
          id: 'pi_open',
          status,
          client_secret: 'secret_open',
        });
        prisma.conversation.findFirst.mockResolvedValueOnce({ id: 'conv_existing' });

        const result = await service.createPaymentIntent(buyer.clerkUserId, listing.id);

        expect(result).toEqual({ clientSecret: 'secret_open', paymentIntentId: 'pi_open', stripeAccountId: 'acct_seller' });
        expect(prisma.transaction.updateMany).toHaveBeenCalledWith({
          where: { id: openTx.id, orderStatus: 'PENDING_PAYMENT' },
          data: { paymentStatus: 'PAID_HELD', orderStatus: 'PAID_PENDING_MEETUP' },
        });
        expect(prisma.listing.updateMany).toHaveBeenCalledWith({
          where: listingOwnedWhere(listing.id, openTx.id, 'PENDING_PAYMENT'),
          data: { status: 'RESERVED' },
        });
        expect(mockStripe.paymentIntents.create).not.toHaveBeenCalled();
      },
    );

    it('returns the client secret when checkout is reloaded after authorization already completed', async () => {
      prisma.user.findUnique.mockResolvedValueOnce(buyer);
      prisma.listing.findUnique
        .mockResolvedValueOnce({ ...listing, status: 'RESERVED' })
        .mockResolvedValueOnce({ id: listing.id, status: 'RESERVED' });
      prisma.transaction.findFirst
        .mockResolvedValueOnce(null)
        .mockResolvedValueOnce({
          id: 'tx_paid',
          buyerId: buyer.id,
          sellerId: listing.sellerId,
          listingId: listing.id,
          stripePaymentIntentId: 'pi_open',
          orderStatus: 'PAID_PENDING_MEETUP',
          paymentStatus: 'PAID_HELD',
        });
      mockStripe.paymentIntents.retrieve.mockResolvedValueOnce({
        id: 'pi_open',
        status: 'requires_capture',
        client_secret: 'secret_open',
      });
      prisma.listing.updateMany.mockResolvedValueOnce({ count: 0 });
      prisma.transaction.findFirst.mockResolvedValueOnce({ id: 'tx_paid' });
      prisma.message.findFirst.mockResolvedValueOnce({ id: 'msg_escrow' });

      const result = await service.createPaymentIntent(buyer.clerkUserId, listing.id);

      expect(result).toEqual({ clientSecret: 'secret_open', paymentIntentId: 'pi_open', stripeAccountId: 'acct_seller' });
      expect(mockStripe.paymentIntents.create).not.toHaveBeenCalled();
      expect(notificationsService.createNotification).not.toHaveBeenCalled();
      expect(prisma.message.create).not.toHaveBeenCalled();
    });

    it('finishes reserving the listing when checkout is reloaded after meetup started', async () => {
      prisma.user.findUnique.mockImplementation(async ({ where }: any) => {
        if (where?.clerkUserId === buyer.clerkUserId) return buyer;
        if (where?.id === listing.sellerId) return { id: listing.sellerId, stripeAccountId: 'acct_seller' };
        if (where?.id === buyer.id) return { id: buyer.id, name: 'Alex' };
        return undefined;
      });
      prisma.listing.findUnique
        .mockResolvedValueOnce({ ...listing, status: 'PENDING_PAYMENT' })
        .mockResolvedValue({ id: listing.id, status: 'RESERVED', title: 'Desk lamp', seller: listing.seller });
      prisma.transaction.findUnique.mockResolvedValue({
        id: 'tx_paid',
        buyerId: buyer.id,
        sellerId: listing.sellerId,
        listingId: listing.id,
        stripePaymentIntentId: 'pi_open',
        orderStatus: 'MEETING_STARTED',
        paymentStatus: 'PAID_HELD',
      });
      prisma.transaction.findFirst
        .mockResolvedValueOnce(null)
        .mockResolvedValueOnce({
          id: 'tx_paid',
          buyerId: buyer.id,
          sellerId: listing.sellerId,
          listingId: listing.id,
          stripePaymentIntentId: 'pi_open',
          orderStatus: 'MEETING_STARTED',
          paymentStatus: 'PAID_HELD',
        })
        .mockResolvedValue({ id: 'tx_paid' });
      mockStripe.paymentIntents.retrieve.mockResolvedValueOnce({
        id: 'pi_open',
        status: 'requires_capture',
        client_secret: 'secret_open',
      });
      prisma.conversation.findFirst.mockResolvedValueOnce({ id: 'conv_existing' });

      const result = await service.createPaymentIntent(buyer.clerkUserId, listing.id);

      expect(result).toEqual({ clientSecret: 'secret_open', paymentIntentId: 'pi_open', stripeAccountId: 'acct_seller' });
      expect(prisma.transaction.updateMany).not.toHaveBeenCalledWith({
        where: { id: 'tx_paid', orderStatus: 'PENDING_PAYMENT' },
        data: expect.objectContaining({ orderStatus: 'PAID_PENDING_MEETUP' }),
      });
      expect(prisma.listing.updateMany).toHaveBeenCalledWith({
        where: listingOwnedWhere(listing.id, 'tx_paid', 'PENDING_PAYMENT'),
        data: { status: 'RESERVED' },
      });
      expect(notificationsService.createNotification).toHaveBeenCalled();
      expect(prisma.message.create).toHaveBeenCalled();
      expect(mockStripe.paymentIntents.create).not.toHaveBeenCalled();
    });

    it('finishes reservation side effects when checkout is reloaded after the listing was reserved without the escrow message', async () => {
      prisma.user.findUnique.mockImplementation(async ({ where }: any) => {
        if (where?.clerkUserId === buyer.clerkUserId) return buyer;
        if (where?.id === listing.sellerId) return { id: listing.sellerId, stripeAccountId: 'acct_seller' };
        if (where?.id === buyer.id) return { id: buyer.id, name: 'Alex' };
        return undefined;
      });
      prisma.listing.findUnique
        .mockResolvedValueOnce({ ...listing, status: 'RESERVED' })
        .mockResolvedValue({ id: listing.id, status: 'RESERVED', title: 'Desk lamp', seller: listing.seller });
      prisma.transaction.findUnique.mockResolvedValue({
        id: 'tx_paid',
        buyerId: buyer.id,
        sellerId: listing.sellerId,
        listingId: listing.id,
        stripePaymentIntentId: 'pi_open',
        orderStatus: 'PAID_PENDING_MEETUP',
        paymentStatus: 'PAID_HELD',
      });
      prisma.transaction.findFirst
        .mockResolvedValueOnce(null)
        .mockResolvedValueOnce({
          id: 'tx_paid',
          buyerId: buyer.id,
          sellerId: listing.sellerId,
          listingId: listing.id,
          stripePaymentIntentId: 'pi_open',
          orderStatus: 'PAID_PENDING_MEETUP',
          paymentStatus: 'PAID_HELD',
        })
        .mockResolvedValue({ id: 'tx_paid' });
      mockStripe.paymentIntents.retrieve.mockResolvedValueOnce({
        id: 'pi_open',
        status: 'requires_capture',
        client_secret: 'secret_open',
      });
      prisma.listing.updateMany.mockResolvedValueOnce({ count: 0 });
      prisma.conversation.findFirst.mockResolvedValueOnce({ id: 'conv_existing' });

      const result = await service.createPaymentIntent(buyer.clerkUserId, listing.id);

      expect(result).toEqual({ clientSecret: 'secret_open', paymentIntentId: 'pi_open', stripeAccountId: 'acct_seller' });
      expect(notificationsService.createNotification).toHaveBeenCalled();
      expect(prisma.message.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          senderId: buyer.id,
          listingId: listing.id,
          content: 'I have reserved this item with a Protected Payment via Orbit Escrow!',
        }),
      });
    });

    it('fails checkout reload when a stale unpaid PaymentIntent cannot be cancelled', async () => {
      const staleOpen = {
        id: 'tx_open',
        buyerId: buyer.id,
        listingId: listing.id,
        createdAt: new Date(Date.now() - 16 * 60 * 1000),
        stripePaymentIntentId: 'pi_open',
        orderStatus: 'PENDING_PAYMENT',
        paymentStatus: 'UNPAID',
      };
      prisma.user.findUnique.mockResolvedValueOnce(buyer);
      prisma.listing.findUnique.mockResolvedValueOnce({ ...listing, status: 'PENDING_PAYMENT' });
      prisma.transaction.findFirst.mockResolvedValueOnce(staleOpen);
      prisma.transaction.findUnique.mockResolvedValue(staleOpen);
      mockStripe.paymentIntents.retrieve.mockResolvedValue({ status: 'requires_payment_method' });
      mockStripe.paymentIntents.cancel.mockRejectedValueOnce(new Error('stripe unavailable'));
      const consoleError = jest.spyOn(console, 'error').mockImplementation(() => undefined);

      await expect(service.createPaymentIntent(buyer.clerkUserId, listing.id)).rejects.toThrow(BadGatewayException);
      expect(mockStripe.paymentIntents.create).not.toHaveBeenCalled();
      consoleError.mockRestore();
    });

    it('does not report a reservation when the listing is no longer held by this sale', async () => {
      prisma.user.findUnique.mockResolvedValueOnce(buyer);
      prisma.listing.findUnique.mockResolvedValue({ ...listing, status: 'PENDING_PAYMENT' });
      prisma.transaction.findFirst
        .mockResolvedValueOnce({
          id: 'tx_open',
          buyerId: buyer.id,
          sellerId: listing.sellerId,
          listingId: listing.id,
          createdAt: new Date(),
          stripePaymentIntentId: 'pi_open',
          orderStatus: 'PENDING_PAYMENT',
          paymentStatus: 'UNPAID',
        })
        .mockResolvedValue({ id: 'tx_later', orderStatus: 'PENDING_PAYMENT' });
      mockStripe.paymentIntents.retrieve.mockResolvedValue({
        id: 'pi_open',
        status: 'requires_capture',
        client_secret: 'secret_open',
      });
      prisma.listing.updateMany.mockResolvedValueOnce({ count: 0 });
      prisma.transaction.findUnique
        .mockResolvedValueOnce({
          id: 'tx_open',
          buyerId: buyer.id,
          sellerId: listing.sellerId,
          listingId: listing.id,
          stripePaymentIntentId: 'pi_open',
          orderStatus: 'PAID_PENDING_MEETUP',
          paymentStatus: 'PAID_HELD',
        })
        .mockResolvedValue({
          id: 'tx_open',
          buyerId: buyer.id,
          sellerId: listing.sellerId,
          listingId: listing.id,
          stripePaymentIntentId: 'pi_open',
          orderStatus: 'REFUNDED',
          paymentStatus: 'PAID_HELD',
        });

      await expect(service.createPaymentIntent(buyer.clerkUserId, listing.id))
        .rejects.toThrow('Listing is not active');
      expect(mockStripe.paymentIntents.cancel).toHaveBeenCalledWith('pi_open', {}, { stripeAccount: 'acct_seller' });
      expect(mockStripe.paymentIntents.create).not.toHaveBeenCalled();
    });

    it('starts a new checkout after reuse expires a stale unpaid hold', async () => {
      const staleOpen = {
        id: 'tx_open',
        buyerId: buyer.id,
        sellerId: listing.sellerId,
        listingId: listing.id,
        createdAt: new Date(Date.now() - 16 * 60 * 1000),
        stripePaymentIntentId: 'pi_open',
        orderStatus: 'PENDING_PAYMENT',
        paymentStatus: 'UNPAID',
      };
      prisma.user.findUnique.mockResolvedValueOnce(buyer);
      prisma.listing.findUnique
        .mockResolvedValueOnce({ ...listing, status: 'PENDING_PAYMENT' })
        .mockResolvedValueOnce(listing);
      prisma.transaction.findFirst.mockResolvedValueOnce(staleOpen);
      prisma.transaction.findUnique.mockResolvedValue(staleOpen);
      mockStripe.paymentIntents.retrieve.mockResolvedValue({ status: 'requires_payment_method' });
      prisma.offer.findFirst.mockResolvedValueOnce(null);
      mockStripe.paymentIntents.create.mockResolvedValueOnce({ id: 'pi_1', client_secret: 'secret_1' });

      const result = await service.createPaymentIntent(buyer.clerkUserId, listing.id);

      expect(result).toEqual({ clientSecret: 'secret_1', paymentIntentId: 'pi_1', stripeAccountId: 'acct_seller' });
      expect(mockStripe.paymentIntents.cancel).toHaveBeenCalledWith('pi_open', {}, { stripeAccount: 'acct_seller' });
      expect(mockStripe.paymentIntents.create).toHaveBeenCalled();
    });

    it('relists a PENDING_PAYMENT listing left by a closed checkout and starts a new hold', async () => {
      prisma.user.findUnique.mockResolvedValueOnce(buyer);
      prisma.listing.findUnique
        .mockResolvedValueOnce({ ...listing, status: 'PENDING_PAYMENT' })
        .mockResolvedValueOnce({ ...listing, status: 'PENDING_PAYMENT' })
        .mockResolvedValueOnce(listing);
      prisma.listing.findMany
        .mockResolvedValueOnce([])
        .mockResolvedValueOnce([{ id: listing.id }]);
      prisma.offer.findFirst.mockResolvedValueOnce(null);
      mockStripe.paymentIntents.create.mockResolvedValueOnce({ id: 'pi_1', client_secret: 'secret_1' });

      const result = await service.createPaymentIntent(buyer.clerkUserId, listing.id);

      expect(result).toEqual({ clientSecret: 'secret_1', paymentIntentId: 'pi_1', stripeAccountId: 'acct_seller' });
      expect(prisma.listing.updateMany).toHaveBeenCalledWith({
        where: listingReleaseWhere(listing.id),
        data: { status: 'ACTIVE' },
      });
      expect(prisma.$transaction).toHaveBeenCalled();
      expect(prisma.transaction.create).toHaveBeenCalled();
    });

    it('claims the listing and creates the checkout in one database transaction', async () => {
      prisma.user.findUnique.mockResolvedValueOnce(buyer);
      prisma.listing.findUnique.mockResolvedValue(listing);
      prisma.offer.findFirst.mockResolvedValueOnce(null);
      mockStripe.paymentIntents.create.mockResolvedValueOnce({ id: 'pi_1', client_secret: 'secret_1' });

      await service.createPaymentIntent(buyer.clerkUserId, listing.id);

      expect(prisma.$transaction).toHaveBeenCalled();
      expect(prisma.listing.updateMany.mock.invocationCallOrder[0])
        .toBeLessThan(prisma.transaction.create.mock.invocationCallOrder[0]);
    });
  });

  describe('capturePaymentAndPayout', () => {
    const heldTx = { id: 'tx_1', listingId: 'listing_1', sellerId: 'seller_db', paymentStatus: 'PAID_HELD', orderStatus: 'MEETING_STARTED', stripePaymentIntentId: 'pi_1', meetupCode: '482913' };

    it('captures the held payment, completes the transaction and marks the listing SOLD', async () => {
      prisma.transaction.findUnique.mockResolvedValueOnce(heldTx);
      mockStripe.paymentIntents.capture.mockResolvedValueOnce({ id: 'pi_1', status: 'succeeded' });

      const result = await service.capturePaymentAndPayout(heldTx.id, heldTx.meetupCode);

      expect(result.success).toBe(true);
      expect(prisma.transaction.updateMany).toHaveBeenCalledWith({
        where: {
          id: heldTx.id,
          paymentStatus: 'PAID_HELD',
          orderStatus: 'MEETING_STARTED',
          meetupCode: heldTx.meetupCode,
        },
        data: { paymentStatus: 'RELEASED_TO_SELLER', orderStatus: 'COMPLETED' },
      });
      expect(mockStripe.paymentIntents.capture).toHaveBeenCalledWith('pi_1', {}, { stripeAccount: 'acct_seller' });
      expect(prisma.listing.updateMany).toHaveBeenCalledWith({
        where: listingOwnedWhere(heldTx.listingId, heldTx.id, { in: ['PENDING_PAYMENT', 'RESERVED'] }),
        data: { status: 'SOLD' },
      });
    });

    it('does not capture when the reservation is no longer held', async () => {
      prisma.transaction.findUnique.mockResolvedValueOnce(heldTx);
      prisma.transaction.updateMany.mockResolvedValueOnce({ count: 0 });
      prisma.transaction.findUnique.mockResolvedValueOnce({ ...heldTx, orderStatus: 'REFUNDED', paymentStatus: 'PAID_HELD' });

      await expect(service.capturePaymentAndPayout(heldTx.id, heldTx.meetupCode)).rejects.toThrow('This reservation can no longer be verified');
      expect(mockStripe.paymentIntents.capture).not.toHaveBeenCalled();
    });

    it('does not capture when the live meetup code no longer matches', async () => {
      prisma.transaction.findUnique.mockResolvedValueOnce({ ...heldTx, meetupCode: '111111' });

      await expect(service.capturePaymentAndPayout(heldTx.id, heldTx.meetupCode)).rejects.toThrow('This reservation can no longer be verified');
      expect(prisma.transaction.updateMany).not.toHaveBeenCalled();
      expect(mockStripe.paymentIntents.capture).not.toHaveBeenCalled();
    });

    it('does not capture a paid reservation before the meetup has started', async () => {
      prisma.transaction.findUnique.mockResolvedValueOnce({ ...heldTx, orderStatus: 'PAID_PENDING_MEETUP', meetupCode: null });

      await expect(service.capturePaymentAndPayout(heldTx.id, heldTx.meetupCode)).rejects.toThrow('This reservation can no longer be verified');
      expect(mockStripe.paymentIntents.capture).not.toHaveBeenCalled();
    });

    it('does not capture when a superseded code loses the live claim', async () => {
      prisma.transaction.findUnique
        .mockResolvedValueOnce(heldTx)
        .mockResolvedValueOnce({ ...heldTx, meetupCode: '111111' });
      prisma.transaction.updateMany.mockResolvedValueOnce({ count: 0 });

      await expect(service.capturePaymentAndPayout(heldTx.id, heldTx.meetupCode)).rejects.toThrow('This reservation can no longer be verified');
      expect(mockStripe.paymentIntents.capture).not.toHaveBeenCalled();
    });

    it('captures a still-open PaymentIntent when capture is retried after the order claim', async () => {
      prisma.transaction.findUnique.mockResolvedValueOnce({
        ...heldTx,
        paymentStatus: 'RELEASED_TO_SELLER',
        orderStatus: 'COMPLETED',
      });
      mockStripe.paymentIntents.retrieve.mockResolvedValueOnce({ id: 'pi_1', status: 'requires_capture' });
      mockStripe.paymentIntents.capture.mockResolvedValueOnce({ id: 'pi_1', status: 'succeeded' });

      await expect(service.capturePaymentAndPayout(heldTx.id)).resolves.toEqual({
        success: true,
        paymentIntent: { id: 'pi_1', status: 'succeeded' },
      });
      expect(mockStripe.paymentIntents.retrieve).toHaveBeenCalledWith('pi_1', {}, { stripeAccount: 'acct_seller' });
      expect(mockStripe.paymentIntents.capture).toHaveBeenCalledWith('pi_1', {}, { stripeAccount: 'acct_seller' });
      expect(prisma.listing.updateMany).toHaveBeenCalledWith({
        where: listingOwnedWhere(heldTx.listingId, heldTx.id, { in: ['PENDING_PAYMENT', 'RESERVED'] }),
        data: { status: 'SOLD' },
      });
    });

    it('marks the listing SOLD on retry only after Stripe already captured the payment', async () => {
      prisma.transaction.findUnique.mockResolvedValueOnce({
        ...heldTx,
        paymentStatus: 'RELEASED_TO_SELLER',
        orderStatus: 'COMPLETED',
      });
      mockStripe.paymentIntents.retrieve.mockResolvedValueOnce({ id: 'pi_1', status: 'succeeded' });

      await expect(service.capturePaymentAndPayout(heldTx.id)).resolves.toEqual({
        success: true,
        paymentIntent: { id: 'pi_1', status: 'succeeded' },
      });
      expect(mockStripe.paymentIntents.capture).not.toHaveBeenCalled();
      expect(prisma.listing.updateMany).toHaveBeenCalledWith({
        where: listingOwnedWhere(heldTx.listingId, heldTx.id, { in: ['PENDING_PAYMENT', 'RESERVED'] }),
        data: { status: 'SOLD' },
      });
    });

    it('does not mark the listing SOLD when a capture retry still cannot capture', async () => {
      prisma.transaction.findUnique.mockResolvedValueOnce({
        ...heldTx,
        paymentStatus: 'RELEASED_TO_SELLER',
        orderStatus: 'COMPLETED',
      });
      mockStripe.paymentIntents.retrieve
        .mockResolvedValueOnce({ id: 'pi_1', status: 'requires_capture' })
        .mockResolvedValueOnce({ id: 'pi_1', status: 'requires_capture' });
      mockStripe.paymentIntents.capture.mockRejectedValueOnce(new Error('card_declined'));
      const consoleError = jest.spyOn(console, 'error').mockImplementation(() => undefined);

      await expect(service.capturePaymentAndPayout(heldTx.id)).rejects.toBeInstanceOf(BadGatewayException);
      expect(prisma.transaction.updateMany).toHaveBeenCalledWith({
        where: {
          id: heldTx.id,
          paymentStatus: 'RELEASED_TO_SELLER',
          orderStatus: 'COMPLETED',
        },
        data: { paymentStatus: 'PAID_HELD', orderStatus: 'MEETING_STARTED' },
      });
      expect(prisma.listing.updateMany).toHaveBeenCalledWith({
        where: listingOwnedWhere(heldTx.listingId, heldTx.id, { in: ['PENDING_PAYMENT', 'RESERVED'] }),
        data: { status: 'SOLD' },
      });
      expect(prisma.listing.updateMany).toHaveBeenCalledWith({
        where: listingOwnedWhere(heldTx.listingId, heldTx.id, 'SOLD'),
        data: { status: 'RESERVED' },
      });
      consoleError.mockRestore();
    });

    it('keeps a claimed capture when a retry capture fails and the PaymentIntent cannot be read', async () => {
      prisma.transaction.findUnique.mockResolvedValueOnce({
        ...heldTx,
        paymentStatus: 'RELEASED_TO_SELLER',
        orderStatus: 'COMPLETED',
      });
      mockStripe.paymentIntents.retrieve
        .mockResolvedValueOnce({ id: 'pi_1', status: 'requires_capture' })
        .mockRejectedValueOnce(new Error('stripe unavailable'));
      mockStripe.paymentIntents.capture.mockRejectedValueOnce(new Error('timeout'));
      const consoleError = jest.spyOn(console, 'error').mockImplementation(() => undefined);

      await expect(service.capturePaymentAndPayout(heldTx.id)).rejects.toBeInstanceOf(BadGatewayException);
      expect(prisma.transaction.updateMany).not.toHaveBeenCalledWith({
        where: {
          id: heldTx.id,
          paymentStatus: 'RELEASED_TO_SELLER',
          orderStatus: 'COMPLETED',
        },
        data: { paymentStatus: 'PAID_HELD', orderStatus: 'MEETING_STARTED' },
      });
      expect(prisma.listing.updateMany).toHaveBeenCalledWith({
        where: listingOwnedWhere(heldTx.listingId, heldTx.id, { in: ['PENDING_PAYMENT', 'RESERVED'] }),
        data: { status: 'SOLD' },
      });
      expect(prisma.listing.updateMany).not.toHaveBeenCalledWith({
        where: listingOwnedWhere(heldTx.listingId, heldTx.id, 'SOLD'),
        data: { status: 'RESERVED' },
      });
      consoleError.mockRestore();
    });

    it('rolls a claimed capture back when a retry capture fails and the PaymentIntent is canceled', async () => {
      prisma.transaction.findUnique.mockResolvedValueOnce({
        ...heldTx,
        paymentStatus: 'RELEASED_TO_SELLER',
        orderStatus: 'COMPLETED',
      });
      mockStripe.paymentIntents.retrieve
        .mockResolvedValueOnce({ id: 'pi_1', status: 'requires_capture' })
        .mockResolvedValueOnce({ id: 'pi_1', status: 'canceled' });
      mockStripe.paymentIntents.capture.mockRejectedValueOnce(new Error('capture_failed'));
      const consoleError = jest.spyOn(console, 'error').mockImplementation(() => undefined);

      await expect(service.capturePaymentAndPayout(heldTx.id)).rejects.toBeInstanceOf(BadGatewayException);
      expect(prisma.transaction.updateMany).toHaveBeenCalledWith({
        where: {
          id: heldTx.id,
          paymentStatus: 'RELEASED_TO_SELLER',
          orderStatus: 'COMPLETED',
        },
        data: { paymentStatus: 'PAID_HELD', orderStatus: 'MEETING_STARTED' },
      });
      expect(prisma.listing.updateMany).toHaveBeenCalledWith({
        where: listingOwnedWhere(heldTx.listingId, heldTx.id, { in: ['PENDING_PAYMENT', 'RESERVED'] }),
        data: { status: 'SOLD' },
      });
      expect(prisma.listing.updateMany).toHaveBeenCalledWith({
        where: listingOwnedWhere(heldTx.listingId, heldTx.id, 'SOLD'),
        data: { status: 'RESERVED' },
      });
      consoleError.mockRestore();
    });

    it('rolls a claimed capture back when a retry finds the PaymentIntent canceled', async () => {
      prisma.transaction.findUnique.mockResolvedValueOnce({
        ...heldTx,
        paymentStatus: 'RELEASED_TO_SELLER',
        orderStatus: 'COMPLETED',
      });
      mockStripe.paymentIntents.retrieve.mockResolvedValueOnce({ id: 'pi_1', status: 'canceled' });

      await expect(service.capturePaymentAndPayout(heldTx.id)).rejects.toThrow('Payment is not currently held');
      expect(prisma.transaction.updateMany).toHaveBeenCalledWith({
        where: {
          id: heldTx.id,
          paymentStatus: 'RELEASED_TO_SELLER',
          orderStatus: 'COMPLETED',
        },
        data: { paymentStatus: 'PAID_HELD', orderStatus: 'MEETING_STARTED' },
      });
      expect(prisma.listing.updateMany).toHaveBeenCalledWith({
        where: listingOwnedWhere(heldTx.listingId, heldTx.id, { in: ['PENDING_PAYMENT', 'RESERVED'] }),
        data: { status: 'SOLD' },
      });
      expect(prisma.listing.updateMany).toHaveBeenCalledWith({
        where: listingOwnedWhere(heldTx.listingId, heldTx.id, 'SOLD'),
        data: { status: 'RESERVED' },
      });
    });

    it('keeps a claimed capture when a retry cannot read the PaymentIntent', async () => {
      prisma.transaction.findUnique.mockResolvedValueOnce({
        ...heldTx,
        paymentStatus: 'RELEASED_TO_SELLER',
        orderStatus: 'COMPLETED',
      });
      mockStripe.paymentIntents.retrieve.mockRejectedValueOnce(new Error('stripe unavailable'));
      const consoleError = jest.spyOn(console, 'error').mockImplementation(() => undefined);

      await expect(service.capturePaymentAndPayout(heldTx.id)).rejects.toBeInstanceOf(BadGatewayException);
      expect(prisma.transaction.updateMany).not.toHaveBeenCalledWith({
        where: {
          id: heldTx.id,
          paymentStatus: 'RELEASED_TO_SELLER',
          orderStatus: 'COMPLETED',
        },
        data: { paymentStatus: 'PAID_HELD', orderStatus: 'MEETING_STARTED' },
      });
      expect(prisma.listing.updateMany).toHaveBeenCalledWith({
        where: listingOwnedWhere(heldTx.listingId, heldTx.id, { in: ['PENDING_PAYMENT', 'RESERVED'] }),
        data: { status: 'SOLD' },
      });
      expect(prisma.listing.updateMany).not.toHaveBeenCalledWith({
        where: listingOwnedWhere(heldTx.listingId, heldTx.id, 'SOLD'),
        data: { status: 'RESERVED' },
      });
      consoleError.mockRestore();
    });

    it('captures on a lost-claim retry when the order is already completed', async () => {
      prisma.transaction.findUnique
        .mockResolvedValueOnce(heldTx)
        .mockResolvedValueOnce({
          ...heldTx,
          paymentStatus: 'RELEASED_TO_SELLER',
          orderStatus: 'COMPLETED',
        });
      prisma.transaction.updateMany.mockResolvedValueOnce({ count: 0 });
      mockStripe.paymentIntents.retrieve.mockResolvedValueOnce({ id: 'pi_1', status: 'requires_capture' });
      mockStripe.paymentIntents.capture.mockResolvedValueOnce({ id: 'pi_1', status: 'succeeded' });

      await expect(service.capturePaymentAndPayout(heldTx.id, heldTx.meetupCode)).resolves.toEqual({
        success: true,
        paymentIntent: { id: 'pi_1', status: 'succeeded' },
      });
      expect(mockStripe.paymentIntents.capture).toHaveBeenCalledWith('pi_1', {}, { stripeAccount: 'acct_seller' });
      expect(prisma.listing.updateMany).toHaveBeenCalledWith({
        where: listingOwnedWhere(heldTx.listingId, heldTx.id, { in: ['PENDING_PAYMENT', 'RESERVED'] }),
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
      await expect(service.capturePaymentAndPayout('missing')).rejects.toThrow(NotFoundException);
    });

    it('does not complete the sale when the Stripe capture fails', async () => {
      prisma.transaction.findUnique.mockResolvedValueOnce(heldTx);
      mockStripe.paymentIntents.capture.mockRejectedValueOnce(new Error('card_declined'));
      mockStripe.paymentIntents.retrieve.mockResolvedValueOnce({ id: 'pi_1', status: 'requires_capture' });
      const consoleError = jest.spyOn(console, 'error').mockImplementation(() => undefined);

      await expect(service.capturePaymentAndPayout(heldTx.id, heldTx.meetupCode)).rejects.toBeInstanceOf(BadGatewayException);
      expect(prisma.transaction.updateMany).toHaveBeenCalledWith({
        where: {
          id: heldTx.id,
          paymentStatus: 'RELEASED_TO_SELLER',
          orderStatus: 'COMPLETED',
        },
        data: { paymentStatus: 'PAID_HELD', orderStatus: 'MEETING_STARTED' },
      });
      expect(prisma.listing.updateMany).toHaveBeenCalledWith({
        where: listingOwnedWhere(heldTx.listingId, heldTx.id, { in: ['PENDING_PAYMENT', 'RESERVED'] }),
        data: { status: 'SOLD' },
      });
      expect(prisma.listing.updateMany).toHaveBeenCalledWith({
        where: listingOwnedWhere(heldTx.listingId, heldTx.id, 'SOLD'),
        data: { status: 'RESERVED' },
      });
      consoleError.mockRestore();
    });

    it.each(['canceled', 'requires_payment_method'])(
      'rolls the completed claim back when capture fails and the PaymentIntent is %s',
      async (status) => {
        prisma.transaction.findUnique.mockResolvedValueOnce(heldTx);
        mockStripe.paymentIntents.capture.mockRejectedValueOnce(new Error('capture_failed'));
        mockStripe.paymentIntents.retrieve.mockResolvedValueOnce({ id: 'pi_1', status });
        const consoleError = jest.spyOn(console, 'error').mockImplementation(() => undefined);

        await expect(service.capturePaymentAndPayout(heldTx.id, heldTx.meetupCode)).rejects.toBeInstanceOf(BadGatewayException);
        expect(prisma.transaction.updateMany).toHaveBeenCalledWith({
          where: {
            id: heldTx.id,
            paymentStatus: 'RELEASED_TO_SELLER',
            orderStatus: 'COMPLETED',
          },
          data: { paymentStatus: 'PAID_HELD', orderStatus: 'MEETING_STARTED' },
        });
        expect(prisma.listing.updateMany).toHaveBeenCalledWith({
          where: listingOwnedWhere(heldTx.listingId, heldTx.id, { in: ['PENDING_PAYMENT', 'RESERVED'] }),
          data: { status: 'SOLD' },
        });
        expect(prisma.listing.updateMany).toHaveBeenCalledWith({
          where: listingOwnedWhere(heldTx.listingId, heldTx.id, 'SOLD'),
          data: { status: 'RESERVED' },
        });
        consoleError.mockRestore();
      },
    );

    it('keeps the completed claim when capture fails and the PaymentIntent cannot be read', async () => {
      prisma.transaction.findUnique.mockResolvedValueOnce(heldTx);
      mockStripe.paymentIntents.capture.mockRejectedValueOnce(new Error('timeout'));
      mockStripe.paymentIntents.retrieve.mockRejectedValueOnce(new Error('stripe unavailable'));
      const consoleError = jest.spyOn(console, 'error').mockImplementation(() => undefined);

      await expect(service.capturePaymentAndPayout(heldTx.id, heldTx.meetupCode)).rejects.toBeInstanceOf(BadGatewayException);
      expect(prisma.transaction.updateMany).not.toHaveBeenCalledWith({
        where: {
          id: heldTx.id,
          paymentStatus: 'RELEASED_TO_SELLER',
          orderStatus: 'COMPLETED',
        },
        data: { paymentStatus: 'PAID_HELD', orderStatus: 'MEETING_STARTED' },
      });
      expect(prisma.listing.updateMany).toHaveBeenCalledWith({
        where: listingOwnedWhere(heldTx.listingId, heldTx.id, { in: ['PENDING_PAYMENT', 'RESERVED'] }),
        data: { status: 'SOLD' },
      });
      expect(prisma.listing.updateMany).not.toHaveBeenCalledWith({
        where: listingOwnedWhere(heldTx.listingId, heldTx.id, 'SOLD'),
        data: { status: 'RESERVED' },
      });
      consoleError.mockRestore();
    });

    it('keeps the completed claim when capture times out after Stripe already succeeded', async () => {
      prisma.transaction.findUnique.mockResolvedValueOnce(heldTx);
      mockStripe.paymentIntents.capture.mockRejectedValueOnce(new Error('timeout'));
      mockStripe.paymentIntents.retrieve.mockResolvedValueOnce({ id: 'pi_1', status: 'succeeded' });
      const consoleError = jest.spyOn(console, 'error').mockImplementation(() => undefined);

      await expect(service.capturePaymentAndPayout(heldTx.id, heldTx.meetupCode)).resolves.toEqual({
        success: true,
        paymentIntent: { id: 'pi_1', status: 'succeeded' },
      });
      expect(prisma.transaction.updateMany).not.toHaveBeenCalledWith({
        where: {
          id: heldTx.id,
          paymentStatus: 'RELEASED_TO_SELLER',
          orderStatus: 'COMPLETED',
        },
        data: { paymentStatus: 'PAID_HELD', orderStatus: 'MEETING_STARTED' },
      });
      expect(prisma.listing.updateMany).toHaveBeenCalledWith({
        where: listingOwnedWhere(heldTx.listingId, heldTx.id, { in: ['PENDING_PAYMENT', 'RESERVED'] }),
        data: { status: 'SOLD' },
      });
      consoleError.mockRestore();
    });

    it('marks a still-pending listing SOLD after capture when authorization never reserved it', async () => {
      prisma.transaction.findUnique.mockResolvedValueOnce(heldTx);
      mockStripe.paymentIntents.capture.mockResolvedValueOnce({ id: 'pi_1', status: 'succeeded' });

      await expect(service.capturePaymentAndPayout(heldTx.id, heldTx.meetupCode)).resolves.toEqual({
        success: true,
        paymentIntent: { id: 'pi_1', status: 'succeeded' },
      });
      expect(prisma.listing.updateMany).toHaveBeenCalledWith({
        where: listingOwnedWhere(heldTx.listingId, heldTx.id, { in: ['PENDING_PAYMENT', 'RESERVED'] }),
        data: { status: 'SOLD' },
      });
    });

    it('fails the capture when the listing SOLD write does not take', async () => {
      prisma.transaction.findUnique.mockResolvedValueOnce(heldTx);
      mockStripe.paymentIntents.capture.mockResolvedValueOnce({ id: 'pi_1', status: 'succeeded' });
      prisma.listing.updateMany.mockResolvedValueOnce({ count: 0 });
      prisma.listing.findUnique.mockResolvedValueOnce({ id: heldTx.listingId, status: 'ACTIVE' });

      await expect(service.capturePaymentAndPayout(heldTx.id, heldTx.meetupCode)).rejects.toThrow('Could not mark the listing sold. Please try again.');
      expect(mockStripe.paymentIntents.capture).not.toHaveBeenCalled();
    });

    it('does not mark SOLD a listing a later checkout now owns', async () => {
      prisma.transaction.findUnique.mockResolvedValueOnce(heldTx);
      mockStripe.paymentIntents.capture.mockResolvedValueOnce({ id: 'pi_1', status: 'succeeded' });
      prisma.listing.updateMany.mockResolvedValueOnce({ count: 0 });
      prisma.listing.findUnique.mockResolvedValueOnce({ id: heldTx.listingId, status: 'PENDING_PAYMENT' });
      prisma.transaction.findFirst.mockResolvedValueOnce({ id: 'tx_later' });

      await expect(service.capturePaymentAndPayout(heldTx.id, heldTx.meetupCode)).rejects.toThrow('Could not mark the listing sold. Please try again.');
    });

    it('does not treat an unowned SOLD listing as this sale', async () => {
      prisma.transaction.findUnique
        .mockResolvedValueOnce(heldTx)
        .mockResolvedValueOnce({ ...heldTx, paymentStatus: 'RELEASED_TO_SELLER', orderStatus: 'COMPLETED' });
      mockStripe.paymentIntents.capture.mockResolvedValueOnce({ id: 'pi_1', status: 'succeeded' });
      prisma.listing.updateMany.mockResolvedValueOnce({ count: 0 });
      prisma.listing.findUnique.mockResolvedValueOnce({ id: heldTx.listingId, status: 'SOLD' });
      prisma.transaction.findFirst.mockResolvedValueOnce(null);

      await expect(service.capturePaymentAndPayout(heldTx.id, heldTx.meetupCode)).rejects.toThrow('Could not mark the listing sold. Please try again.');
    });

    it('does not report a failed capture when the database update fails after Stripe captured', async () => {
      prisma.transaction.findUnique.mockResolvedValueOnce(heldTx);
      mockStripe.paymentIntents.capture.mockResolvedValueOnce({ id: 'pi_1', status: 'succeeded' });
      const dbError = new Error('connection lost');
      prisma.listing.updateMany
        .mockResolvedValueOnce({ count: 1 })
        .mockRejectedValueOnce(dbError);
      const consoleError = jest.spyOn(console, 'error').mockImplementation(() => undefined);

      const attempt = service.capturePaymentAndPayout(heldTx.id, heldTx.meetupCode);

      await expect(attempt).rejects.toBe(dbError);
      await expect(attempt).rejects.not.toBeInstanceOf(BadGatewayException);
      expect(consoleError).toHaveBeenCalledWith(expect.stringContaining('Stripe capture succeeded for PaymentIntent pi_1'));
      consoleError.mockRestore();
    });
  });

  describe('releaseStripePayment', () => {
    const capturedTx = {
      id: 'tx_1',
      sellerId: 'seller_db',
      stripePaymentIntentId: 'pi_1',
      paymentStatus: 'PAID_HELD',
    };

    it('refunds a succeeded PaymentIntent', async () => {
      mockStripe.paymentIntents.retrieve.mockResolvedValueOnce({
        id: 'pi_1',
        status: 'succeeded',
        latest_charge: { refunded: false, amount: 2500, amount_refunded: 0 },
      });
      mockStripe.refunds.create.mockResolvedValueOnce({ id: 're_1' });

      await expect(service.releaseStripePayment(capturedTx)).resolves.toEqual({ released: true, refunded: true });
      expect(mockStripe.refunds.create).toHaveBeenCalledWith({ payment_intent: 'pi_1' }, { stripeAccount: 'acct_seller' });
      expect(prisma.transaction.updateMany).toHaveBeenCalledWith({
        where: { id: capturedTx.id, stripeReleasedAt: null },
        data: { stripeReleasedAt: expect.any(Date) },
      });
    });

    it('does not retrieve a PaymentIntent that is already marked Stripe-released', async () => {
      await expect(service.releaseStripePayment({
        ...capturedTx,
        orderStatus: 'REFUNDED',
        stripeReleasedAt: new Date(),
      })).resolves.toEqual({ released: true, refunded: true });
      expect(mockStripe.paymentIntents.retrieve).not.toHaveBeenCalled();
      expect(mockStripe.refunds.create).not.toHaveBeenCalled();
    });

    it('treats an already fully refunded succeeded PaymentIntent as released', async () => {
      mockStripe.paymentIntents.retrieve.mockResolvedValueOnce({
        id: 'pi_1',
        status: 'succeeded',
        latest_charge: { refunded: true, amount: 2500, amount_refunded: 2500 },
      });

      await expect(service.releaseStripePayment(capturedTx)).resolves.toEqual({ released: true, refunded: true });
      expect(mockStripe.refunds.create).not.toHaveBeenCalled();
    });

    it('treats a refund retry as released when Stripe reports the charge already refunded', async () => {
      mockStripe.paymentIntents.retrieve
        .mockResolvedValueOnce({
          id: 'pi_1',
          status: 'succeeded',
          latest_charge: { refunded: false, amount: 2500, amount_refunded: 0 },
        })
        .mockResolvedValueOnce({
          id: 'pi_1',
          status: 'succeeded',
          latest_charge: { refunded: true, amount: 2500, amount_refunded: 2500 },
        });
      mockStripe.refunds.create.mockRejectedValueOnce(new Error('Charge ch_1 has already been refunded.'));
      const consoleError = jest.spyOn(console, 'error').mockImplementation(() => undefined);

      await expect(service.releaseStripePayment(capturedTx)).resolves.toEqual({ released: true, refunded: true });
      consoleError.mockRestore();
    });

    it('treats a cancel retry as released when Stripe already canceled the PaymentIntent', async () => {
      mockStripe.paymentIntents.retrieve
        .mockResolvedValueOnce({ id: 'pi_1', status: 'requires_payment_method' })
        .mockResolvedValueOnce({ id: 'pi_1', status: 'requires_payment_method' })
        .mockResolvedValueOnce({ id: 'pi_1', status: 'canceled' });
      mockStripe.paymentIntents.cancel.mockRejectedValueOnce(new Error('You cannot cancel this PaymentIntent because it has a status of canceled.'));
      const consoleError = jest.spyOn(console, 'error').mockImplementation(() => undefined);

      await expect(service.releaseStripePayment({
        id: 'tx_1',
        sellerId: 'seller_db',
        stripePaymentIntentId: 'pi_1',
        paymentStatus: 'UNPAID',
      })).resolves.toEqual({ released: true, refunded: false });
      expect(mockStripe.paymentIntents.cancel).toHaveBeenCalledWith('pi_1', {}, { stripeAccount: 'acct_seller' });
      consoleError.mockRestore();
    });
  });

  describe('handleWebhook', () => {
    const body = Buffer.from('{}');
    const tx = { id: 'tx_1', listingId: 'listing_1', buyerId: 'buyer_db', sellerId: 'seller_db', orderStatus: 'PENDING_PAYMENT', paymentStatus: 'UNPAID', stripePaymentIntentId: 'pi_1' };

    beforeEach(() => {
      process.env.STRIPE_WEBHOOK_SECRET = 'whsec_test';
      delete process.env.STRIPE_CONNECT_WEBHOOK_SECRET;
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

    it('accepts a connected-account event signed with the Connect webhook secret', async () => {
      process.env.STRIPE_CONNECT_WEBHOOK_SECRET = 'whsec_connect';
      mockStripe.webhooks.constructEvent.mockImplementation((_payload: Buffer, _sig: string, secret: string) => {
        if (secret === 'whsec_connect') {
          return {
            type: 'payment_intent.amount_capturable_updated',
            account: 'acct_seller',
            data: { object: { id: 'pi_1' } },
          };
        }
        throw new Error('No signatures found matching the expected signature');
      });
      prisma.transaction.findUnique
        .mockResolvedValueOnce(tx)
        .mockResolvedValue({ ...tx, orderStatus: 'PAID_PENDING_MEETUP', paymentStatus: 'PAID_HELD' });
      prisma.transaction.findFirst.mockResolvedValue({ id: tx.id });
      prisma.conversation.findFirst.mockResolvedValueOnce({ id: 'conv_existing' });
      prisma.user.findUnique.mockResolvedValueOnce({ id: 'buyer_db', name: 'Alex' });
      prisma.listing.findUnique
        .mockResolvedValueOnce({ id: 'listing_1', status: 'RESERVED' })
        .mockResolvedValueOnce({ id: 'listing_1', title: 'Desk lamp' });

      await expect(service.handleWebhook('sig', body)).resolves.toEqual({ received: true });
      expect(mockStripe.webhooks.constructEvent).toHaveBeenCalledWith(body, 'sig', 'whsec_test');
      expect(mockStripe.webhooks.constructEvent).toHaveBeenCalledWith(body, 'sig', 'whsec_connect');
      expect(prisma.transaction.updateMany).toHaveBeenCalledWith({
        where: { id: tx.id, orderStatus: 'PENDING_PAYMENT' },
        data: { paymentStatus: 'PAID_HELD', orderStatus: 'PAID_PENDING_MEETUP' },
      });
    });

    it('reserves the listing when a connected-account authorization webhook arrives', async () => {
      mockStripe.webhooks.constructEvent.mockReturnValueOnce({
        type: 'payment_intent.amount_capturable_updated',
        account: 'acct_seller',
        data: { object: { id: 'pi_1' } },
      });
      prisma.transaction.findUnique
        .mockResolvedValueOnce(tx)
        .mockResolvedValue({ ...tx, orderStatus: 'PAID_PENDING_MEETUP', paymentStatus: 'PAID_HELD' });
      prisma.transaction.findFirst.mockResolvedValue({ id: tx.id });
      prisma.conversation.findFirst.mockResolvedValueOnce({ id: 'conv_existing' });
      prisma.user.findUnique.mockResolvedValueOnce({ id: 'buyer_db', name: 'Alex' });
      prisma.listing.findUnique
        .mockResolvedValueOnce({ id: 'listing_1', status: 'RESERVED' })
        .mockResolvedValueOnce({ id: 'listing_1', title: 'Desk lamp' });

      await expect(service.handleWebhook('sig', body)).resolves.toEqual({ received: true });
      expect(prisma.transaction.updateMany).toHaveBeenCalledWith({
        where: { id: tx.id, orderStatus: 'PENDING_PAYMENT' },
        data: { paymentStatus: 'PAID_HELD', orderStatus: 'PAID_PENDING_MEETUP' },
      });
    });

    it('moves funds to PAID_HELD and reserves the listing when the payment is authorized', async () => {
      mockStripe.webhooks.constructEvent.mockReturnValueOnce({
        type: 'payment_intent.amount_capturable_updated',
        data: { object: { id: 'pi_1' } },
      });
      prisma.transaction.findUnique
        .mockResolvedValueOnce(tx)
        .mockResolvedValue({ ...tx, orderStatus: 'PAID_PENDING_MEETUP', paymentStatus: 'PAID_HELD' });
      prisma.transaction.findFirst.mockResolvedValue({ id: tx.id });
      prisma.conversation.findFirst.mockResolvedValueOnce(null);
      prisma.conversation.create.mockResolvedValueOnce({ id: 'conv_1' });
      prisma.user.findUnique.mockResolvedValueOnce({ id: 'buyer_db', name: 'Alex' });
      prisma.listing.findUnique
        .mockResolvedValueOnce({ id: 'listing_1', status: 'RESERVED' })
        .mockResolvedValueOnce({ id: 'listing_1', title: 'Desk lamp' });

      await service.handleWebhook('sig', body);

      expect(prisma.transaction.findUnique).toHaveBeenCalledWith({ where: { stripePaymentIntentId: 'pi_1' } });
      expect(prisma.transaction.updateMany).toHaveBeenCalledWith({
        where: { id: tx.id, orderStatus: 'PENDING_PAYMENT' },
        data: { paymentStatus: 'PAID_HELD', orderStatus: 'PAID_PENDING_MEETUP' },
      });
      expect(prisma.listing.updateMany).toHaveBeenCalledWith({
        where: listingOwnedWhere(tx.listingId, tx.id, 'PENDING_PAYMENT'),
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
        .mockResolvedValue({ ...tx, orderStatus: 'PAID_PENDING_MEETUP', paymentStatus: 'PAID_HELD' });
      prisma.transaction.findFirst.mockResolvedValue({ id: tx.id });
      prisma.conversation.findFirst.mockResolvedValueOnce({ id: 'conv_existing' });
      prisma.user.findUnique.mockResolvedValueOnce(null);
      prisma.listing.findUnique
        .mockResolvedValueOnce({ id: 'listing_1', status: 'RESERVED' })
        .mockResolvedValueOnce(null);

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
      mockStripe.paymentIntents.retrieve.mockResolvedValue({ status: 'requires_payment_method' });

      await service.handleWebhook('sig', body);

      expect(prisma.transaction.updateMany.mock.invocationCallOrder[0])
        .toBeLessThan(mockStripe.paymentIntents.cancel.mock.invocationCallOrder[0]);
      expect(mockStripe.paymentIntents.cancel).toHaveBeenCalledWith('pi_1', {}, { stripeAccount: 'acct_seller' });
      expect(prisma.transaction.updateMany).toHaveBeenCalledWith({
        where: { id: tx.id, orderStatus: 'PENDING_PAYMENT' },
        data: expect.objectContaining({ paymentStatus: 'UNPAID', orderStatus: 'CANCELLED' }),
      });
      expect(prisma.listing.updateMany).toHaveBeenCalledWith({
        where: {
          id: tx.listingId,
          ...listingReleaseWhere(),
        },
        data: { status: 'ACTIVE' },
      });
    });

    it('completes the reservation when payment_intent.canceled races with a newly authorized hold', async () => {
      mockStripe.webhooks.constructEvent.mockReturnValueOnce({
        type: 'payment_intent.canceled',
        data: { object: { id: 'pi_1' } },
      });
      prisma.transaction.findUnique
        .mockResolvedValueOnce(tx)
        .mockResolvedValueOnce(tx)
        .mockResolvedValueOnce({ ...tx, orderStatus: 'EXPIRED' })
        .mockResolvedValue({ ...tx, orderStatus: 'EXPIRED' });
      let retrieveCount = 0;
      mockStripe.paymentIntents.retrieve.mockImplementation(async () => {
        retrieveCount += 1;
        return retrieveCount <= 3
          ? { status: 'requires_confirmation' }
          : { status: 'requires_capture' };
      });
      prisma.listing.findUnique.mockResolvedValue({ id: tx.listingId, status: 'PENDING_PAYMENT', title: 'Desk lamp' });
      prisma.conversation.findFirst.mockResolvedValueOnce({ id: 'conv_existing' });
      prisma.user.findUnique.mockResolvedValueOnce({ id: 'buyer_db', name: 'Alex' });

      await service.handleWebhook('sig', body);

      expect(prisma.transaction.updateMany).toHaveBeenCalledWith({
        where: { id: tx.id, orderStatus: 'EXPIRED' },
        data: { paymentStatus: 'PAID_HELD', orderStatus: 'PAID_PENDING_MEETUP' },
      });
      expect(mockStripe.paymentIntents.cancel).not.toHaveBeenCalled();
    });

    it('expires the checkout and relists the item when Stripe cancels the PaymentIntent', async () => {
      mockStripe.webhooks.constructEvent.mockReturnValueOnce({
        type: 'payment_intent.canceled',
        data: { object: { id: 'pi_1' } },
      });
      prisma.transaction.findUnique.mockResolvedValue(tx);
      mockStripe.paymentIntents.retrieve.mockResolvedValue({ status: 'canceled' });

      await service.handleWebhook('sig', body);

      expect(prisma.transaction.updateMany).toHaveBeenCalledWith({
        where: { id: tx.id, orderStatus: 'PENDING_PAYMENT' },
        data: expect.objectContaining({ orderStatus: 'EXPIRED' }),
      });
      expect(prisma.listing.updateMany).toHaveBeenCalledWith({
        where: {
          id: tx.listingId,
          ...listingReleaseWhere(),
        },
        data: { status: 'ACTIVE' },
      });
    });

    it.each(['COMPLETED', 'MEETUP_CONFIRMED', 'COMPLETED_BY_SELLER', 'DECLINED'])(
      'ignores a repeated authorization after the sale has already moved on (%s)',
      async (orderStatus) => {
        mockStripe.webhooks.constructEvent.mockReturnValueOnce({
          type: 'payment_intent.amount_capturable_updated',
          data: { object: { id: 'pi_1' } },
        });
        prisma.transaction.findUnique.mockResolvedValueOnce({ ...tx, orderStatus, paymentStatus: 'RELEASED_TO_SELLER' });

        await service.handleWebhook('sig', body);

        expect(prisma.transaction.updateMany).not.toHaveBeenCalled();
        expect(prisma.listing.updateMany).not.toHaveBeenCalled();
        expect(notificationsService.createNotification).not.toHaveBeenCalled();
        expect(prisma.message.create).not.toHaveBeenCalled();
        expect(mockStripe.paymentIntents.retrieve).not.toHaveBeenCalled();
        expect(mockStripe.refunds.create).not.toHaveBeenCalled();
        expect(mockStripe.paymentIntents.cancel).not.toHaveBeenCalled();
      },
    );

    it('finishes reserving the listing when authorization is retried after meetup started', async () => {
      mockStripe.webhooks.constructEvent.mockReturnValueOnce({
        type: 'payment_intent.amount_capturable_updated',
        data: { object: { id: 'pi_1' } },
      });
      prisma.transaction.findUnique.mockResolvedValue({ ...tx, orderStatus: 'MEETING_STARTED', paymentStatus: 'PAID_HELD' });
      prisma.transaction.findFirst.mockResolvedValue({ id: tx.id });
      prisma.conversation.findFirst.mockResolvedValueOnce({ id: 'conv_existing' });
      prisma.user.findUnique.mockResolvedValueOnce({ id: 'buyer_db', name: 'Alex' });
      prisma.listing.findUnique
        .mockResolvedValueOnce({ id: 'listing_1', status: 'RESERVED' })
        .mockResolvedValueOnce({ id: 'listing_1', title: 'Desk lamp' });

      await service.handleWebhook('sig', body);

      expect(prisma.transaction.updateMany).not.toHaveBeenCalled();
      expect(prisma.listing.updateMany).toHaveBeenCalledWith({
        where: listingOwnedWhere(tx.listingId, tx.id, 'PENDING_PAYMENT'),
        data: { status: 'RESERVED' },
      });
      expect(notificationsService.createNotification).toHaveBeenCalled();
      expect(prisma.message.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          senderId: tx.buyerId,
          listingId: tx.listingId,
          content: 'I have reserved this item with a Protected Payment via Orbit Escrow!',
        }),
      });
    });

    it('does not replay reservation side effects when authorization is retried after meetup started and the listing is reserved', async () => {
      mockStripe.webhooks.constructEvent.mockReturnValueOnce({
        type: 'payment_intent.amount_capturable_updated',
        data: { object: { id: 'pi_1' } },
      });
      prisma.transaction.findUnique.mockResolvedValue({ ...tx, orderStatus: 'MEETING_STARTED', paymentStatus: 'PAID_HELD' });
      prisma.listing.updateMany.mockResolvedValueOnce({ count: 0 });
      prisma.listing.findUnique.mockResolvedValueOnce({ id: tx.listingId, status: 'RESERVED' });
      prisma.transaction.findFirst.mockResolvedValueOnce({ id: tx.id });
      prisma.message.findFirst.mockResolvedValueOnce({ id: 'msg_escrow' });

      await service.handleWebhook('sig', body);

      expect(prisma.transaction.updateMany).not.toHaveBeenCalled();
      expect(notificationsService.createNotification).not.toHaveBeenCalled();
      expect(prisma.message.create).not.toHaveBeenCalled();
    });

    it('finishes reservation side effects when authorization is retried after meetup started without the escrow message', async () => {
      mockStripe.webhooks.constructEvent.mockReturnValueOnce({
        type: 'payment_intent.amount_capturable_updated',
        data: { object: { id: 'pi_1' } },
      });
      prisma.transaction.findUnique.mockResolvedValue({ ...tx, orderStatus: 'MEETING_STARTED', paymentStatus: 'PAID_HELD' });
      prisma.listing.updateMany.mockResolvedValueOnce({ count: 0 });
      prisma.listing.findUnique
        .mockResolvedValueOnce({ id: tx.listingId, status: 'RESERVED' })
        .mockResolvedValueOnce({ id: tx.listingId, status: 'RESERVED' })
        .mockResolvedValueOnce({ id: tx.listingId, title: 'Desk lamp' });
      prisma.transaction.findFirst.mockResolvedValue({ id: tx.id });
      prisma.conversation.findFirst.mockResolvedValueOnce({ id: 'conv_existing' });
      prisma.user.findUnique.mockResolvedValueOnce({ id: 'buyer_db', name: 'Alex' });

      await service.handleWebhook('sig', body);

      expect(prisma.transaction.updateMany).not.toHaveBeenCalled();
      expect(notificationsService.createNotification).toHaveBeenCalled();
      expect(prisma.message.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          senderId: tx.buyerId,
          listingId: tx.listingId,
          content: 'I have reserved this item with a Protected Payment via Orbit Escrow!',
        }),
      });
    });

    it('finishes reserving the listing when the authorization claim loses to meetup start', async () => {
      mockStripe.webhooks.constructEvent.mockReturnValueOnce({
        type: 'payment_intent.amount_capturable_updated',
        data: { object: { id: 'pi_1' } },
      });
      prisma.transaction.findUnique
        .mockResolvedValueOnce(tx)
        .mockResolvedValueOnce({ ...tx, orderStatus: 'MEETING_STARTED', paymentStatus: 'PAID_HELD' })
        .mockResolvedValue({ ...tx, orderStatus: 'MEETING_STARTED', paymentStatus: 'PAID_HELD' });
      prisma.transaction.findFirst.mockResolvedValue({ id: tx.id });
      prisma.transaction.updateMany.mockResolvedValueOnce({ count: 0 });
      prisma.conversation.findFirst.mockResolvedValueOnce({ id: 'conv_existing' });
      prisma.user.findUnique.mockResolvedValueOnce({ id: 'buyer_db', name: 'Alex' });
      prisma.listing.findUnique
        .mockResolvedValueOnce({ id: 'listing_1', status: 'RESERVED' })
        .mockResolvedValueOnce({ id: 'listing_1', title: 'Desk lamp' });

      await service.handleWebhook('sig', body);

      expect(prisma.listing.updateMany).toHaveBeenCalledWith({
        where: listingOwnedWhere(tx.listingId, tx.id, 'PENDING_PAYMENT'),
        data: { status: 'RESERVED' },
      });
      expect(notificationsService.createNotification).toHaveBeenCalled();
      expect(prisma.message.create).toHaveBeenCalled();
    });

    it('finishes reserving the listing when authorization is retried after the order claim', async () => {
      mockStripe.webhooks.constructEvent.mockReturnValueOnce({
        type: 'payment_intent.amount_capturable_updated',
        data: { object: { id: 'pi_1' } },
      });
      prisma.transaction.findUnique.mockResolvedValue({ ...tx, orderStatus: 'PAID_PENDING_MEETUP', paymentStatus: 'PAID_HELD' });
      prisma.transaction.findFirst.mockResolvedValue({ id: tx.id });
      prisma.conversation.findFirst.mockResolvedValueOnce({ id: 'conv_existing' });
      prisma.user.findUnique.mockResolvedValueOnce({ id: 'buyer_db', name: 'Alex' });
      prisma.listing.findUnique
        .mockResolvedValueOnce({ id: 'listing_1', status: 'RESERVED' })
        .mockResolvedValueOnce({ id: 'listing_1', title: 'Desk lamp' });

      await service.handleWebhook('sig', body);

      expect(prisma.transaction.updateMany).not.toHaveBeenCalled();
      expect(prisma.listing.updateMany).toHaveBeenCalledWith({
        where: listingOwnedWhere(tx.listingId, tx.id, 'PENDING_PAYMENT'),
        data: { status: 'RESERVED' },
      });
      expect(notificationsService.createNotification).toHaveBeenCalled();
    });

    it('does not replay reservation side effects when authorization is retried after the listing is reserved', async () => {
      mockStripe.webhooks.constructEvent.mockReturnValueOnce({
        type: 'payment_intent.amount_capturable_updated',
        data: { object: { id: 'pi_1' } },
      });
      prisma.transaction.findUnique.mockResolvedValue({ ...tx, orderStatus: 'PAID_PENDING_MEETUP', paymentStatus: 'PAID_HELD' });
      prisma.listing.updateMany.mockResolvedValueOnce({ count: 0 });
      prisma.listing.findUnique.mockResolvedValueOnce({ id: tx.listingId, status: 'RESERVED' });
      prisma.transaction.findFirst.mockResolvedValueOnce({ id: tx.id });
      prisma.message.findFirst.mockResolvedValueOnce({ id: 'msg_escrow' });

      await service.handleWebhook('sig', body);

      expect(notificationsService.createNotification).not.toHaveBeenCalled();
      expect(prisma.message.create).not.toHaveBeenCalled();
    });

    it('finishes reservation side effects when authorization is retried after the listing was reserved without the escrow message', async () => {
      mockStripe.webhooks.constructEvent.mockReturnValueOnce({
        type: 'payment_intent.amount_capturable_updated',
        data: { object: { id: 'pi_1' } },
      });
      prisma.transaction.findUnique.mockResolvedValue({ ...tx, orderStatus: 'PAID_PENDING_MEETUP', paymentStatus: 'PAID_HELD' });
      prisma.listing.updateMany.mockResolvedValueOnce({ count: 0 });
      prisma.listing.findUnique
        .mockResolvedValueOnce({ id: tx.listingId, status: 'RESERVED' })
        .mockResolvedValueOnce({ id: tx.listingId, status: 'RESERVED' })
        .mockResolvedValueOnce({ id: tx.listingId, title: 'Desk lamp' });
      prisma.transaction.findFirst.mockResolvedValue({ id: tx.id });
      prisma.conversation.findFirst.mockResolvedValueOnce({ id: 'conv_existing' });
      prisma.user.findUnique.mockResolvedValueOnce({ id: 'buyer_db', name: 'Alex' });

      await service.handleWebhook('sig', body);

      expect(notificationsService.createNotification).toHaveBeenCalled();
      expect(prisma.message.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          senderId: tx.buyerId,
          listingId: tx.listingId,
          content: 'I have reserved this item with a Protected Payment via Orbit Escrow!',
        }),
      });
    });

    it('does not announce a reservation when cancel closes the checkout after the listing is reserved', async () => {
      mockStripe.webhooks.constructEvent.mockReturnValueOnce({
        type: 'payment_intent.amount_capturable_updated',
        data: { object: { id: 'pi_1' } },
      });
      prisma.transaction.findUnique
        .mockResolvedValueOnce(tx)
        .mockResolvedValue({ ...tx, orderStatus: 'REFUNDED', paymentStatus: 'PAID_HELD' });
      prisma.listing.findUnique.mockResolvedValue({ id: tx.listingId, status: 'ACTIVE' });
      prisma.transaction.findFirst.mockResolvedValue(null);

      await service.handleWebhook('sig', body);

      expect(prisma.listing.updateMany).toHaveBeenCalledWith({
        where: listingOwnedWhere(tx.listingId, tx.id, 'PENDING_PAYMENT'),
        data: { status: 'RESERVED' },
      });
      expect(notificationsService.createNotification).not.toHaveBeenCalled();
      expect(prisma.message.create).not.toHaveBeenCalled();
      expect(mockStripe.paymentIntents.cancel).not.toHaveBeenCalled();
    });

    it('does not notify a reservation when the listing write did not take', async () => {
      mockStripe.webhooks.constructEvent.mockReturnValueOnce({
        type: 'payment_intent.amount_capturable_updated',
        data: { object: { id: 'pi_1' } },
      });
      prisma.transaction.findUnique
        .mockResolvedValueOnce(tx)
        .mockResolvedValueOnce({ ...tx, orderStatus: 'PAID_PENDING_MEETUP', paymentStatus: 'PAID_HELD' })
        .mockResolvedValue({ ...tx, orderStatus: 'REFUNDED', paymentStatus: 'PAID_HELD' });
      prisma.listing.updateMany.mockResolvedValueOnce({ count: 0 });
      prisma.listing.findUnique.mockResolvedValue({ id: tx.listingId, status: 'RESERVED' });
      prisma.transaction.findFirst.mockResolvedValue({ id: 'tx_later', orderStatus: 'PAID_PENDING_MEETUP' });
      mockStripe.paymentIntents.retrieve.mockResolvedValue({ id: 'pi_1', status: 'requires_capture' });

      await service.handleWebhook('sig', body);

      expect(notificationsService.createNotification).not.toHaveBeenCalled();
      expect(prisma.message.create).not.toHaveBeenCalled();
    });

    it.each(['CANCELLED', 'EXPIRED', 'REFUNDED'])('does not reopen a %s checkout when a late authorization arrives', async (orderStatus) => {
      mockStripe.webhooks.constructEvent.mockReturnValueOnce({
        type: 'payment_intent.amount_capturable_updated',
        data: { object: { id: 'pi_1' } },
      });
      prisma.transaction.findUnique.mockResolvedValueOnce({ ...tx, orderStatus });
      mockStripe.paymentIntents.retrieve.mockResolvedValueOnce({ status: 'requires_capture' });

      await service.handleWebhook('sig', body);

      expect(prisma.transaction.updateMany).toHaveBeenCalledWith({
        where: { id: tx.id, paymentStatus: 'PAID_HELD' },
        data: { paymentStatus: 'UNPAID' },
      });
      expect(prisma.transaction.updateMany).not.toHaveBeenCalledWith(
        expect.objectContaining({ data: expect.objectContaining({ orderStatus: 'PAID_PENDING_MEETUP' }) }),
      );
      expect(mockStripe.paymentIntents.cancel).toHaveBeenCalledWith('pi_1', {}, { stripeAccount: 'acct_seller' });
    });

    it('does not reopen a cancelled checkout even when the listing is still held', async () => {
      mockStripe.webhooks.constructEvent.mockReturnValueOnce({
        type: 'payment_intent.amount_capturable_updated',
        data: { object: { id: 'pi_1' } },
      });
      prisma.transaction.findUnique.mockResolvedValueOnce({ ...tx, orderStatus: 'CANCELLED' });
      prisma.listing.findUnique.mockResolvedValueOnce({ id: tx.listingId, status: 'PENDING_PAYMENT' });
      mockStripe.paymentIntents.retrieve.mockResolvedValueOnce({ status: 'requires_capture' });

      await service.handleWebhook('sig', body);

      expect(prisma.transaction.updateMany).toHaveBeenCalledWith({
        where: { id: tx.id, paymentStatus: 'PAID_HELD' },
        data: { paymentStatus: 'UNPAID' },
      });
      expect(prisma.listing.updateMany).not.toHaveBeenCalled();
      expect(notificationsService.createNotification).not.toHaveBeenCalled();
      expect(mockStripe.paymentIntents.cancel).toHaveBeenCalledWith('pi_1', {}, { stripeAccount: 'acct_seller' });
    });

    it('acks a late authorization retry after the captured payment was already refunded', async () => {
      mockStripe.webhooks.constructEvent.mockReturnValueOnce({
        type: 'payment_intent.amount_capturable_updated',
        data: { object: { id: 'pi_1' } },
      });
      prisma.transaction.findUnique.mockResolvedValueOnce({ ...tx, orderStatus: 'CANCELLED', paymentStatus: 'PAID_HELD' });
      mockStripe.paymentIntents.retrieve.mockResolvedValueOnce({
        id: 'pi_1',
        status: 'succeeded',
        latest_charge: { refunded: true, amount: 2500, amount_refunded: 2500 },
      });

      await expect(service.handleWebhook('sig', body)).resolves.toEqual({ received: true });
      expect(mockStripe.refunds.create).not.toHaveBeenCalled();
      expect(mockStripe.paymentIntents.cancel).not.toHaveBeenCalled();
    });

    it('fails the webhook when a late authorization cannot be released', async () => {
      mockStripe.webhooks.constructEvent.mockReturnValueOnce({
        type: 'payment_intent.amount_capturable_updated',
        data: { object: { id: 'pi_1' } },
      });
      prisma.transaction.findUnique.mockResolvedValueOnce({ ...tx, orderStatus: 'CANCELLED' });
      mockStripe.paymentIntents.retrieve.mockRejectedValueOnce(new Error('stripe unavailable'));
      const consoleError = jest.spyOn(console, 'error').mockImplementation(() => undefined);

      await expect(service.handleWebhook('sig', body)).rejects.toBeInstanceOf(BadGatewayException);
      expect(prisma.listing.updateMany).not.toHaveBeenCalled();
      consoleError.mockRestore();
    });

    it.each(['CANCELLED', 'EXPIRED', 'REFUNDED'])('does not reopen a checkout %s after the authorization webhook loaded it', async (orderStatus) => {
      mockStripe.webhooks.constructEvent.mockReturnValueOnce({
        type: 'payment_intent.amount_capturable_updated',
        data: { object: { id: 'pi_1' } },
      });
      prisma.transaction.findUnique
        .mockResolvedValueOnce(tx)
        .mockResolvedValueOnce({ ...tx, orderStatus })
        .mockResolvedValueOnce({ ...tx, orderStatus });
      prisma.transaction.updateMany.mockResolvedValueOnce({ count: 0 });
      prisma.listing.findUnique.mockResolvedValueOnce({ id: tx.listingId, status: 'ACTIVE' });
      mockStripe.paymentIntents.retrieve.mockResolvedValueOnce({ status: 'requires_capture' });

      await service.handleWebhook('sig', body);

      expect(prisma.listing.updateMany).not.toHaveBeenCalled();
      expect(notificationsService.createNotification).not.toHaveBeenCalled();
      expect(mockStripe.paymentIntents.cancel).toHaveBeenCalledWith('pi_1', {}, { stripeAccount: 'acct_seller' });
    });

    it.each(['payment_intent.payment_failed', 'payment_intent.canceled'])(
      'fails the webhook when Stripe state cannot be read for %s',
      async (type) => {
        mockStripe.webhooks.constructEvent.mockReturnValueOnce({
          type,
          data: { object: { id: 'pi_1' } },
        });
        prisma.transaction.findUnique.mockResolvedValue(tx);
        mockStripe.paymentIntents.retrieve.mockRejectedValueOnce(new Error('stripe unavailable'));
        const consoleError = jest.spyOn(console, 'error').mockImplementation(() => undefined);

        await expect(service.handleWebhook('sig', body)).rejects.toThrow(BadGatewayException);
        expect(prisma.transaction.updateMany).not.toHaveBeenCalled();
        expect(prisma.listing.updateMany).not.toHaveBeenCalled();
        consoleError.mockRestore();
      },
    );

    it('fails the webhook when an abandoned PaymentIntent cannot be cancelled', async () => {
      mockStripe.webhooks.constructEvent.mockReturnValueOnce({
        type: 'payment_intent.payment_failed',
        data: { object: { id: 'pi_1' } },
      });
      prisma.transaction.findUnique.mockResolvedValue(tx);
      mockStripe.paymentIntents.retrieve.mockResolvedValue({ status: 'requires_payment_method' });
      mockStripe.paymentIntents.cancel.mockRejectedValueOnce(new Error('stripe unavailable'));
      const consoleError = jest.spyOn(console, 'error').mockImplementation(() => undefined);

      await expect(service.handleWebhook('sig', body)).rejects.toThrow(BadGatewayException);
      expect(prisma.listing.updateMany).not.toHaveBeenCalled();
      consoleError.mockRestore();
    });

    it('fails the webhook when Stripe state cannot be read after an expiry or cancel claim', async () => {
      mockStripe.webhooks.constructEvent.mockReturnValueOnce({
        type: 'payment_intent.canceled',
        data: { object: { id: 'pi_1' } },
      });
      prisma.transaction.findUnique.mockResolvedValue({ ...tx, orderStatus: 'EXPIRED' });
      mockStripe.paymentIntents.retrieve.mockRejectedValueOnce(new Error('stripe unavailable'));
      const consoleError = jest.spyOn(console, 'error').mockImplementation(() => undefined);

      await expect(service.handleWebhook('sig', body)).rejects.toThrow(BadGatewayException);
      expect(prisma.listing.updateMany).not.toHaveBeenCalled();
      consoleError.mockRestore();
    });

    it('leaves the checkout PENDING_PAYMENT when Stripe state cannot be read during expiry', async () => {
      const staleTx = {
        id: 'tx_old',
        listingId: 'listing_1',
        stripePaymentIntentId: 'pi_old',
        orderStatus: 'PENDING_PAYMENT',
        paymentStatus: 'UNPAID',
      };
      prisma.transaction.findMany.mockResolvedValueOnce([staleTx]);
      prisma.transaction.findUnique.mockResolvedValue(staleTx);
      mockStripe.paymentIntents.retrieve.mockRejectedValueOnce(new Error('stripe unavailable'));
      const consoleError = jest.spyOn(console, 'error').mockImplementation(() => undefined);

      await service.expireAbandonedCheckouts();

      expect(prisma.transaction.updateMany).not.toHaveBeenCalledWith({
        where: { id: staleTx.id, orderStatus: 'PENDING_PAYMENT' },
        data: expect.objectContaining({ orderStatus: 'EXPIRED' }),
      });
      expect(prisma.listing.updateMany).not.toHaveBeenCalled();
      expect(mockStripe.paymentIntents.cancel).not.toHaveBeenCalled();
      consoleError.mockRestore();
    });

    it('ignores events for unknown PaymentIntents', async () => {
      mockStripe.webhooks.constructEvent.mockReturnValueOnce({
        type: 'payment_intent.payment_failed',
        data: { object: { id: 'pi_unknown' } },
      });
      prisma.transaction.findUnique.mockResolvedValueOnce(null);

      await expect(service.handleWebhook('sig', body)).resolves.toEqual({ received: true });
      expect(prisma.transaction.update).not.toHaveBeenCalled();
    });

    it('expires unpaid checkouts older than the hold window', async () => {
      const staleTx = {
        id: 'tx_old',
        listingId: 'listing_1',
        sellerId: 'seller_db',
        stripePaymentIntentId: 'pi_old',
        orderStatus: 'PENDING_PAYMENT',
        paymentStatus: 'UNPAID',
      };
      prisma.transaction.findMany.mockResolvedValueOnce([staleTx]);
      prisma.transaction.findUnique.mockResolvedValue(staleTx);
      mockStripe.paymentIntents.retrieve.mockResolvedValue({ status: 'requires_payment_method' });

      await expect(service.expireAbandonedCheckouts()).resolves.toEqual({ expired: 1 });
      expect(prisma.transaction.findMany).toHaveBeenCalledWith({
        where: expect.objectContaining({
          orderStatus: 'PENDING_PAYMENT',
          paymentStatus: 'UNPAID',
        }),
      });
      expect(mockStripe.paymentIntents.retrieve.mock.invocationCallOrder[0])
        .toBeLessThan(prisma.transaction.updateMany.mock.invocationCallOrder[0]);
      expect(prisma.transaction.updateMany.mock.invocationCallOrder[0])
        .toBeLessThan(mockStripe.paymentIntents.cancel.mock.invocationCallOrder[0]);
      expect(mockStripe.paymentIntents.cancel).toHaveBeenCalledWith('pi_old', {}, { stripeAccount: 'acct_seller' });
    });

    it('completes the reservation when Stripe already authorized before expiry claimed the checkout', async () => {
      const staleTx = {
        id: 'tx_old',
        listingId: 'listing_1',
        buyerId: 'buyer_db',
        sellerId: 'seller_db',
        stripePaymentIntentId: 'pi_old',
        orderStatus: 'PENDING_PAYMENT',
        paymentStatus: 'UNPAID',
      };
      prisma.transaction.findMany.mockResolvedValueOnce([staleTx]);
      prisma.transaction.findUnique.mockResolvedValue(staleTx);
      mockStripe.paymentIntents.retrieve.mockResolvedValue({ status: 'requires_capture' });
      prisma.conversation.findFirst.mockResolvedValueOnce({ id: 'conv_existing' });
      prisma.user.findUnique.mockResolvedValueOnce({ id: 'buyer_db', name: 'Alex' });
      prisma.listing.findUnique.mockResolvedValueOnce({ id: 'listing_1', title: 'Desk lamp' });

      await service.expireAbandonedCheckouts();

      expect(prisma.transaction.updateMany).toHaveBeenCalledWith({
        where: { id: staleTx.id, orderStatus: 'PENDING_PAYMENT' },
        data: { paymentStatus: 'PAID_HELD', orderStatus: 'PAID_PENDING_MEETUP' },
      });
      expect(prisma.listing.updateMany).toHaveBeenCalledWith({
        where: listingOwnedWhere(staleTx.listingId, staleTx.id, 'PENDING_PAYMENT'),
        data: { status: 'RESERVED' },
      });
      expect(mockStripe.paymentIntents.cancel).not.toHaveBeenCalled();
      expect(mockStripe.refunds.create).not.toHaveBeenCalled();
    });

    it('does not relist a later checkout when an expired checkout is retried', async () => {
      prisma.transaction.findMany
        .mockResolvedValueOnce([])
        .mockResolvedValueOnce([{
          id: 'tx_old',
          listingId: 'listing_1',
          stripePaymentIntentId: 'pi_old',
          orderStatus: 'EXPIRED',
          paymentStatus: 'UNPAID',
        }]);
      prisma.transaction.findUnique.mockResolvedValue({
        id: 'tx_old',
        listingId: 'listing_1',
        stripePaymentIntentId: 'pi_old',
        orderStatus: 'EXPIRED',
        paymentStatus: 'UNPAID',
      });
      mockStripe.paymentIntents.retrieve.mockResolvedValue({ status: 'canceled' });
      prisma.listing.updateMany.mockImplementation(async ({ where }: any) => (
        where.AND?.some((part: any) => part.transactions?.none) ? { count: 0 } : { count: 1 }
      ));

      await service.expireAbandonedCheckouts();

      expect(prisma.listing.updateMany).toHaveBeenCalledWith({
        where: {
          id: 'listing_1',
          ...listingReleaseWhere(),
        },
        data: { status: 'ACTIVE' },
      });
    });

    it('keeps a paid reservation when expiry re-reads a checkout the webhook already completed', async () => {
      const staleTx = {
        id: 'tx_old',
        listingId: 'listing_1',
        buyerId: 'buyer_db',
        sellerId: 'seller_db',
        stripePaymentIntentId: 'pi_old',
        orderStatus: 'PENDING_PAYMENT',
        paymentStatus: 'UNPAID',
      };
      prisma.transaction.findMany.mockResolvedValueOnce([staleTx]);
      prisma.transaction.findUnique
        .mockResolvedValueOnce(staleTx)
        .mockResolvedValueOnce({ ...staleTx, orderStatus: 'EXPIRED' })
        .mockResolvedValueOnce({ ...staleTx, orderStatus: 'PAID_PENDING_MEETUP', paymentStatus: 'PAID_HELD' });
      prisma.listing.updateMany.mockResolvedValueOnce({ count: 0 });
      prisma.listing.findUnique.mockResolvedValue({ id: staleTx.listingId, status: 'RESERVED' });
      prisma.transaction.findFirst.mockResolvedValue({ id: staleTx.id });
      prisma.message.findFirst.mockResolvedValue({ id: 'msg_escrow' });
      mockStripe.paymentIntents.retrieve
        .mockResolvedValueOnce({ status: 'requires_payment_method' })
        .mockResolvedValueOnce({ status: 'requires_capture' });

      await service.expireAbandonedCheckouts();

      expect(mockStripe.paymentIntents.cancel).not.toHaveBeenCalled();
      expect(mockStripe.refunds.create).not.toHaveBeenCalled();
      expect(prisma.listing.updateMany).not.toHaveBeenCalledWith({
        where: expect.objectContaining({ id: staleTx.listingId }),
        data: { status: 'ACTIVE' },
      });
      expect(notificationsService.createNotification).not.toHaveBeenCalled();
      expect(prisma.message.create).not.toHaveBeenCalled();
    });

    it('finishes reservation side effects when expiry completes a reserved listing whose escrow message never landed', async () => {
      const staleTx = {
        id: 'tx_old',
        listingId: 'listing_1',
        buyerId: 'buyer_db',
        sellerId: 'seller_db',
        stripePaymentIntentId: 'pi_old',
        orderStatus: 'PENDING_PAYMENT',
        paymentStatus: 'UNPAID',
      };
      prisma.transaction.findMany.mockResolvedValueOnce([staleTx]);
      prisma.transaction.findUnique
        .mockResolvedValueOnce(staleTx)
        .mockResolvedValue({ ...staleTx, orderStatus: 'PAID_PENDING_MEETUP', paymentStatus: 'PAID_HELD' });
      mockStripe.paymentIntents.retrieve.mockResolvedValue({ status: 'requires_capture' });
      prisma.listing.updateMany.mockResolvedValueOnce({ count: 0 });
      prisma.listing.findUnique
        .mockResolvedValueOnce({ id: staleTx.listingId, status: 'RESERVED' })
        .mockResolvedValueOnce({ id: staleTx.listingId, status: 'RESERVED' })
        .mockResolvedValueOnce({ id: staleTx.listingId, title: 'Desk lamp' });
      prisma.transaction.findFirst.mockResolvedValue({ id: staleTx.id });
      prisma.conversation.findFirst.mockResolvedValueOnce({ id: 'conv_existing' });
      prisma.user.findUnique.mockImplementation(async ({ where }: any) => {
        if (where?.id === 'seller_db') return { id: 'seller_db', stripeAccountId: 'acct_seller' };
        if (where?.id === 'buyer_db') return { id: 'buyer_db', name: 'Alex' };
        return undefined;
      });

      await service.expireAbandonedCheckouts();

      expect(notificationsService.createNotification).toHaveBeenCalled();
      expect(prisma.message.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          senderId: staleTx.buyerId,
          listingId: staleTx.listingId,
          content: 'I have reserved this item with a Protected Payment via Orbit Escrow!',
        }),
      });
      expect(mockStripe.paymentIntents.cancel).not.toHaveBeenCalled();
    });

    it('keeps a just-completed reservation when a stale expired snapshot sees the listing reserved', async () => {
      mockStripe.webhooks.constructEvent.mockReturnValueOnce({
        type: 'payment_intent.amount_capturable_updated',
        data: { object: { id: 'pi_1' } },
      });
      prisma.transaction.findUnique
        .mockResolvedValueOnce({ ...tx, orderStatus: 'EXPIRED' })
        .mockResolvedValueOnce({ ...tx, orderStatus: 'PAID_PENDING_MEETUP', paymentStatus: 'PAID_HELD' });
      prisma.listing.updateMany.mockResolvedValueOnce({ count: 0 });
      prisma.listing.findUnique.mockResolvedValue({ id: tx.listingId, status: 'RESERVED' });
      prisma.transaction.findFirst.mockResolvedValue({ id: tx.id });
      prisma.message.findFirst.mockResolvedValue({ id: 'msg_escrow' });

      await service.handleWebhook('sig', body);

      expect(mockStripe.paymentIntents.cancel).not.toHaveBeenCalled();
      expect(mockStripe.refunds.create).not.toHaveBeenCalled();
      expect(prisma.listing.updateMany).not.toHaveBeenCalledWith({
        where: expect.objectContaining({ id: tx.listingId }),
        data: { status: 'ACTIVE' },
      });
      expect(notificationsService.createNotification).not.toHaveBeenCalled();
      expect(prisma.message.create).not.toHaveBeenCalled();
    });

    it('finishes reservation side effects when a held expired checkout is completed after the listing was reserved without the escrow message', async () => {
      mockStripe.webhooks.constructEvent.mockReturnValueOnce({
        type: 'payment_intent.amount_capturable_updated',
        data: { object: { id: 'pi_1' } },
      });
      prisma.transaction.findUnique
        .mockResolvedValueOnce({ ...tx, orderStatus: 'EXPIRED' })
        .mockResolvedValue({ ...tx, orderStatus: 'PAID_PENDING_MEETUP', paymentStatus: 'PAID_HELD' });
      prisma.listing.findUnique
        .mockResolvedValueOnce({ id: tx.listingId, status: 'RESERVED' })
        .mockResolvedValueOnce({ id: tx.listingId, status: 'RESERVED' })
        .mockResolvedValueOnce({ id: tx.listingId, status: 'RESERVED' })
        .mockResolvedValueOnce({ id: tx.listingId, title: 'Desk lamp' });
      prisma.transaction.findFirst.mockResolvedValue({ id: tx.id });
      prisma.listing.updateMany.mockResolvedValueOnce({ count: 0 });
      prisma.conversation.findFirst.mockResolvedValueOnce({ id: 'conv_existing' });
      prisma.user.findUnique.mockResolvedValueOnce({ id: 'buyer_db', name: 'Alex' });
      mockStripe.paymentIntents.retrieve.mockResolvedValue({ status: 'requires_capture' });

      await service.handleWebhook('sig', body);

      expect(notificationsService.createNotification).toHaveBeenCalled();
      expect(prisma.message.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          senderId: tx.buyerId,
          listingId: tx.listingId,
          content: 'I have reserved this item with a Protected Payment via Orbit Escrow!',
        }),
      });
      expect(mockStripe.paymentIntents.cancel).not.toHaveBeenCalled();
    });

    it('completes the reservation if authorization lands after the post-claim unpaid read and before cancel', async () => {
      const staleTx = {
        id: 'tx_old',
        listingId: 'listing_1',
        buyerId: 'buyer_db',
        sellerId: 'seller_db',
        stripePaymentIntentId: 'pi_old',
        orderStatus: 'PENDING_PAYMENT',
        paymentStatus: 'UNPAID',
      };
      prisma.transaction.findMany.mockResolvedValueOnce([staleTx]);
      prisma.transaction.findUnique
        .mockResolvedValueOnce(staleTx)
        .mockResolvedValueOnce({ ...staleTx, orderStatus: 'EXPIRED' })
        .mockResolvedValue({ ...staleTx, orderStatus: 'EXPIRED' });
      let retrieveCount = 0;
      mockStripe.paymentIntents.retrieve.mockImplementation(async () => {
        retrieveCount += 1;
        return retrieveCount <= 3
          ? { status: 'requires_payment_method' }
          : { status: 'requires_capture' };
      });
      prisma.listing.findUnique.mockResolvedValue({ id: staleTx.listingId, status: 'PENDING_PAYMENT', title: 'Desk lamp' });
      prisma.conversation.findFirst.mockResolvedValueOnce({ id: 'conv_existing' });
      prisma.user.findUnique.mockResolvedValueOnce({ id: 'buyer_db', name: 'Alex' });

      await service.expireAbandonedCheckouts();

      expect(prisma.transaction.updateMany).toHaveBeenCalledWith({
        where: { id: staleTx.id, orderStatus: 'EXPIRED' },
        data: { paymentStatus: 'PAID_HELD', orderStatus: 'PAID_PENDING_MEETUP' },
      });
      expect(prisma.listing.updateMany).toHaveBeenCalledWith({
        where: listingOwnedWhere(staleTx.listingId, staleTx.id, 'PENDING_PAYMENT'),
        data: { status: 'RESERVED' },
      });
      expect(mockStripe.paymentIntents.cancel).not.toHaveBeenCalled();
      expect(mockStripe.refunds.create).not.toHaveBeenCalled();
    });

    it('completes the reservation if authorization lands after the unpaid read and before the expiry claim', async () => {
      const staleTx = {
        id: 'tx_old',
        listingId: 'listing_1',
        buyerId: 'buyer_db',
        sellerId: 'seller_db',
        stripePaymentIntentId: 'pi_old',
        orderStatus: 'PENDING_PAYMENT',
        paymentStatus: 'UNPAID',
      };
      prisma.transaction.findMany.mockResolvedValueOnce([staleTx]);
      prisma.transaction.findUnique.mockResolvedValue(staleTx);
      mockStripe.paymentIntents.retrieve
        .mockResolvedValueOnce({ status: 'requires_payment_method' })
        .mockResolvedValueOnce({ status: 'requires_capture' });
      prisma.transaction.findUnique
        .mockResolvedValueOnce(staleTx)
        .mockResolvedValueOnce({ ...staleTx, orderStatus: 'EXPIRED' })
        .mockResolvedValueOnce({ ...staleTx, orderStatus: 'EXPIRED' });
      prisma.listing.findUnique
        .mockResolvedValueOnce({ id: staleTx.listingId, status: 'PENDING_PAYMENT' })
        .mockResolvedValueOnce({ id: staleTx.listingId, status: 'PENDING_PAYMENT' })
        .mockResolvedValueOnce({ id: 'listing_1', title: 'Desk lamp' });
      prisma.conversation.findFirst.mockResolvedValueOnce({ id: 'conv_existing' });
      prisma.user.findUnique.mockImplementation(async ({ where }: any) => {
        if (where?.id === 'seller_db') return { id: 'seller_db', stripeAccountId: 'acct_seller' };
        if (where?.id === 'buyer_db') return { id: 'buyer_db', name: 'Alex' };
        return undefined;
      });

      await service.expireAbandonedCheckouts();

      expect(prisma.transaction.updateMany).toHaveBeenCalledWith({
        where: { id: staleTx.id, orderStatus: 'PENDING_PAYMENT' },
        data: expect.objectContaining({ orderStatus: 'EXPIRED' }),
      });
      expect(prisma.transaction.updateMany).toHaveBeenCalledWith({
        where: { id: staleTx.id, orderStatus: 'EXPIRED' },
        data: { paymentStatus: 'PAID_HELD', orderStatus: 'PAID_PENDING_MEETUP' },
      });
      expect(prisma.listing.updateMany).toHaveBeenCalledWith({
        where: listingOwnedWhere(staleTx.listingId, staleTx.id, 'PENDING_PAYMENT'),
        data: { status: 'RESERVED' },
      });
      expect(mockStripe.paymentIntents.cancel).not.toHaveBeenCalled();
      expect(mockStripe.refunds.create).not.toHaveBeenCalled();
    });

    it('does not reopen an expired unpaid checkout onto a RESERVED listing', async () => {
      mockStripe.webhooks.constructEvent.mockReturnValueOnce({
        type: 'payment_intent.amount_capturable_updated',
        data: { object: { id: 'pi_1' } },
      });
      prisma.transaction.findUnique.mockResolvedValueOnce({ ...tx, orderStatus: 'EXPIRED' });
      prisma.listing.findUnique.mockResolvedValueOnce({ id: tx.listingId, status: 'RESERVED' });
      mockStripe.paymentIntents.retrieve.mockResolvedValueOnce({ status: 'requires_capture' });

      await service.handleWebhook('sig', body);

      expect(prisma.transaction.updateMany).toHaveBeenCalledWith({
        where: { id: tx.id, paymentStatus: 'PAID_HELD' },
        data: { paymentStatus: 'UNPAID' },
      });
      expect(mockStripe.paymentIntents.cancel).toHaveBeenCalledWith('pi_1', {}, { stripeAccount: 'acct_seller' });
    });

    it('does not reopen an expired checkout after another sale is COMPLETED', async () => {
      mockStripe.webhooks.constructEvent.mockReturnValueOnce({
        type: 'payment_intent.amount_capturable_updated',
        data: { object: { id: 'pi_1' } },
      });
      prisma.transaction.findUnique.mockResolvedValueOnce({ ...tx, orderStatus: 'EXPIRED' });
      prisma.listing.findUnique.mockResolvedValueOnce({ id: tx.listingId, status: 'PENDING_PAYMENT' });
      prisma.transaction.findFirst.mockResolvedValueOnce({ id: 'tx_later', orderStatus: 'COMPLETED' });
      mockStripe.paymentIntents.retrieve.mockResolvedValueOnce({ status: 'requires_capture' });

      await service.handleWebhook('sig', body);

      expect(prisma.transaction.updateMany).toHaveBeenCalledWith({
        where: { id: tx.id, paymentStatus: 'PAID_HELD' },
        data: { paymentStatus: 'UNPAID' },
      });
      expect(mockStripe.paymentIntents.cancel).toHaveBeenCalledWith('pi_1', {}, { stripeAccount: 'acct_seller' });
    });

    it('does not relist while a later checkout already owns a PENDING_PAYMENT row', async () => {
      prisma.transaction.findMany
        .mockResolvedValueOnce([])
        .mockResolvedValueOnce([{
          id: 'tx_old',
          listingId: 'listing_1',
          stripePaymentIntentId: 'pi_old',
          orderStatus: 'EXPIRED',
          paymentStatus: 'UNPAID',
        }]);
      prisma.transaction.findUnique.mockResolvedValue({
        id: 'tx_old',
        listingId: 'listing_1',
        stripePaymentIntentId: 'pi_old',
        orderStatus: 'EXPIRED',
        paymentStatus: 'UNPAID',
      });
      mockStripe.paymentIntents.retrieve.mockResolvedValue({ status: 'canceled' });
      prisma.listing.updateMany.mockImplementation(async ({ where }: any) => (
        where.AND?.some((part: any) => part.transactions?.none) ? { count: 0 } : { count: 1 }
      ));

      await service.expireAbandonedCheckouts();

      expect(prisma.listing.updateMany).toHaveBeenCalledWith({
        where: {
          id: 'listing_1',
          ...listingReleaseWhere(),
        },
        data: { status: 'ACTIVE' },
      });
    });

    it('releases an authorized hold only after the checkout expired and the listing is no longer held', async () => {
      prisma.transaction.findMany
        .mockResolvedValueOnce([])
        .mockResolvedValueOnce([{
          id: 'tx_old',
          listingId: 'listing_1',
          sellerId: 'seller_db',
          stripePaymentIntentId: 'pi_old',
          orderStatus: 'EXPIRED',
          paymentStatus: 'UNPAID',
        }]);
      prisma.transaction.findUnique.mockResolvedValue({
        id: 'tx_old',
        listingId: 'listing_1',
        sellerId: 'seller_db',
        stripePaymentIntentId: 'pi_old',
        orderStatus: 'EXPIRED',
        paymentStatus: 'UNPAID',
      });
      mockStripe.paymentIntents.retrieve.mockResolvedValue({ status: 'requires_capture' });
      prisma.listing.findUnique.mockResolvedValue({ id: 'listing_1', status: 'ACTIVE' });

      await service.expireAbandonedCheckouts();

      expect(mockStripe.paymentIntents.cancel).toHaveBeenCalledWith('pi_old', {}, { stripeAccount: 'acct_seller' });
    });

    it('relists a checkout whose expiry claim succeeded before the listing write', async () => {
      prisma.transaction.findMany
        .mockResolvedValueOnce([])
        .mockResolvedValueOnce([{
          id: 'tx_old',
          listingId: 'listing_1',
          stripePaymentIntentId: 'pi_old',
          orderStatus: 'EXPIRED',
          paymentStatus: 'UNPAID',
        }]);
      prisma.transaction.findUnique.mockResolvedValue({
        id: 'tx_old',
        listingId: 'listing_1',
        stripePaymentIntentId: 'pi_old',
        orderStatus: 'EXPIRED',
        paymentStatus: 'UNPAID',
      });
      mockStripe.paymentIntents.retrieve.mockResolvedValueOnce({ status: 'canceled' });

      await service.expireAbandonedCheckouts();

      expect(prisma.listing.updateMany).toHaveBeenCalledWith({
        where: {
          id: 'listing_1',
          ...listingReleaseWhere(),
        },
        data: { status: 'ACTIVE' },
      });
    });

    it('releases a refunded cancel when a retried authorization webhook arrives', async () => {
      mockStripe.webhooks.constructEvent.mockReturnValueOnce({
        type: 'payment_intent.amount_capturable_updated',
        data: { object: { id: 'pi_1' } },
      });
      prisma.transaction.findUnique.mockResolvedValueOnce({ ...tx, orderStatus: 'REFUNDED', paymentStatus: 'PAID_HELD' });
      mockStripe.paymentIntents.retrieve.mockResolvedValueOnce({ status: 'requires_capture' });

      await service.handleWebhook('sig', body);

      expect(prisma.transaction.updateMany).toHaveBeenCalledWith({
        where: { id: tx.id, paymentStatus: 'PAID_HELD' },
        data: { paymentStatus: 'UNPAID' },
      });
      expect(mockStripe.paymentIntents.cancel).toHaveBeenCalledWith('pi_1', {}, { stripeAccount: 'acct_seller' });
    });

    it('releases a refunded cancel when Stripe later reports the PaymentIntent canceled', async () => {
      mockStripe.webhooks.constructEvent.mockReturnValueOnce({
        type: 'payment_intent.canceled',
        data: { object: { id: 'pi_1' } },
      });
      prisma.transaction.findUnique.mockResolvedValue({
        ...tx,
        orderStatus: 'REFUNDED',
        paymentStatus: 'PAID_HELD',
      });
      mockStripe.paymentIntents.retrieve.mockResolvedValue({ status: 'canceled' });

      await service.handleWebhook('sig', body);

      expect(prisma.listing.updateMany).toHaveBeenCalledWith({
        where: {
          id: tx.listingId,
          ...listingReleaseWhere(),
        },
        data: { status: 'ACTIVE' },
      });
    });

    it('finishes a refunded cancel whose listing is still reserved', async () => {
      prisma.transaction.findMany
        .mockResolvedValueOnce([])
        .mockResolvedValueOnce([{
          id: 'tx_refunded',
          listingId: 'listing_1',
          sellerId: 'seller_db',
          stripePaymentIntentId: 'pi_1',
          orderStatus: 'REFUNDED',
          paymentStatus: 'PAID_HELD',
        }]);
      prisma.transaction.findUnique.mockResolvedValue({
        id: 'tx_refunded',
        listingId: 'listing_1',
        sellerId: 'seller_db',
        stripePaymentIntentId: 'pi_1',
        orderStatus: 'REFUNDED',
        paymentStatus: 'PAID_HELD',
      });
      mockStripe.paymentIntents.retrieve.mockResolvedValue({ status: 'requires_capture' });

      await service.expireAbandonedCheckouts();

      expect(mockStripe.paymentIntents.cancel).toHaveBeenCalledWith('pi_1', {}, { stripeAccount: 'acct_seller' });
      expect(prisma.listing.updateMany).toHaveBeenCalledWith({
        where: {
          id: 'listing_1',
          ...listingReleaseWhere(),
        },
        data: { status: 'ACTIVE' },
      });
    });

    it('does not relist an expired checkout whose authorized hold is still live', async () => {
      const expiredHold = {
        id: 'tx_old',
        listingId: 'listing_1',
        stripePaymentIntentId: 'pi_old',
        orderStatus: 'EXPIRED',
        paymentStatus: 'UNPAID',
      };
      prisma.transaction.findMany.mockImplementation(async ({ where }: any) => {
        if (where?.orderStatus === 'PENDING_PAYMENT') return [];
        if (where?.orderStatus === 'EXPIRED' || where?.paymentMethod === 'STRIPE') {
          return [expiredHold];
        }
        return [];
      });
      prisma.transaction.findUnique.mockResolvedValue(expiredHold);
      mockStripe.paymentIntents.retrieve.mockRejectedValue(new Error('stripe unavailable'));
      prisma.listing.findUnique.mockResolvedValue({ id: 'listing_1', status: 'PENDING_PAYMENT' });
      prisma.listing.findMany.mockResolvedValueOnce([{ id: 'listing_1' }]);
      const consoleError = jest.spyOn(console, 'error').mockImplementation(() => undefined);

      await service.expireAbandonedCheckouts();

      expect(prisma.listing.updateMany).not.toHaveBeenCalledWith({
        where: expect.objectContaining({ id: 'listing_1' }),
        data: { status: 'ACTIVE' },
      });
      consoleError.mockRestore();
    });

    it('relists a PENDING_PAYMENT listing left by a closed checkout', async () => {
      prisma.listing.findMany.mockResolvedValueOnce([{ id: 'listing_1' }]);

      await service.expireAbandonedCheckouts();

      expect(prisma.listing.findMany).toHaveBeenCalledWith({
        where: listingReleaseWhere(),
        select: { id: true },
      });
      expect(prisma.listing.updateMany).toHaveBeenCalledWith({
        where: listingReleaseWhere('listing_1'),
        data: { status: 'ACTIVE' },
      });
    });

    it('relists a later checkout hold even when an earlier closed checkout still has an unreleased PaymentIntent', async () => {
      const listingId = 'listing_1';
      const laterCheckout = {
        id: 'tx_later',
        listingId,
        orderStatus: 'PENDING_MEETUP',
        paymentMethod: 'DIRECT',
        stripePaymentIntentId: null,
        listingHoldReleasedAt: null as Date | null,
        paymentStatus: 'UNPAID_EXTERNAL',
      };
      const earlierCheckout = {
        id: 'tx_earlier',
        listingId,
        sellerId: 'seller_db',
        orderStatus: 'REFUNDED',
        paymentMethod: 'STRIPE',
        stripePaymentIntentId: 'pi_earlier',
        listingHoldReleasedAt: new Date() as Date | null,
        paymentStatus: 'PAID_HELD',
        stripeReleasedAt: null as Date | null,
      };
      let listingStatus = 'RESERVED';

      const listingUpdatedAt = new Date('2026-01-01T00:00:00.000Z');
      prisma.listing.findUnique.mockImplementation(async () => ({ id: listingId, status: listingStatus, updatedAt: listingUpdatedAt }));
      prisma.listing.updateMany.mockImplementation(async ({ where, data }: any) => {
        if (
          data?.status === 'ACTIVE'
          && where?.id === listingId
          && Array.isArray(where?.status?.in)
          && where.AND?.some((part: any) => part.transactions?.some?.id === laterCheckout.id)
        ) {
          listingStatus = 'ACTIVE';
          return { count: 1 };
        }
        return { count: 0 };
      });
      prisma.transaction.findMany.mockImplementation(async ({ where }: any) => {
        if (where?.id?.not === laterCheckout.id && where?.stripePaymentIntentId?.not === null) {
          return earlierCheckout.stripeReleasedAt ? [] : [{ ...earlierCheckout }];
        }
        if (where?.orderStatus === 'EXPIRED') return [];
        return [];
      });
      prisma.transaction.findUnique.mockImplementation(async ({ where }: any) => {
        if (where?.id === laterCheckout.id) return { ...laterCheckout };
        if (where?.id === earlierCheckout.id) return { ...earlierCheckout };
        return null;
      });
      prisma.transaction.updateMany.mockImplementation(async ({ where, data }: any) => {
        if (data?.listingHoldReleasedAt) {
          laterCheckout.listingHoldReleasedAt = data.listingHoldReleasedAt;
          earlierCheckout.listingHoldReleasedAt = data.listingHoldReleasedAt;
          return { count: 2 };
        }
        if (where?.id === laterCheckout.id && data?.orderStatus) {
          laterCheckout.orderStatus = data.orderStatus;
          return { count: 1 };
        }
        if (where?.id === earlierCheckout.id && data?.paymentStatus === 'UNPAID') {
          earlierCheckout.paymentStatus = 'UNPAID';
          return { count: 1 };
        }
        if (data?.stripeReleasedAt) {
          earlierCheckout.stripeReleasedAt = data.stripeReleasedAt;
          return { count: 1 };
        }
        return { count: 1 };
      });
      mockStripe.paymentIntents.retrieve.mockResolvedValue({
        id: 'pi_earlier',
        status: 'requires_capture',
      });
      mockStripe.paymentIntents.cancel.mockResolvedValue({ id: 'pi_earlier', status: 'canceled' });

      const claimed = await service.closeOwnedCheckoutHold(
        laterCheckout.id,
        listingId,
        ['PENDING_MEETUP'],
        { orderStatus: 'CANCELLED' },
      );

      expect(claimed).toBe(true);
      expect(laterCheckout.orderStatus).toBe('CANCELLED');
      expect(listingStatus).toBe('ACTIVE');
      expect(mockStripe.paymentIntents.cancel).toHaveBeenCalledWith('pi_earlier', {}, { stripeAccount: 'acct_seller' });
    });

    it('retries a closed Stripe checkout whose listing is already ACTIVE', async () => {
      const closedTx = {
        id: 'tx_closed',
        listingId: 'listing_1',
        sellerId: 'seller_db',
        stripePaymentIntentId: 'pi_closed',
        orderStatus: 'REFUNDED',
        paymentStatus: 'PAID_HELD',
        paymentMethod: 'STRIPE',
      };
      prisma.transaction.findMany
        .mockResolvedValueOnce([])
        .mockResolvedValueOnce([closedTx]);
      prisma.transaction.findUnique.mockResolvedValue(closedTx);
      prisma.listing.findUnique.mockResolvedValue({ id: 'listing_1', status: 'ACTIVE' });
      mockStripe.paymentIntents.retrieve.mockResolvedValue({ status: 'requires_capture' });
      mockStripe.paymentIntents.cancel.mockResolvedValue({ status: 'canceled' });

      await service.expireAbandonedCheckouts();

      expect(mockStripe.paymentIntents.cancel).toHaveBeenCalledWith('pi_closed', {}, { stripeAccount: 'acct_seller' });
    });

    it('retries a live unreleased closed PaymentIntent on the next sweep', async () => {
      const closedTx = {
        id: 'tx_closed',
        listingId: 'listing_1',
        sellerId: 'seller_db',
        stripePaymentIntentId: 'pi_closed',
        orderStatus: 'REFUNDED',
        paymentStatus: 'PAID_HELD',
        paymentMethod: 'STRIPE',
        stripeReleasedAt: null as Date | null,
      };
      prisma.transaction.findMany.mockImplementation(async ({ where }: any) => {
        if (where?.orderStatus === 'PENDING_PAYMENT') return [];
        if (where?.stripeReleasedAt === null && where?.stripePaymentIntentId?.not === null) {
          return closedTx.stripeReleasedAt ? [] : [{ ...closedTx }];
        }
        return [];
      });
      prisma.transaction.findUnique.mockImplementation(async () => ({ ...closedTx }));
      prisma.transaction.updateMany.mockImplementation(async ({ data }: any) => {
        if (data?.stripeReleasedAt) {
          closedTx.stripeReleasedAt = data.stripeReleasedAt;
          return { count: 1 };
        }
        if (data?.paymentStatus === 'UNPAID') {
          closedTx.paymentStatus = 'UNPAID';
          return { count: 1 };
        }
        return { count: 1 };
      });
      prisma.listing.findUnique.mockResolvedValue({ id: 'listing_1', status: 'ACTIVE' });
      mockStripe.paymentIntents.retrieve.mockResolvedValue({ status: 'requires_capture' });
      mockStripe.paymentIntents.cancel.mockRejectedValueOnce(new Error('stripe timeout'));
      const consoleError = jest.spyOn(console, 'error').mockImplementation(() => undefined);

      await expect(service.expireAbandonedCheckouts()).rejects.toThrow(BadGatewayException);
      expect(mockStripe.paymentIntents.retrieve).toHaveBeenCalledWith('pi_closed', { expand: ['latest_charge'] }, { stripeAccount: 'acct_seller' });
      expect(closedTx.stripeReleasedAt).toBeNull();

      mockStripe.paymentIntents.retrieve.mockClear();
      mockStripe.paymentIntents.cancel.mockResolvedValue({ status: 'canceled' });
      await service.expireAbandonedCheckouts();

      expect(mockStripe.paymentIntents.cancel).toHaveBeenCalledWith('pi_closed', {}, { stripeAccount: 'acct_seller' });
      expect(closedTx.stripeReleasedAt).toEqual(expect.any(Date));
      consoleError.mockRestore();
    });

    it('does not retrieve a checkout already marked Stripe-released on the next sweep', async () => {
      const closedTx = {
        id: 'tx_closed',
        listingId: 'listing_1',
        stripePaymentIntentId: 'pi_closed',
        orderStatus: 'REFUNDED',
        paymentStatus: 'UNPAID',
        paymentMethod: 'STRIPE',
        stripeReleasedAt: null as Date | null,
      };
      prisma.transaction.findMany.mockImplementation(async ({ where }: any) => {
        if (where?.orderStatus === 'PENDING_PAYMENT') return [];
        if (where?.stripeReleasedAt === null && where?.stripePaymentIntentId?.not === null) {
          return closedTx.stripeReleasedAt ? [] : [{ ...closedTx }];
        }
        return [];
      });
      prisma.transaction.findUnique.mockImplementation(async () => ({ ...closedTx }));
      prisma.transaction.updateMany.mockImplementation(async ({ data }: any) => {
        if (data?.stripeReleasedAt) {
          closedTx.stripeReleasedAt = data.stripeReleasedAt;
          return { count: 1 };
        }
        return { count: 1 };
      });
      prisma.listing.findUnique.mockResolvedValue({ id: 'listing_1', status: 'ACTIVE' });
      mockStripe.paymentIntents.retrieve.mockResolvedValue({ status: 'canceled' });

      await service.expireAbandonedCheckouts();
      expect(closedTx.stripeReleasedAt).toEqual(expect.any(Date));
      expect(mockStripe.paymentIntents.retrieve).toHaveBeenCalled();

      mockStripe.paymentIntents.retrieve.mockClear();
      mockStripe.paymentIntents.cancel.mockClear();
      await service.expireAbandonedCheckouts();

      expect(mockStripe.paymentIntents.retrieve).not.toHaveBeenCalled();
      expect(mockStripe.paymentIntents.cancel).not.toHaveBeenCalled();
    });

    it('relists a RESERVED hold on the close that still owns it', async () => {
      const state = {
        listingId: 'listing_direct',
        listingStatus: 'RESERVED',
        listingUpdatedAt: new Date('2026-01-01T00:00:00.000Z'),
        checkout: {
          id: 'tx_live',
          listingId: 'listing_direct',
          orderStatus: 'PENDING_MEETUP',
          paymentMethod: 'DIRECT',
          stripePaymentIntentId: null,
          listingHoldReleasedAt: null as Date | null,
        },
      };
      installHoldReleaseState(prisma, state);

      const claimed = await service.closeOwnedCheckoutHold(
        'tx_live',
        'listing_direct',
        ['PENDING_MEETUP'],
        { orderStatus: 'CANCELLED' },
      );

      expect(claimed).toBe(true);
      expect(state.checkout.orderStatus).toBe('CANCELLED');
      expect(state.listingStatus).toBe('ACTIVE');
      expect(state.checkout.listingHoldReleasedAt).toEqual(expect.any(Date));
      expect(prisma.listing.updateMany).toHaveBeenCalledWith({
        where: ownedCheckoutListingHoldWhere('listing_direct', 'tx_live'),
        data: { status: 'ACTIVE' },
      });
    });

    it('relists a RESERVED hold when the seller saves title or price during the first close', async () => {
      const state = {
        listingId: 'listing_direct',
        listingStatus: 'RESERVED',
        listingUpdatedAt: new Date('2026-01-01T00:00:00.000Z'),
        checkout: {
          id: 'tx_live',
          listingId: 'listing_direct',
          orderStatus: 'PENDING_MEETUP',
          paymentMethod: 'DIRECT',
          stripePaymentIntentId: null,
          listingHoldReleasedAt: null as Date | null,
        },
      };
      installHoldReleaseState(prisma, state);
      const claimCheckout = prisma.transaction.updateMany.getMockImplementation();
      prisma.transaction.updateMany.mockImplementation(async (args: any) => {
        const result = await claimCheckout(args);
        if (args?.data?.orderStatus === 'CANCELLED' && result.count === 1) {
          state.listingUpdatedAt = new Date(state.listingUpdatedAt!.getTime() + 1);
        }
        return result;
      });

      const claimed = await service.closeOwnedCheckoutHold(
        'tx_live',
        'listing_direct',
        ['PENDING_MEETUP'],
        { orderStatus: 'CANCELLED' },
      );

      expect(claimed).toBe(true);
      expect(state.checkout.orderStatus).toBe('CANCELLED');
      expect(state.listingStatus).toBe('ACTIVE');
      expect(state.checkout.listingHoldReleasedAt).toEqual(expect.any(Date));
    });

    it('relists a hold when authorization reserves PENDING_PAYMENT during the first close', async () => {
      const state = {
        listingId: 'listing_1',
        listingStatus: 'PENDING_PAYMENT',
        listingUpdatedAt: new Date('2026-01-01T00:00:00.000Z'),
        checkout: {
          id: 'tx_live',
          listingId: 'listing_1',
          orderStatus: 'PAID_PENDING_MEETUP',
          paymentMethod: 'STRIPE',
          stripePaymentIntentId: 'pi_live',
          listingHoldReleasedAt: null as Date | null,
          paymentStatus: 'PAID_HELD',
        },
      };
      installHoldReleaseState(prisma, state);
      const claimCheckout = prisma.transaction.updateMany.getMockImplementation();
      prisma.transaction.updateMany.mockImplementation(async (args: any) => {
        const result = await claimCheckout(args);
        if (args?.data?.orderStatus === 'REFUNDED' && result.count === 1) {
          state.listingStatus = 'RESERVED';
          state.listingUpdatedAt = new Date(state.listingUpdatedAt!.getTime() + 1);
        }
        return result;
      });

      const claimed = await service.closeOwnedCheckoutHold(
        'tx_live',
        'listing_1',
        ['PAID_PENDING_MEETUP'],
        { orderStatus: 'REFUNDED' },
      );

      expect(claimed).toBe(true);
      expect(state.checkout.orderStatus).toBe('REFUNDED');
      expect(state.listingStatus).toBe('ACTIVE');
      expect(state.checkout.listingHoldReleasedAt).toEqual(expect.any(Date));
    });

    it('leaves a seller-set RESERVED listing untouched after the owning close relists it', async () => {
      const state = {
        listingId: 'listing_direct',
        listingStatus: 'RESERVED',
        listingUpdatedAt: new Date('2026-01-01T00:00:00.000Z'),
        checkout: {
          id: 'tx_live',
          listingId: 'listing_direct',
          orderStatus: 'PENDING_MEETUP',
          paymentMethod: 'DIRECT',
          stripePaymentIntentId: null,
          listingHoldReleasedAt: null as Date | null,
        },
      };
      installHoldReleaseState(prisma, state);

      const claimed = await service.closeOwnedCheckoutHold(
        'tx_live',
        'listing_direct',
        ['PENDING_MEETUP'],
        { orderStatus: 'CANCELLED' },
      );

      expect(claimed).toBe(true);
      expect(state.checkout.orderStatus).toBe('CANCELLED');
      expect(state.listingStatus).toBe('ACTIVE');

      state.listingStatus = 'RESERVED';
      const retry = await service.releaseListingIfUnowned('listing_direct');

      expect(retry).toEqual({ count: 0 });
      expect(state.listingStatus).toBe('RESERVED');
    });

    it('leaves an unproven leftover RESERVED hold untouched on the first close after the checkout is already closed', async () => {
      const state = {
        listingId: 'listing_direct',
        listingStatus: 'RESERVED',
        checkout: {
          id: 'tx_closed',
          listingId: 'listing_direct',
          orderStatus: 'CANCELLED',
          paymentMethod: 'DIRECT',
          stripePaymentIntentId: null,
          listingHoldReleasedAt: null as Date | null,
        },
      };
      installHoldReleaseState(prisma, state);

      const result = await service.releaseListingIfUnowned('listing_direct');

      expect(result).toEqual({ count: 0 });
      expect(state.listingStatus).toBe('RESERVED');
    });

    it('leaves an unproven leftover RESERVED hold untouched on cancel retry', async () => {
      const state = {
        listingId: 'listing_1',
        listingStatus: 'RESERVED',
        checkout: {
          id: 'tx_closed',
          listingId: 'listing_1',
          orderStatus: 'CANCELLED',
          paymentMethod: 'DIRECT',
          stripePaymentIntentId: null,
          listingHoldReleasedAt: null as Date | null,
        },
      };
      installHoldReleaseState(prisma, state);

      const result = await service.releaseListingIfUnowned('listing_1');

      expect(result).toEqual({ count: 0 });
      expect(state.listingStatus).toBe('RESERVED');
    });

    it('does not relist a seller-set RESERVED listing that has no checkout', async () => {
      await service.expireAbandonedCheckouts();

      expect(prisma.listing.findMany).toHaveBeenCalledWith({
        where: listingReleaseWhere(),
        select: { id: true },
      });
      expect(prisma.listing.updateMany).not.toHaveBeenCalled();
    });

    it('does not relist a seller-set RESERVED listing after that earlier release', async () => {
      const state = {
        listingId: 'listing_1',
        listingStatus: 'RESERVED',
        checkout: {
          id: 'tx_closed',
          listingId: 'listing_1',
          orderStatus: 'CANCELLED',
          paymentMethod: 'DIRECT',
          stripePaymentIntentId: null,
          listingHoldReleasedAt: new Date() as Date | null,
        },
      };
      installHoldReleaseState(prisma, state);

      const result = await service.releaseListingIfUnowned('listing_1');

      expect(result).toEqual({ count: 0 });
      expect(state.listingStatus).toBe('RESERVED');
    });

    it('does not relist a seller-set RESERVED listing when a cancel retry rewrites the closed checkout', async () => {
      const state = {
        listingId: 'listing_1',
        listingStatus: 'RESERVED',
        checkout: {
          id: 'tx_closed',
          listingId: 'listing_1',
          orderStatus: 'CANCELLED',
          paymentMethod: 'DIRECT',
          stripePaymentIntentId: null,
          listingHoldReleasedAt: new Date() as Date | null,
        },
      };
      installHoldReleaseState(prisma, state);

      const result = await service.releaseListingIfUnowned('listing_1');

      expect(result).toEqual({ count: 0 });
      expect(state.listingStatus).toBe('RESERVED');
    });

    it('does not relist a seller-set RESERVED listing after cache clear failed on an earlier release', async () => {
      const state = {
        listingId: 'listing_1',
        listingStatus: 'RESERVED',
        checkout: {
          id: 'tx_closed',
          listingId: 'listing_1',
          orderStatus: 'CANCELLED',
          paymentMethod: 'DIRECT',
          stripePaymentIntentId: null,
          listingHoldReleasedAt: new Date() as Date | null,
        },
      };
      installHoldReleaseState(prisma, state);

      const result = await service.releaseListingIfUnowned('listing_1');

      expect(result).toEqual({ count: 0 });
      expect(state.listingStatus).toBe('RESERVED');
    });

    it('leaves an unproven RESERVED listing untouched after the seller later edits it', async () => {
      const state = {
        listingId: 'listing_1',
        listingStatus: 'RESERVED',
        listing: { title: 'Edited lamp', price: 40 },
        checkout: {
          id: 'tx_closed',
          listingId: 'listing_1',
          orderStatus: 'CANCELLED',
          paymentMethod: 'DIRECT',
          stripePaymentIntentId: null,
          listingHoldReleasedAt: null as Date | null,
        },
      };
      installHoldReleaseState(prisma, state);

      const result = await service.releaseListingIfUnowned('listing_1');

      expect(result).toEqual({ count: 0 });
      expect(state.listingStatus).toBe('RESERVED');
    });

    it('does not relist a later seller-set RESERVED listing after a previously released checkout is stamped', async () => {
      const state = {
        listingId: 'listing_1',
        listingStatus: 'ACTIVE',
        checkout: {
          id: 'tx_closed',
          listingId: 'listing_1',
          orderStatus: 'CANCELLED',
          paymentMethod: 'DIRECT',
          stripePaymentIntentId: null,
          listingHoldReleasedAt: null as Date | null,
        },
      };
      installHoldReleaseState(prisma, state);

      await service.expireAbandonedCheckouts();
      expect(state.checkout.listingHoldReleasedAt).toEqual(expect.any(Date));
      expect(state.listingStatus).toBe('ACTIVE');

      state.listingStatus = 'RESERVED';
      await service.expireAbandonedCheckouts();
      const result = await service.releaseListingIfUnowned('listing_1');

      expect(result).toEqual({ count: 0 });
      expect(state.listingStatus).toBe('RESERVED');
    });

    it('leaves a seller-RESERVED listing untouched after ACTIVE then RESERVED before the sweep stamps it', async () => {
      const state = {
        listingId: 'listing_1',
        listingStatus: 'ACTIVE',
        checkout: {
          id: 'tx_closed',
          listingId: 'listing_1',
          orderStatus: 'CANCELLED',
          paymentMethod: 'DIRECT',
          stripePaymentIntentId: null,
          listingHoldReleasedAt: null as Date | null,
        },
      };
      installHoldReleaseState(prisma, state);

      state.listingStatus = 'RESERVED';
      await service.expireAbandonedCheckouts();
      const result = await service.releaseListingIfUnowned('listing_1');

      expect(result).toEqual({ count: 0 });
      expect(state.listingStatus).toBe('RESERVED');
    });

    it('leaves a migrate-time seller-RESERVED listing with a historical unstamped closed checkout untouched', async () => {
      const state = {
        listingId: 'listing_1',
        listingStatus: 'RESERVED',
        checkout: {
          id: 'tx_closed',
          listingId: 'listing_1',
          orderStatus: 'CANCELLED',
          paymentMethod: 'DIRECT',
          stripePaymentIntentId: null,
          listingHoldReleasedAt: null as Date | null,
        },
      };
      installHoldReleaseState(prisma, state);

      await service.expireAbandonedCheckouts();
      const result = await service.releaseListingIfUnowned('listing_1');

      expect(result).toEqual({ count: 0 });
      expect(state.listingStatus).toBe('RESERVED');
    });

    it('does not reserve a listing a later checkout already claimed', async () => {
      mockStripe.webhooks.constructEvent.mockReturnValueOnce({
        type: 'payment_intent.amount_capturable_updated',
        data: { object: { id: 'pi_1' } },
      });
      prisma.transaction.findUnique
        .mockResolvedValueOnce(tx)
        .mockResolvedValueOnce({ ...tx, orderStatus: 'PAID_PENDING_MEETUP', paymentStatus: 'PAID_HELD' })
        .mockResolvedValue({ ...tx, orderStatus: 'REFUNDED', paymentStatus: 'PAID_HELD' });
      prisma.listing.updateMany.mockResolvedValueOnce({ count: 0 });
      prisma.listing.findUnique.mockResolvedValue({ id: tx.listingId, status: 'PENDING_PAYMENT' });
      prisma.transaction.findFirst.mockResolvedValue({ id: 'tx_later', orderStatus: 'PENDING_PAYMENT' });
      mockStripe.paymentIntents.retrieve.mockResolvedValue({ id: 'pi_1', status: 'requires_capture' });

      await service.handleWebhook('sig', body);

      expect(prisma.listing.updateMany).toHaveBeenCalledWith({
        where: listingOwnedWhere(tx.listingId, tx.id, 'PENDING_PAYMENT'),
        data: { status: 'RESERVED' },
      });
      expect(prisma.listing.updateMany).not.toHaveBeenCalledWith({
        where: listingOwnedWhere(tx.listingId, tx.id, 'PENDING_PAYMENT'),
        data: { status: 'SOLD' },
      });
      expect(notificationsService.createNotification).not.toHaveBeenCalled();
      expect(mockStripe.paymentIntents.cancel).toHaveBeenCalledWith('pi_1', {}, { stripeAccount: 'acct_seller' });
    });

    it('releases a late authorization when cancel closed the order before the listing write', async () => {
      mockStripe.webhooks.constructEvent.mockReturnValueOnce({
        type: 'payment_intent.amount_capturable_updated',
        data: { object: { id: 'pi_1' } },
      });
      prisma.transaction.findUnique
        .mockResolvedValueOnce({ ...tx, orderStatus: 'PAID_PENDING_MEETUP', paymentStatus: 'PAID_HELD' })
        .mockResolvedValue({ ...tx, orderStatus: 'REFUNDED', paymentStatus: 'PAID_HELD' });
      prisma.listing.updateMany.mockResolvedValueOnce({ count: 0 });
      prisma.listing.findUnique.mockResolvedValue({ id: tx.listingId, status: 'RESERVED' });
      prisma.transaction.findFirst.mockResolvedValue(null);
      mockStripe.paymentIntents.retrieve.mockResolvedValue({ id: 'pi_1', status: 'requires_capture' });

      await service.handleWebhook('sig', body);

      expect(notificationsService.createNotification).not.toHaveBeenCalled();
      expect(mockStripe.paymentIntents.cancel).toHaveBeenCalledWith('pi_1', {}, { stripeAccount: 'acct_seller' });
    });

    it('rejects unsigned events when no webhook secret is configured', async () => {
      delete process.env.STRIPE_WEBHOOK_SECRET;
      delete process.env.STRIPE_CONNECT_WEBHOOK_SECRET;
      const forged = Buffer.from(JSON.stringify({
        type: 'payment_intent.amount_capturable_updated',
        data: { object: { id: 'pi_1' } },
      }));

      await expect(service.handleWebhook('', forged)).rejects.toThrow();
      expect(prisma.transaction.update).not.toHaveBeenCalled();
    });
  });
});
