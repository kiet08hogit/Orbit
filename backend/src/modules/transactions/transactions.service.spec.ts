import { Test, TestingModule } from '@nestjs/testing';
import { TransactionsService } from './transactions.service';
import { PrismaService } from '../../database/prisma.service';
import { ChatGateway } from '../chat/chat.gateway';
import { PaymentsService } from '../payments/payments.service';
import { NotificationsService } from '../notifications/notifications.service';
import { NotFoundException, BadRequestException, ForbiddenException } from '@nestjs/common';
import { CACHE_MANAGER } from '@nestjs/cache-manager';

describe('TransactionsService', () => {
  let service: TransactionsService;
  let prisma: any;
  let chatGateway: any;
  let paymentsService: any;
  let notificationsService: any;

  beforeEach(async () => {
    // Mock the Prisma Service
    const mockPrisma = {
      user: {
        findUnique: jest.fn(),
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
      $transaction: jest.fn(async (arg: any) => (typeof arg === 'function' ? arg(mockPrisma) : Promise.all(arg))),
      transaction: {
        findFirst: jest.fn(),
        findUnique: jest.fn(),
        findMany: jest.fn(),
        create: jest.fn(),
        update: jest.fn(),
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      },
    };

    // Mock Chat Gateway
    const mockChatGateway = {
      sendMeetupCode: jest.fn(),
      sendMeetupConfirmed: jest.fn(),
      sendMeetupUpdate: jest.fn(),
      server: {
        to: jest.fn().mockReturnThis(),
        emit: jest.fn(),
      },
    };

    // Mock Payments Service
    const mockPaymentsService = {
      createCheckoutSession: jest.fn(),
      createConnectAccount: jest.fn(),
      capturePaymentAndPayout: jest.fn(),
      expireAbandonedCheckouts: jest.fn().mockResolvedValue({ expired: 0 }),
      relistUnownedListingHolds: jest.fn().mockResolvedValue(undefined),
      retryClosedCheckoutStripeReleases: jest.fn().mockResolvedValue(undefined),
      releaseListingIfUnowned: jest.fn().mockResolvedValue({ count: 1 }),
      closeOwnedCheckoutHold: jest.fn().mockResolvedValue(true),
      releaseStripePayment: jest.fn().mockResolvedValue({ released: true, refunded: false }),
    };

    // Mock Notifications Service
    const mockNotificationsService = {
      createNotification: jest.fn(),
      getUnreadCount: jest.fn(),
      markAsRead: jest.fn(),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        TransactionsService,
        { provide: PrismaService, useValue: mockPrisma },
        { provide: ChatGateway, useValue: mockChatGateway },
        { provide: PaymentsService, useValue: mockPaymentsService },
        { provide: NotificationsService, useValue: mockNotificationsService },
        { provide: CACHE_MANAGER, useValue: { clear: jest.fn() } },
      ],
    }).compile();

    service = module.get<TransactionsService>(TransactionsService);
    prisma = module.get(PrismaService);
    chatGateway = module.get(ChatGateway);
    paymentsService = module.get(PaymentsService);
    notificationsService = module.get(NotificationsService);
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  describe('startMeetup', () => {
    it('should generate a code, update transaction, and emit via gateway', async () => {
      // Mock data
      const sellerClerkUserId = 'seller_123';
      const listingId = 'listing_abc';
      const buyerId = 'buyer_456';
      
      const mockSeller = { id: 'seller_db_id', clerkUserId: sellerClerkUserId };
      const mockBuyer = { id: buyerId, clerkUserId: 'buyer_clerk_456' };
      const mockListing = { id: listingId, sellerId: mockSeller.id };
      const mockTransaction = { id: 'tx_789', listingId, buyerId, sellerId: mockSeller.id };
      const updatedTransaction = { ...mockTransaction, orderStatus: 'MEETING_STARTED', meetupCode: '123456' };

      // Setup prisma mocks
      prisma.user.findUnique
        .mockResolvedValueOnce(mockSeller) // First call: seller
        .mockResolvedValueOnce(mockBuyer); // Second call: buyer
      prisma.listing.findUnique.mockResolvedValueOnce(mockListing);
      prisma.transaction.findFirst.mockResolvedValueOnce(mockTransaction);
      prisma.transaction.findUnique.mockResolvedValueOnce(updatedTransaction);

      // Call service
      const result = await service.startMeetup(sellerClerkUserId, listingId, buyerId);

      // Assertions
      expect(result.message).toBe('Verification code sent to the buyer in the app.');
      expect(prisma.transaction.updateMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: {
            id: mockTransaction.id,
            orderStatus: { in: ['PENDING_MEETUP', 'PAID_PENDING_MEETUP', 'MEETING_STARTED'] },
          },
          data: expect.objectContaining({
            orderStatus: 'MEETING_STARTED',
            meetupCode: expect.any(String),
            meetupVerifyAttempts: 0,
          }),
        }),
      );
      expect(notificationsService.createNotification).toHaveBeenCalledWith(
        expect.objectContaining({
          userId: mockBuyer.id,
          type: 'PURCHASE',
          title: 'Meetup started',
          linkUrl: '/purchase-history',
        }),
      );
      expect(chatGateway.sendMeetupCode).toHaveBeenCalledWith(
        mockBuyer.clerkUserId,
        expect.objectContaining({
          transactionId: mockTransaction.id,
          listingId: mockListing.id,
          code: expect.any(String),
        })
      );
    });

    it('still starts the meetup when the inbox notification fails', async () => {
      const sellerClerkUserId = 'seller_123';
      const listingId = 'listing_abc';
      const buyerId = 'buyer_456';
      const mockSeller = { id: 'seller_db_id', clerkUserId: sellerClerkUserId };
      const mockBuyer = { id: buyerId, clerkUserId: 'buyer_clerk_456' };
      const mockListing = { id: listingId, sellerId: mockSeller.id, title: 'Desk lamp' };
      const mockTransaction = { id: 'tx_789', listingId, buyerId, sellerId: mockSeller.id };
      const updatedTransaction = { ...mockTransaction, orderStatus: 'MEETING_STARTED', meetupCode: '123456' };

      prisma.user.findUnique
        .mockResolvedValueOnce(mockSeller)
        .mockResolvedValueOnce(mockBuyer);
      prisma.listing.findUnique.mockResolvedValueOnce(mockListing);
      prisma.transaction.findFirst.mockResolvedValueOnce(mockTransaction);
      prisma.transaction.findUnique.mockResolvedValueOnce(updatedTransaction);
      notificationsService.createNotification.mockRejectedValueOnce(new Error('inbox down'));
      jest.spyOn(console, 'error').mockImplementation(() => {});

      await expect(service.startMeetup(sellerClerkUserId, listingId, buyerId))
        .resolves.toEqual({ message: 'Verification code sent to the buyer in the app.' });
      expect(chatGateway.sendMeetupCode).toHaveBeenCalled();
    });

    it('should throw NotFoundException if seller not found', async () => {
      prisma.user.findUnique.mockResolvedValueOnce(null);
      await expect(service.startMeetup('invalid_seller', 'listing', 'buyer'))
        .rejects.toThrow(NotFoundException);
    });

    it('forbids starting a meetup for a listing the caller does not own', async () => {
      prisma.user.findUnique.mockResolvedValueOnce({ id: 'seller_db_id' });
      prisma.listing.findUnique.mockResolvedValueOnce({ id: 'listing_abc', sellerId: 'other_seller' });

      await expect(service.startMeetup('seller_123', 'listing_abc', 'buyer_456'))
        .rejects.toThrow(ForbiddenException);
      expect(prisma.transaction.update).not.toHaveBeenCalled();
      expect(chatGateway.sendMeetupCode).not.toHaveBeenCalled();
    });

    it('throws NotFound when there is no active reservation', async () => {
      prisma.user.findUnique
        .mockResolvedValueOnce({ id: 'seller_db_id' })
        .mockResolvedValueOnce({ id: 'buyer_456', clerkUserId: 'buyer_clerk' });
      prisma.listing.findUnique.mockResolvedValueOnce({ id: 'listing_abc', sellerId: 'seller_db_id' });
      prisma.transaction.findFirst.mockResolvedValueOnce(null);

      await expect(service.startMeetup('seller_123', 'listing_abc', 'buyer_456'))
        .rejects.toThrow('No active reservation found to start meetup');
    });

    it('starts meetup from a paid reservation even when the listing is still pending payment', async () => {
      prisma.user.findUnique
        .mockResolvedValueOnce({ id: 'seller_db_id' })
        .mockResolvedValueOnce({ id: 'buyer_456', clerkUserId: 'buyer_clerk' });
      prisma.listing.findUnique.mockResolvedValueOnce({ id: 'listing_abc', sellerId: 'seller_db_id', status: 'PENDING_PAYMENT' });
      prisma.transaction.findFirst.mockResolvedValueOnce({
        id: 'tx_789',
        listingId: 'listing_abc',
        buyerId: 'buyer_456',
        sellerId: 'seller_db_id',
        orderStatus: 'PAID_PENDING_MEETUP',
      });
      prisma.transaction.findUnique.mockResolvedValueOnce({
        id: 'tx_789',
        listingId: 'listing_abc',
        orderStatus: 'MEETING_STARTED',
      });

      const result = await service.startMeetup('seller_123', 'listing_abc', 'buyer_456');

      expect(result.message).toBe('Verification code sent to the buyer in the app.');
      expect(prisma.transaction.updateMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: {
            id: 'tx_789',
            orderStatus: { in: ['PENDING_MEETUP', 'PAID_PENDING_MEETUP', 'MEETING_STARTED'] },
          },
          data: expect.objectContaining({ orderStatus: 'MEETING_STARTED' }),
        }),
      );
      expect(prisma.listing.updateMany).not.toHaveBeenCalled();
    });

    it('generates a six-digit code that expires in the future', async () => {
      prisma.user.findUnique
        .mockResolvedValueOnce({ id: 'seller_db_id' })
        .mockResolvedValueOnce({ id: 'buyer_456', clerkUserId: 'buyer_clerk' });
      prisma.listing.findUnique.mockResolvedValueOnce({ id: 'listing_abc', sellerId: 'seller_db_id' });
      prisma.transaction.findFirst.mockResolvedValueOnce({ id: 'tx_789' });
      prisma.transaction.findUnique.mockResolvedValueOnce({ id: 'tx_789', listingId: 'listing_abc' });

      await service.startMeetup('seller_123', 'listing_abc', 'buyer_456');

      const { data } = prisma.transaction.updateMany.mock.calls[0][0];
      expect(data.meetupCode).toMatch(/^\d{6}$/);
      expect(data.meetupCodeExpiresAt.getTime()).toBeGreaterThan(Date.now());
    });
  });

  describe('verifyMeetupCode', () => {
    const sellerClerkUserId = 'seller_123';
    const transactionId = 'tx_789';
    const validCode = '123456';
    const mockSeller = { id: 'seller_db_id' };

    it('should confirm meetup if code is correct', async () => {
      const mockTransaction = { 
        id: transactionId, 
        sellerId: mockSeller.id, 
        orderStatus: 'MEETING_STARTED',
        meetupCode: validCode,
        meetupVerifyAttempts: 0,
        meetupCodeExpiresAt: new Date(Date.now() + 100000),
        buyer: { clerkUserId: 'buyer_123' },
        paymentMethod: 'DIRECT'
      };

      prisma.user.findUnique.mockResolvedValueOnce(mockSeller);
      prisma.transaction.findUnique.mockResolvedValueOnce(mockTransaction);
      const result = await service.verifyMeetupCode(sellerClerkUserId, transactionId, validCode);

      expect(result.message).toBe('Meetup confirmed successfully.');
      expect(prisma.transaction.updateMany).toHaveBeenCalledWith({
        where: { id: transactionId, orderStatus: 'MEETING_STARTED', meetupCode: validCode },
        data: {
          orderStatus: 'MEETUP_CONFIRMED',
          meetupCode: null,
          meetupCodeExpiresAt: null,
          meetupVerifiedAt: expect.any(Date),
        }
      });
      // The service also calls chatGateway.sendMeetupConfirmed()
      expect(chatGateway.sendMeetupConfirmed).toHaveBeenCalled();
    });

    it('should increment attempts and throw BadRequest if code is invalid', async () => {
      const mockTransaction = { 
        id: transactionId, 
        sellerId: mockSeller.id, 
        orderStatus: 'MEETING_STARTED',
        meetupCode: validCode,
        meetupVerifyAttempts: 0,
        meetupCodeExpiresAt: new Date(Date.now() + 100000)
      };

      prisma.user.findUnique.mockResolvedValueOnce(mockSeller);
      prisma.transaction.findUnique.mockResolvedValueOnce(mockTransaction);
      // Mock the update for incrementing attempts
      prisma.transaction.update.mockResolvedValueOnce({ ...mockTransaction, meetupVerifyAttempts: 1 });

      await expect(service.verifyMeetupCode(sellerClerkUserId, transactionId, '000000'))
        .rejects.toThrow(BadRequestException);
      
      expect(prisma.transaction.update).toHaveBeenCalledWith({
        where: { id: transactionId },
        data: { meetupVerifyAttempts: 1 }
      });
    });

    it('should block if max attempts reached', async () => {
      const mockTransaction = { 
        id: transactionId, 
        sellerId: mockSeller.id, 
        orderStatus: 'MEETING_STARTED',
        meetupCode: validCode,
        meetupVerifyAttempts: 5,
        meetupCodeExpiresAt: new Date(Date.now() + 100000)
      };

      prisma.user.findUnique.mockResolvedValueOnce(mockSeller);
      prisma.transaction.findUnique.mockResolvedValueOnce(mockTransaction);

      await expect(service.verifyMeetupCode(sellerClerkUserId, transactionId, '000000'))
        .rejects.toThrow('Too many failed attempts. Please request a new code.');
    });

    const baseTx = {
      id: transactionId,
      sellerId: mockSeller.id,
      orderStatus: 'MEETING_STARTED',
      meetupCode: '482913',
      meetupVerifyAttempts: 0,
      buyer: { clerkUserId: 'buyer_123' },
      paymentMethod: 'DIRECT',
    };

    it('rejects the old 123456 master code when it is not the real code', async () => {
      prisma.user.findUnique.mockResolvedValueOnce(mockSeller);
      prisma.transaction.findUnique.mockResolvedValueOnce({ ...baseTx, paymentMethod: 'STRIPE' });

      await expect(service.verifyMeetupCode(sellerClerkUserId, transactionId, '123456'))
        .rejects.toThrow('Invalid code.');
      expect(paymentsService.capturePaymentAndPayout).not.toHaveBeenCalled();
      expect(chatGateway.sendMeetupConfirmed).not.toHaveBeenCalled();
    });

    it('rejects any code when no meetup code has been issued', async () => {
      prisma.user.findUnique.mockResolvedValueOnce(mockSeller);
      prisma.transaction.findUnique.mockResolvedValueOnce({ ...baseTx, meetupCode: null });

      await expect(service.verifyMeetupCode(sellerClerkUserId, transactionId, '482913'))
        .rejects.toThrow('Invalid code.');
      expect(prisma.transaction.update).toHaveBeenCalledWith({
        where: { id: transactionId },
        data: { meetupVerifyAttempts: 1 },
      });
    });

    it('rejects codes that are not exactly six characters before touching the database', async () => {
      await expect(service.verifyMeetupCode(sellerClerkUserId, transactionId, '12345'))
        .rejects.toThrow('Code must be exactly 6 digits.');
      await expect(service.verifyMeetupCode(sellerClerkUserId, transactionId, ''))
        .rejects.toThrow(BadRequestException);
      expect(prisma.transaction.findUnique).not.toHaveBeenCalled();
    });

    it('locks out even the correct code after 5 failed attempts', async () => {
      prisma.user.findUnique.mockResolvedValueOnce(mockSeller);
      prisma.transaction.findUnique.mockResolvedValueOnce({ ...baseTx, meetupVerifyAttempts: 5 });

      await expect(service.verifyMeetupCode(sellerClerkUserId, transactionId, baseTx.meetupCode))
        .rejects.toThrow('Too many failed attempts. Please request a new code.');
      expect(prisma.transaction.update).not.toHaveBeenCalled();
    });

    it('increments from the current attempt count on a wrong code', async () => {
      prisma.user.findUnique.mockResolvedValueOnce(mockSeller);
      prisma.transaction.findUnique.mockResolvedValueOnce({ ...baseTx, meetupVerifyAttempts: 3 });

      await expect(service.verifyMeetupCode(sellerClerkUserId, transactionId, '000000'))
        .rejects.toThrow('Invalid code.');
      expect(prisma.transaction.update).toHaveBeenCalledWith({
        where: { id: transactionId },
        data: { meetupVerifyAttempts: 4 },
      });
    });

    it.each(['COMPLETED', 'MEETUP_CONFIRMED', 'COMPLETED_BY_SELLER'])(
      'rejects a transaction that is already %s',
      async (orderStatus) => {
        prisma.user.findUnique.mockResolvedValueOnce(mockSeller);
        prisma.transaction.findUnique.mockResolvedValueOnce({ ...baseTx, orderStatus });

        await expect(service.verifyMeetupCode(sellerClerkUserId, transactionId, baseTx.meetupCode))
          .rejects.toThrow('Meetup already confirmed.');
        expect(paymentsService.capturePaymentAndPayout).not.toHaveBeenCalled();
      },
    );

    it("forbids verifying another seller's transaction", async () => {
      prisma.user.findUnique.mockResolvedValueOnce(mockSeller);
      prisma.transaction.findUnique.mockResolvedValueOnce({ ...baseTx, sellerId: 'other_seller' });

      await expect(service.verifyMeetupCode(sellerClerkUserId, transactionId, baseTx.meetupCode))
        .rejects.toThrow(ForbiddenException);
      expect(prisma.transaction.update).not.toHaveBeenCalled();
    });

    it('throws NotFound when the transaction does not exist', async () => {
      prisma.user.findUnique.mockResolvedValueOnce(mockSeller);
      prisma.transaction.findUnique.mockResolvedValueOnce(null);

      await expect(service.verifyMeetupCode(sellerClerkUserId, transactionId, baseTx.meetupCode))
        .rejects.toThrow(NotFoundException);
    });

    it('retries Stripe capture when a completed escrow sale still has a reserved listing', async () => {
      prisma.user.findUnique.mockResolvedValueOnce(mockSeller);
      prisma.transaction.findUnique.mockResolvedValueOnce({
        ...baseTx,
        paymentMethod: 'STRIPE',
        orderStatus: 'COMPLETED',
        listing: { status: 'RESERVED' },
      });

      prisma.transaction.findUnique.mockResolvedValueOnce({
        ...baseTx,
        paymentMethod: 'STRIPE',
        orderStatus: 'COMPLETED',
        paymentStatus: 'RELEASED_TO_SELLER',
        listing: { status: 'RESERVED' },
      });

      const result = await service.verifyMeetupCode(sellerClerkUserId, transactionId, baseTx.meetupCode);

      expect(result.message).toBe('Meetup confirmed successfully.');
      expect(paymentsService.capturePaymentAndPayout).toHaveBeenCalledWith(transactionId, baseTx.meetupCode);
    });

    it('retries Stripe capture when a completed escrow sale already has a sold listing', async () => {
      prisma.user.findUnique.mockResolvedValueOnce(mockSeller);
      prisma.transaction.findUnique
        .mockResolvedValueOnce({
          ...baseTx,
          paymentMethod: 'STRIPE',
          orderStatus: 'COMPLETED',
          listing: { status: 'SOLD' },
        })
        .mockResolvedValueOnce({
          ...baseTx,
          paymentMethod: 'STRIPE',
          orderStatus: 'COMPLETED',
          paymentStatus: 'RELEASED_TO_SELLER',
          listing: { status: 'SOLD' },
        });

      const result = await service.verifyMeetupCode(sellerClerkUserId, transactionId, baseTx.meetupCode);

      expect(result.message).toBe('Meetup confirmed successfully.');
      expect(paymentsService.capturePaymentAndPayout).toHaveBeenCalledWith(transactionId, baseTx.meetupCode);
    });

    it('retries Stripe capture when a completed escrow sale still has a pending listing', async () => {
      prisma.user.findUnique.mockResolvedValueOnce(mockSeller);
      prisma.transaction.findUnique
        .mockResolvedValueOnce({
          ...baseTx,
          paymentMethod: 'STRIPE',
          orderStatus: 'COMPLETED',
          listing: { status: 'PENDING_PAYMENT' },
        })
        .mockResolvedValueOnce({
          ...baseTx,
          paymentMethod: 'STRIPE',
          orderStatus: 'COMPLETED',
          paymentStatus: 'RELEASED_TO_SELLER',
          listing: { status: 'PENDING_PAYMENT' },
        });

      const result = await service.verifyMeetupCode(sellerClerkUserId, transactionId, baseTx.meetupCode);

      expect(result.message).toBe('Meetup confirmed successfully.');
      expect(paymentsService.capturePaymentAndPayout).toHaveBeenCalledWith(transactionId, baseTx.meetupCode);
    });

    it('does not confirm a completed escrow retry after capture rolls the claim back', async () => {
      prisma.user.findUnique.mockResolvedValueOnce(mockSeller);
      prisma.transaction.findUnique
        .mockResolvedValueOnce({
          ...baseTx,
          paymentMethod: 'STRIPE',
          orderStatus: 'COMPLETED',
          listing: { status: 'RESERVED' },
        })
        .mockResolvedValueOnce({
          ...baseTx,
          paymentMethod: 'STRIPE',
          orderStatus: 'MEETING_STARTED',
          paymentStatus: 'PAID_HELD',
          listing: { status: 'RESERVED' },
        });
      paymentsService.capturePaymentAndPayout.mockResolvedValueOnce({ success: true });

      await expect(service.verifyMeetupCode(sellerClerkUserId, transactionId, baseTx.meetupCode))
        .rejects.toThrow('Payment is not currently held');
      expect(prisma.transaction.update).not.toHaveBeenCalled();
      expect(chatGateway.sendMeetupConfirmed).not.toHaveBeenCalled();
    });

    it('does not confirm the meetup if marking the listing sold fails after capture', async () => {
      prisma.user.findUnique.mockResolvedValueOnce(mockSeller);
      prisma.transaction.findUnique.mockResolvedValueOnce({ ...baseTx, paymentMethod: 'STRIPE' });
      paymentsService.capturePaymentAndPayout.mockRejectedValueOnce(new Error('Could not mark the listing sold. Please try again.'));

      await expect(service.verifyMeetupCode(sellerClerkUserId, transactionId, baseTx.meetupCode))
        .rejects.toThrow('Could not mark the listing sold. Please try again.');
      expect(prisma.transaction.update).not.toHaveBeenCalled();
      expect(chatGateway.sendMeetupConfirmed).not.toHaveBeenCalled();
    });

    it('captures the escrowed payment for STRIPE transactions and clears the code', async () => {
      const stripeTx = { ...baseTx, paymentMethod: 'STRIPE' };
      prisma.user.findUnique.mockResolvedValueOnce(mockSeller);
      prisma.transaction.findUnique
        .mockResolvedValueOnce(stripeTx)
        .mockResolvedValueOnce({ ...stripeTx, orderStatus: 'COMPLETED' });

      const result = await service.verifyMeetupCode(sellerClerkUserId, transactionId, baseTx.meetupCode);

      expect(result.message).toBe('Meetup confirmed successfully.');
      expect(paymentsService.capturePaymentAndPayout).toHaveBeenCalledWith(transactionId, baseTx.meetupCode);
      expect(prisma.transaction.update).toHaveBeenCalledWith({
        where: { id: transactionId },
        data: { meetupVerifiedAt: expect.any(Date), meetupCode: null, meetupCodeExpiresAt: null },
      });
      expect(chatGateway.sendMeetupConfirmed).toHaveBeenCalledWith(
        'buyer_123',
        undefined,
        expect.objectContaining({ status: 'COMPLETED' }),
      );
    });

    it('does not confirm the meetup if the payment capture fails', async () => {
      prisma.user.findUnique.mockResolvedValueOnce(mockSeller);
      prisma.transaction.findUnique.mockResolvedValueOnce({ ...baseTx, paymentMethod: 'STRIPE' });
      paymentsService.capturePaymentAndPayout.mockRejectedValueOnce(new BadRequestException('Payment is not currently held'));

      await expect(service.verifyMeetupCode(sellerClerkUserId, transactionId, baseTx.meetupCode))
        .rejects.toThrow('Payment is not currently held');
      expect(chatGateway.sendMeetupConfirmed).not.toHaveBeenCalled();
    });

    it('rejects an expired meetup code and does not capture payment', async () => {
      prisma.user.findUnique.mockResolvedValueOnce(mockSeller);
      prisma.transaction.findUnique.mockResolvedValueOnce({
        ...baseTx,
        paymentMethod: 'STRIPE',
        meetupCodeExpiresAt: new Date(Date.now() - 1000),
      });

      await expect(service.verifyMeetupCode(sellerClerkUserId, transactionId, baseTx.meetupCode))
        .rejects.toThrow('Code has expired. Please request a new code.');
      expect(paymentsService.capturePaymentAndPayout).not.toHaveBeenCalled();
      expect(prisma.transaction.update).not.toHaveBeenCalled();
      expect(chatGateway.sendMeetupConfirmed).not.toHaveBeenCalled();
    });

    it('confirms DIRECT transactions without touching Stripe', async () => {
      prisma.user.findUnique.mockResolvedValueOnce(mockSeller);
      prisma.transaction.findUnique.mockResolvedValueOnce(baseTx);

      await service.verifyMeetupCode(sellerClerkUserId, transactionId, baseTx.meetupCode);

      expect(paymentsService.capturePaymentAndPayout).not.toHaveBeenCalled();
      expect(prisma.transaction.updateMany).toHaveBeenCalledWith({
        where: { id: transactionId, orderStatus: 'MEETING_STARTED', meetupCode: baseTx.meetupCode },
        data: expect.objectContaining({ orderStatus: 'MEETUP_CONFIRMED', meetupCode: null }),
      });
    });

    it('does not confirm DIRECT when the live meetup code was replaced', async () => {
      prisma.user.findUnique.mockResolvedValueOnce(mockSeller);
      prisma.transaction.findUnique.mockResolvedValueOnce(baseTx);
      prisma.transaction.updateMany.mockResolvedValueOnce({ count: 0 });

      await expect(service.verifyMeetupCode(sellerClerkUserId, transactionId, baseTx.meetupCode))
        .rejects.toThrow('This reservation can no longer be confirmed.');
      expect(chatGateway.sendMeetupConfirmed).not.toHaveBeenCalled();
    });
  });

  describe('createDirectReservation', () => {
    const buyer = { id: 'buyer_db', clerkUserId: 'buyer_clerk', name: 'Alex' };
    const activeListing = {
      id: 'listing_1',
      sellerId: 'seller_db',
      title: 'Desk lamp',
      price: 12.5,
      status: 'ACTIVE',
      acceptsDirectPayment: true,
    };

    it('reserves the listing and creates a DIRECT transaction at the listing price', async () => {
      prisma.user.findUnique.mockResolvedValueOnce(buyer);
      prisma.listing.findUnique.mockResolvedValueOnce(activeListing);
      prisma.offer.findFirst.mockResolvedValueOnce(null);
      prisma.transaction.create.mockResolvedValueOnce({ id: 'tx_1' });

      const result = await service.createDirectReservation(buyer.clerkUserId, activeListing.id);

      expect(result).toEqual({ id: 'tx_1' });
      expect(prisma.listing.updateMany).toHaveBeenCalledWith({
        where: { id: activeListing.id, status: 'ACTIVE' },
        data: { status: 'RESERVED' },
      });
      expect(prisma.transaction.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          buyerId: buyer.id,
          sellerId: activeListing.sellerId,
          paymentMethod: 'DIRECT',
          orderStatus: 'PENDING_MEETUP',
          amount: 1250,
        }),
      });
      expect(notificationsService.createNotification).toHaveBeenCalledWith(
        expect.objectContaining({ userId: activeListing.sellerId, type: 'PURCHASE' }),
      );
    });

    it('uses the accepted offer price when one exists', async () => {
      prisma.user.findUnique.mockResolvedValueOnce(buyer);
      prisma.listing.findUnique.mockResolvedValueOnce(activeListing);
      prisma.offer.findFirst.mockResolvedValueOnce({ price: 9.99 });
      prisma.transaction.create.mockResolvedValueOnce({ id: 'tx_1' });

      await service.createDirectReservation(buyer.clerkUserId, activeListing.id);

      expect(prisma.transaction.create).toHaveBeenCalledWith({
        data: expect.objectContaining({ amount: 999 }),
      });
    });

    it('rejects buying your own listing', async () => {
      prisma.user.findUnique.mockResolvedValueOnce({ ...buyer, id: activeListing.sellerId });
      prisma.listing.findUnique.mockResolvedValueOnce(activeListing);

      await expect(service.createDirectReservation(buyer.clerkUserId, activeListing.id))
        .rejects.toThrow('Cannot buy your own listing');
      expect(prisma.transaction.create).not.toHaveBeenCalled();
    });

    it('rejects listings that do not accept direct payment', async () => {
      prisma.user.findUnique.mockResolvedValueOnce(buyer);
      prisma.listing.findUnique.mockResolvedValueOnce({ ...activeListing, acceptsDirectPayment: false });

      await expect(service.createDirectReservation(buyer.clerkUserId, activeListing.id))
        .rejects.toThrow(BadRequestException);
    });

    it('rejects listings that are not active', async () => {
      prisma.user.findUnique.mockResolvedValueOnce(buyer);
      prisma.listing.findUnique.mockResolvedValueOnce({ ...activeListing, status: 'SOLD' });

      await expect(service.createDirectReservation(buyer.clerkUserId, activeListing.id))
        .rejects.toThrow('Listing is not active (Status: SOLD)');
      expect(prisma.listing.updateMany).not.toHaveBeenCalled();
    });

    it('does not reserve a seller-set RESERVED listing that has no checkout', async () => {
      prisma.user.findUnique.mockResolvedValueOnce(buyer);
      prisma.listing.findUnique.mockResolvedValue({ ...activeListing, status: 'RESERVED' });

      await expect(service.createDirectReservation(buyer.clerkUserId, activeListing.id))
        .rejects.toThrow('Listing is not active (Status: RESERVED)');
      expect(paymentsService.relistUnownedListingHolds).toHaveBeenCalledWith(activeListing.id);
      expect(prisma.transaction.create).not.toHaveBeenCalled();
    });

    it('rejects the reservation when another buyer already took the listing', async () => {
      prisma.user.findUnique.mockResolvedValueOnce(buyer);
      prisma.listing.findUnique.mockResolvedValueOnce(activeListing);
      prisma.listing.updateMany.mockResolvedValueOnce({ count: 0 });

      await expect(service.createDirectReservation(buyer.clerkUserId, activeListing.id))
        .rejects.toThrow('Listing is not active (Status: RESERVED)');
      expect(prisma.transaction.create).not.toHaveBeenCalled();
    });

    it('throws NotFound for an unknown buyer or listing', async () => {
      prisma.user.findUnique.mockResolvedValueOnce(null);
      await expect(service.createDirectReservation('nobody', 'listing_1')).rejects.toThrow(NotFoundException);

      prisma.user.findUnique.mockResolvedValueOnce(buyer);
      prisma.listing.findUnique.mockResolvedValueOnce(null);
      await expect(service.createDirectReservation(buyer.clerkUserId, 'missing')).rejects.toThrow(NotFoundException);
    });

    it('does not hold the listing when accepted-offer lookup fails', async () => {
      prisma.user.findUnique.mockResolvedValueOnce(buyer);
      prisma.listing.findUnique.mockResolvedValueOnce(activeListing);
      prisma.offer.findFirst.mockRejectedValueOnce(new Error('offer lookup failed'));

      await expect(service.createDirectReservation(buyer.clerkUserId, activeListing.id)).rejects.toThrow('offer lookup failed');
      expect(prisma.listing.updateMany).not.toHaveBeenCalled();
      expect(prisma.transaction.create).not.toHaveBeenCalled();
    });

    it('creates the reservation row immediately after claiming the listing', async () => {
      prisma.user.findUnique.mockResolvedValueOnce(buyer);
      prisma.listing.findUnique.mockResolvedValueOnce(activeListing);
      prisma.offer.findFirst.mockResolvedValueOnce(null);
      prisma.transaction.create.mockResolvedValueOnce({ id: 'tx_1' });

      await service.createDirectReservation(buyer.clerkUserId, activeListing.id);

      expect(prisma.listing.updateMany.mock.invocationCallOrder[0])
        .toBeLessThan(prisma.transaction.create.mock.invocationCallOrder[0]);
    });

    it('does not notify the seller when creating the reservation row fails', async () => {
      prisma.user.findUnique.mockResolvedValueOnce(buyer);
      prisma.listing.findUnique.mockResolvedValueOnce(activeListing);
      prisma.offer.findFirst.mockResolvedValueOnce(null);
      prisma.transaction.create.mockRejectedValueOnce(new Error('insert failed'));

      await expect(service.createDirectReservation(buyer.clerkUserId, activeListing.id)).rejects.toThrow('insert failed');
      expect(prisma.$transaction).toHaveBeenCalled();
      expect(notificationsService.createNotification).not.toHaveBeenCalled();
    });

    it('relists a RESERVED listing left by a closed checkout and reserves it', async () => {
      prisma.user.findUnique.mockResolvedValueOnce(buyer);
      prisma.listing.findUnique
        .mockResolvedValueOnce({ ...activeListing, status: 'RESERVED' })
        .mockResolvedValueOnce(activeListing);
      prisma.offer.findFirst.mockResolvedValueOnce(null);
      prisma.transaction.create.mockResolvedValueOnce({ id: 'tx_1' });

      const result = await service.createDirectReservation(buyer.clerkUserId, activeListing.id);

      expect(result).toEqual({ id: 'tx_1' });
      expect(paymentsService.relistUnownedListingHolds).toHaveBeenCalledWith(activeListing.id);
      expect(prisma.$transaction).toHaveBeenCalled();
      expect(prisma.transaction.create).toHaveBeenCalled();
    });

    it('claims the listing and creates the reservation in one database transaction', async () => {
      prisma.user.findUnique.mockResolvedValueOnce(buyer);
      prisma.listing.findUnique.mockResolvedValueOnce(activeListing);
      prisma.offer.findFirst.mockResolvedValueOnce(null);
      prisma.transaction.create.mockResolvedValueOnce({ id: 'tx_1' });

      await service.createDirectReservation(buyer.clerkUserId, activeListing.id);

      expect(prisma.$transaction).toHaveBeenCalled();
      expect(prisma.listing.updateMany.mock.invocationCallOrder[0])
        .toBeLessThan(prisma.transaction.create.mock.invocationCallOrder[0]);
    });
  });

  describe('markAsSold', () => {
    const seller = { id: 'seller_db', clerkUserId: 'seller_clerk' };
    const directTx = { id: 'tx_1', sellerId: seller.id, listingId: 'listing_1', paymentMethod: 'DIRECT' };

    it('completes the transaction and marks the listing SOLD', async () => {
      prisma.user.findUnique.mockResolvedValueOnce(seller);
      prisma.transaction.findUnique.mockResolvedValueOnce(directTx);

      await expect(service.markAsSold(seller.clerkUserId, directTx.id)).resolves.toEqual({ success: true });

      expect(prisma.transaction.updateMany).toHaveBeenCalledWith({
        where: {
          id: directTx.id,
          paymentMethod: 'DIRECT',
          orderStatus: { in: ['PENDING_MEETUP', 'MEETING_STARTED', 'MEETUP_CONFIRMED'] },
        },
        data: { orderStatus: 'COMPLETED_BY_SELLER' },
      });
      expect(prisma.listing.updateMany).toHaveBeenCalledWith({
        where: {
          id: directTx.listingId,
          status: 'RESERVED',
          AND: [
            {
              transactions: {
                some: {
                  id: directTx.id,
                  orderStatus: { in: ['PENDING_PAYMENT', 'PAID_PENDING_MEETUP', 'PENDING_MEETUP', 'MEETING_STARTED', 'COMPLETED', 'MEETUP_CONFIRMED', 'COMPLETED_BY_SELLER'] },
                },
              },
            },
            {
              transactions: {
                none: {
                  id: { not: directTx.id },
                  orderStatus: { in: ['PENDING_PAYMENT', 'PAID_PENDING_MEETUP', 'PENDING_MEETUP', 'MEETING_STARTED', 'COMPLETED', 'MEETUP_CONFIRMED', 'COMPLETED_BY_SELLER'] },
                },
              },
            },
          ],
        },
        data: { status: 'SOLD' },
      });
    });

    it('completes a DIRECT sale after meetup confirmation', async () => {
      prisma.user.findUnique.mockResolvedValueOnce(seller);
      prisma.transaction.findUnique.mockResolvedValueOnce({ ...directTx, orderStatus: 'MEETUP_CONFIRMED' });

      await expect(service.markAsSold(seller.clerkUserId, directTx.id)).resolves.toEqual({ success: true });

      expect(prisma.transaction.updateMany).toHaveBeenCalledWith({
        where: {
          id: directTx.id,
          paymentMethod: 'DIRECT',
          orderStatus: { in: ['PENDING_MEETUP', 'MEETING_STARTED', 'MEETUP_CONFIRMED'] },
        },
        data: { orderStatus: 'COMPLETED_BY_SELLER' },
      });
      expect(prisma.listing.updateMany).toHaveBeenCalledWith({
        where: {
          id: directTx.listingId,
          status: 'RESERVED',
          AND: [
            {
              transactions: {
                some: {
                  id: directTx.id,
                  orderStatus: { in: ['PENDING_PAYMENT', 'PAID_PENDING_MEETUP', 'PENDING_MEETUP', 'MEETING_STARTED', 'COMPLETED', 'MEETUP_CONFIRMED', 'COMPLETED_BY_SELLER'] },
                },
              },
            },
            {
              transactions: {
                none: {
                  id: { not: directTx.id },
                  orderStatus: { in: ['PENDING_PAYMENT', 'PAID_PENDING_MEETUP', 'PENDING_MEETUP', 'MEETING_STARTED', 'COMPLETED', 'MEETUP_CONFIRMED', 'COMPLETED_BY_SELLER'] },
                },
              },
            },
          ],
        },
        data: { status: 'SOLD' },
      });
    });

    it("forbids marking another seller's transaction", async () => {
      prisma.user.findUnique.mockResolvedValueOnce(seller);
      prisma.transaction.findUnique.mockResolvedValueOnce({ ...directTx, sellerId: 'someone_else' });

      await expect(service.markAsSold(seller.clerkUserId, directTx.id)).rejects.toThrow(ForbiddenException);
      expect(prisma.transaction.update).not.toHaveBeenCalled();
    });

    it('refuses to manually complete a STRIPE escrow transaction', async () => {
      prisma.user.findUnique.mockResolvedValueOnce(seller);
      prisma.transaction.findUnique.mockResolvedValueOnce({ ...directTx, paymentMethod: 'STRIPE' });

      await expect(service.markAsSold(seller.clerkUserId, directTx.id)).rejects.toThrow(BadRequestException);
      expect(prisma.transaction.update).not.toHaveBeenCalled();
    });

    it('throws NotFound when the transaction does not exist', async () => {
      prisma.user.findUnique.mockResolvedValueOnce(seller);
      prisma.transaction.findUnique.mockResolvedValueOnce(null);

      await expect(service.markAsSold(seller.clerkUserId, 'missing')).rejects.toThrow(NotFoundException);
    });

    it('marks the listing SOLD when mark-as-sold is retried after the order claim', async () => {
      prisma.user.findUnique.mockResolvedValueOnce(seller);
      prisma.transaction.findUnique
        .mockResolvedValueOnce({ ...directTx, orderStatus: 'COMPLETED_BY_SELLER' })
        .mockResolvedValueOnce({ ...directTx, orderStatus: 'COMPLETED_BY_SELLER' });
      prisma.transaction.updateMany.mockResolvedValueOnce({ count: 0 });

      await expect(service.markAsSold(seller.clerkUserId, directTx.id)).resolves.toEqual({ success: true });
      expect(prisma.listing.updateMany).toHaveBeenCalledWith({
        where: {
          id: directTx.listingId,
          status: 'RESERVED',
          AND: [
            {
              transactions: {
                some: {
                  id: directTx.id,
                  orderStatus: { in: ['PENDING_PAYMENT', 'PAID_PENDING_MEETUP', 'PENDING_MEETUP', 'MEETING_STARTED', 'COMPLETED', 'MEETUP_CONFIRMED', 'COMPLETED_BY_SELLER'] },
                },
              },
            },
            {
              transactions: {
                none: {
                  id: { not: directTx.id },
                  orderStatus: { in: ['PENDING_PAYMENT', 'PAID_PENDING_MEETUP', 'PENDING_MEETUP', 'MEETING_STARTED', 'COMPLETED', 'MEETUP_CONFIRMED', 'COMPLETED_BY_SELLER'] },
                },
              },
            },
          ],
        },
        data: { status: 'SOLD' },
      });
    });

    it('fails mark-as-sold when the listing SOLD write does not take', async () => {
      prisma.user.findUnique.mockResolvedValueOnce(seller);
      prisma.transaction.findUnique
        .mockResolvedValueOnce(directTx)
        .mockResolvedValueOnce({ ...directTx, orderStatus: 'COMPLETED_BY_SELLER' });
      prisma.listing.updateMany.mockResolvedValueOnce({ count: 0 });
      prisma.listing.findUnique.mockResolvedValueOnce({ id: directTx.listingId, status: 'RESERVED' });

      await expect(service.markAsSold(seller.clerkUserId, directTx.id))
        .rejects.toThrow('Could not mark the listing sold. Please try again.');
    });

    it('does not mark SOLD a listing a later checkout now owns', async () => {
      prisma.user.findUnique.mockResolvedValueOnce(seller);
      prisma.transaction.findUnique
        .mockResolvedValueOnce({ ...directTx, orderStatus: 'COMPLETED_BY_SELLER' })
        .mockResolvedValueOnce({ ...directTx, orderStatus: 'COMPLETED_BY_SELLER' });
      prisma.listing.updateMany.mockResolvedValueOnce({ count: 0 });
      prisma.listing.findUnique.mockResolvedValueOnce({ id: directTx.listingId, status: 'SOLD' });
      prisma.transaction.findFirst.mockResolvedValueOnce({ id: 'tx_later' });

      await expect(service.markAsSold(seller.clerkUserId, directTx.id))
        .rejects.toThrow('Could not mark the listing sold. Please try again.');
    });

    it('does not treat an unowned SOLD listing as this sale', async () => {
      prisma.user.findUnique.mockResolvedValueOnce(seller);
      prisma.transaction.findUnique
        .mockResolvedValueOnce({ ...directTx, orderStatus: 'COMPLETED_BY_SELLER' })
        .mockResolvedValueOnce({ ...directTx, orderStatus: 'COMPLETED_BY_SELLER' });
      prisma.listing.updateMany.mockResolvedValueOnce({ count: 0 });
      prisma.listing.findUnique.mockResolvedValueOnce({ id: directTx.listingId, status: 'SOLD' });
      prisma.transaction.findFirst.mockResolvedValueOnce(null);

      await expect(service.markAsSold(seller.clerkUserId, directTx.id))
        .rejects.toThrow('Could not mark the listing sold. Please try again.');
    });

    it('succeeds mark-as-sold when the listing is already SOLD', async () => {
      prisma.user.findUnique.mockResolvedValueOnce(seller);
      prisma.transaction.findUnique
        .mockResolvedValueOnce({ ...directTx, orderStatus: 'COMPLETED_BY_SELLER' })
        .mockResolvedValueOnce({ ...directTx, orderStatus: 'COMPLETED_BY_SELLER' })
        .mockResolvedValueOnce({ ...directTx, orderStatus: 'COMPLETED_BY_SELLER' });
      prisma.transaction.updateMany.mockResolvedValueOnce({ count: 0 });
      prisma.listing.updateMany.mockResolvedValueOnce({ count: 0 });
      prisma.listing.findUnique.mockResolvedValueOnce({ id: directTx.listingId, status: 'SOLD' });
      prisma.transaction.findFirst.mockResolvedValueOnce({ id: directTx.id });

      await expect(service.markAsSold(seller.clerkUserId, directTx.id)).resolves.toEqual({ success: true });
    });
  });

  describe('getActiveSellerTransactions', () => {
    it('should return active transactions for a seller', async () => {
      const clerkUserId = 'seller_123';
      const mockSeller = { id: 'seller_db_id' };
      const mockTransactions = [
        { id: '1', buyerId: 'buyer_db', meetupCode: '123456' },
        { id: '2', buyerId: 'buyer_db', meetupCode: '654321' },
      ];

      prisma.user.findUnique.mockResolvedValueOnce(mockSeller);
      prisma.transaction.findMany.mockResolvedValueOnce(mockTransactions);

      const result = await service.getActiveSellerTransactions(clerkUserId);

      expect(result).toEqual([{ id: '1', buyerId: 'buyer_db' }, { id: '2', buyerId: 'buyer_db' }]);
      expect(result[0]).not.toHaveProperty('meetupCode');
      expect(prisma.transaction.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: {
            sellerId: mockSeller.id,
            orderStatus: {
              in: ['PENDING_MEETUP', 'PAID_PENDING_MEETUP', 'MEETING_STARTED', 'MEETUP_CONFIRMED', 'COMPLETED_BY_SELLER']
            }
          }
        })
      );
    });
  });

  describe('meetup code visibility', () => {
    it('keeps the meetup code on the buyer purchase list', async () => {
      prisma.user.findUnique.mockResolvedValueOnce({ id: 'buyer_db' });
      prisma.transaction.findMany.mockResolvedValueOnce([
        { id: 'tx_1', buyerId: 'buyer_db', sellerId: 'seller_db', meetupCode: '123456' },
      ]);

      const result = await service.getActiveBuyerTransactions('buyer_clerk');

      expect(result[0].meetupCode).toBe('123456');
    });

    it('hides the meetup code from the seller on the shared active transaction', async () => {
      prisma.user.findUnique.mockResolvedValueOnce({ id: 'seller_db' });
      prisma.transaction.findFirst.mockResolvedValueOnce({
        id: 'tx_1',
        buyerId: 'buyer_db',
        sellerId: 'seller_db',
        meetupCode: '123456',
      });

      const result = await service.getActiveTransaction('seller_clerk', 'listing_1', 'buyer_db');

      expect(result).toEqual({ id: 'tx_1', buyerId: 'buyer_db', sellerId: 'seller_db' });
    });

    it('keeps the meetup code for the buyer on the shared active transaction', async () => {
      prisma.user.findUnique.mockResolvedValueOnce({ id: 'buyer_db' });
      prisma.transaction.findFirst.mockResolvedValueOnce({
        id: 'tx_1',
        buyerId: 'buyer_db',
        sellerId: 'seller_db',
        meetupCode: '123456',
      });

      const result = await service.getActiveTransaction('buyer_clerk', 'listing_1', 'seller_db');

      expect(result?.meetupCode).toBe('123456');
    });
  });

  describe('cancelReservation', () => {
    const buyer = { id: 'buyer_db', clerkUserId: 'buyer_clerk', name: 'Alex' };
    const heldTx = {
      id: 'tx_1',
      buyerId: buyer.id,
      sellerId: 'seller_db',
      listingId: 'listing_1',
      paymentMethod: 'STRIPE',
      paymentStatus: 'PAID_HELD',
      orderStatus: 'PAID_PENDING_MEETUP',
      stripePaymentIntentId: 'pi_1',
      listing: { title: 'Desk lamp' },
      buyer,
      seller: { id: 'seller_db' },
    };

    it('releases a held Stripe payment and relists the item', async () => {
      prisma.user.findUnique.mockResolvedValueOnce(buyer);
      prisma.transaction.findUnique
        .mockResolvedValueOnce(heldTx)
        .mockResolvedValueOnce({ ...heldTx, orderStatus: 'REFUNDED' })
        .mockResolvedValueOnce({ ...heldTx, orderStatus: 'REFUNDED', paymentStatus: 'UNPAID' })
        .mockResolvedValueOnce({ ...heldTx, orderStatus: 'REFUNDED', paymentStatus: 'UNPAID', meetupCode: null });
      paymentsService.releaseStripePayment.mockResolvedValueOnce({ released: true, refunded: false });

      const result = await service.cancelReservation(buyer.clerkUserId, heldTx.id);

      expect(paymentsService.closeOwnedCheckoutHold).toHaveBeenCalledWith(
        heldTx.id,
        heldTx.listingId,
        ['PENDING_PAYMENT', 'PENDING_MEETUP', 'PAID_PENDING_MEETUP', 'MEETING_STARTED'],
        { orderStatus: 'REFUNDED' },
      );
      expect(paymentsService.releaseStripePayment).toHaveBeenCalledWith(
        expect.objectContaining({ id: heldTx.id, stripePaymentIntentId: heldTx.stripePaymentIntentId }),
      );
      expect(prisma.transaction.update).toHaveBeenCalledWith({
        where: { id: heldTx.id },
        data: expect.objectContaining({ orderStatus: 'REFUNDED', paymentStatus: 'UNPAID', meetupCode: null }),
      });
      expect(paymentsService.retryClosedCheckoutStripeReleases).toHaveBeenCalledWith(heldTx.listingId, heldTx.id);
      expect(paymentsService.releaseListingIfUnowned).toHaveBeenCalledWith(heldTx.listingId);
      expect(result?.orderStatus).toBe('REFUNDED');
      expect(result?.paymentStatus).toBe('UNPAID');
    });

    it('cancels a direct reservation without calling Stripe', async () => {
      const directTx = { ...heldTx, paymentMethod: 'DIRECT', paymentStatus: 'UNPAID_EXTERNAL', orderStatus: 'PENDING_MEETUP', stripePaymentIntentId: null };
      prisma.user.findUnique.mockResolvedValueOnce(buyer);
      prisma.transaction.findUnique
        .mockResolvedValueOnce(directTx)
        .mockResolvedValueOnce({ ...directTx, orderStatus: 'CANCELLED' })
        .mockResolvedValueOnce({ ...directTx, orderStatus: 'CANCELLED' });

      await service.cancelReservation(buyer.clerkUserId, directTx.id);

      expect(paymentsService.releaseStripePayment).not.toHaveBeenCalled();
      expect(paymentsService.closeOwnedCheckoutHold).toHaveBeenCalledWith(
        directTx.id,
        directTx.listingId,
        ['PENDING_PAYMENT', 'PENDING_MEETUP', 'PAID_PENDING_MEETUP', 'MEETING_STARTED'],
        { orderStatus: 'CANCELLED' },
      );
      expect(prisma.transaction.update).toHaveBeenCalledWith({
        where: { id: directTx.id },
        data: expect.objectContaining({ orderStatus: 'CANCELLED' }),
      });
    });

    it('forbids a stranger from cancelling the reservation', async () => {
      prisma.user.findUnique.mockResolvedValueOnce({ id: 'other_db' });
      prisma.transaction.findUnique.mockResolvedValueOnce(heldTx);

      await expect(service.cancelReservation('other_clerk', heldTx.id)).rejects.toThrow(ForbiddenException);
      expect(paymentsService.releaseStripePayment).not.toHaveBeenCalled();
    });

    it('refuses to cancel a completed sale', async () => {
      prisma.user.findUnique.mockResolvedValueOnce(buyer);
      prisma.transaction.findUnique.mockResolvedValueOnce({ ...heldTx, orderStatus: 'COMPLETED' });

      await expect(service.cancelReservation(buyer.clerkUserId, heldTx.id))
        .rejects.toThrow('This reservation can no longer be cancelled.');
    });

    it('does not refund when the reservation was completed before cancel claimed it', async () => {
      prisma.user.findUnique.mockResolvedValueOnce(buyer);
      prisma.transaction.findUnique.mockResolvedValueOnce(heldTx);
      paymentsService.closeOwnedCheckoutHold.mockResolvedValueOnce(false);

      await expect(service.cancelReservation(buyer.clerkUserId, heldTx.id))
        .rejects.toThrow('This reservation can no longer be cancelled.');
      expect(paymentsService.releaseStripePayment).not.toHaveBeenCalled();
    });

    it('releases a PaymentIntent that was attached after cancel loaded a checkout with no intent id', async () => {
      const unpaidTx = {
        ...heldTx,
        paymentStatus: 'UNPAID',
        orderStatus: 'PENDING_PAYMENT',
        stripePaymentIntentId: null,
      };
      prisma.user.findUnique.mockResolvedValueOnce(buyer);
      prisma.transaction.findUnique
        .mockResolvedValueOnce(unpaidTx)
        .mockResolvedValueOnce({ ...unpaidTx, orderStatus: 'CANCELLED' })
        .mockResolvedValueOnce({ ...unpaidTx, orderStatus: 'CANCELLED', stripePaymentIntentId: 'pi_late' })
        .mockResolvedValueOnce({ ...unpaidTx, orderStatus: 'CANCELLED', stripePaymentIntentId: 'pi_late' })
        .mockResolvedValueOnce({ ...unpaidTx, orderStatus: 'CANCELLED', stripePaymentIntentId: 'pi_late' });

      await service.cancelReservation(buyer.clerkUserId, unpaidTx.id);

      expect(paymentsService.releaseStripePayment).toHaveBeenCalledWith(
        expect.objectContaining({ id: unpaidTx.id, stripePaymentIntentId: 'pi_late' }),
      );
    });

    it('does not restore a paid reservation when Stripe release fails after the refund claim', async () => {
      prisma.user.findUnique.mockResolvedValueOnce(buyer);
      prisma.transaction.findUnique
        .mockResolvedValueOnce(heldTx)
        .mockResolvedValueOnce({ ...heldTx, orderStatus: 'REFUNDED' });
      paymentsService.releaseStripePayment.mockRejectedValueOnce(new Error('stripe timeout'));

      await expect(service.cancelReservation(buyer.clerkUserId, heldTx.id)).rejects.toThrow('stripe timeout');
      expect(paymentsService.closeOwnedCheckoutHold).toHaveBeenCalledTimes(1);
      expect(paymentsService.closeOwnedCheckoutHold).toHaveBeenCalledWith(
        heldTx.id,
        heldTx.listingId,
        ['PENDING_PAYMENT', 'PENDING_MEETUP', 'PAID_PENDING_MEETUP', 'MEETING_STARTED'],
        { orderStatus: 'REFUNDED' },
      );
      expect(prisma.listing.updateMany).not.toHaveBeenCalled();
    });

    it('does not restore PENDING_PAYMENT when Stripe release fails after the cancel claim', async () => {
      const unpaidTx = { ...heldTx, paymentStatus: 'UNPAID', orderStatus: 'PENDING_PAYMENT' };
      prisma.user.findUnique.mockResolvedValueOnce(buyer);
      prisma.transaction.findUnique
        .mockResolvedValueOnce(unpaidTx)
        .mockResolvedValueOnce({ ...unpaidTx, orderStatus: 'CANCELLED' });
      paymentsService.releaseStripePayment.mockRejectedValueOnce(new Error('stripe timeout'));

      await expect(service.cancelReservation(buyer.clerkUserId, unpaidTx.id)).rejects.toThrow('stripe timeout');
      expect(paymentsService.closeOwnedCheckoutHold).toHaveBeenCalledTimes(1);
      expect(paymentsService.closeOwnedCheckoutHold).toHaveBeenCalledWith(
        unpaidTx.id,
        unpaidTx.listingId,
        ['PENDING_PAYMENT', 'PENDING_MEETUP', 'PAID_PENDING_MEETUP', 'MEETING_STARTED'],
        { orderStatus: 'CANCELLED' },
      );
      expect(prisma.listing.updateMany).not.toHaveBeenCalled();
    });

    it('relists the item when a refunded cancel is retried after Stripe already refunded', async () => {
      const refundedTx = { ...heldTx, orderStatus: 'REFUNDED' };
      prisma.user.findUnique.mockResolvedValueOnce(buyer);
      prisma.transaction.findUnique
        .mockResolvedValueOnce(refundedTx)
        .mockResolvedValueOnce(refundedTx)
        .mockResolvedValueOnce({ ...refundedTx, paymentStatus: 'UNPAID' })
        .mockResolvedValueOnce({ ...refundedTx, meetupCode: null });
      paymentsService.releaseStripePayment.mockResolvedValueOnce({ released: true, refunded: true });

      const result = await service.cancelReservation(buyer.clerkUserId, refundedTx.id);

      expect(prisma.transaction.updateMany).not.toHaveBeenCalled();
      expect(paymentsService.releaseStripePayment).toHaveBeenCalledWith(refundedTx);
      expect(prisma.transaction.update).toHaveBeenCalledWith({
        where: { id: refundedTx.id },
        data: expect.objectContaining({ orderStatus: 'REFUNDED', paymentStatus: 'UNPAID' }),
      });
      expect(paymentsService.retryClosedCheckoutStripeReleases).toHaveBeenCalledWith(refundedTx.listingId, refundedTx.id);
      expect(paymentsService.releaseListingIfUnowned).toHaveBeenCalledWith(refundedTx.listingId);
      expect(result?.orderStatus).toBe('REFUNDED');
    });

    it('relists the item when cancel is retried after the order claim', async () => {
      const cancelledTx = { ...heldTx, paymentStatus: 'UNPAID', orderStatus: 'CANCELLED' };
      prisma.user.findUnique.mockResolvedValueOnce(buyer);
      prisma.transaction.findUnique
        .mockResolvedValueOnce(cancelledTx)
        .mockResolvedValueOnce(cancelledTx)
        .mockResolvedValueOnce(cancelledTx)
        .mockResolvedValueOnce({ ...cancelledTx, meetupCode: null });

      await service.cancelReservation(buyer.clerkUserId, cancelledTx.id);

      expect(paymentsService.releaseListingIfUnowned).toHaveBeenCalledWith(cancelledTx.listingId);
    });

    it('does not relist when a later completed sale still occupies the listing', async () => {
      const cancelledTx = { ...heldTx, paymentStatus: 'UNPAID', orderStatus: 'CANCELLED' };
      prisma.user.findUnique.mockResolvedValueOnce(buyer);
      prisma.transaction.findUnique
        .mockResolvedValueOnce(cancelledTx)
        .mockResolvedValueOnce(cancelledTx)
        .mockResolvedValueOnce(cancelledTx)
        .mockResolvedValueOnce({ ...cancelledTx, meetupCode: null });
      paymentsService.releaseListingIfUnowned.mockResolvedValueOnce({ count: 0 });

      await service.cancelReservation(buyer.clerkUserId, cancelledTx.id);

      expect(paymentsService.releaseListingIfUnowned).toHaveBeenCalledWith(cancelledTx.listingId);
    });

    it('retries an earlier closed checkout Stripe release when cancel is retried', async () => {
      const cancelledTx = { ...heldTx, paymentStatus: 'UNPAID', orderStatus: 'CANCELLED' };
      prisma.user.findUnique.mockResolvedValueOnce(buyer);
      prisma.transaction.findUnique
        .mockResolvedValueOnce(cancelledTx)
        .mockResolvedValueOnce(cancelledTx)
        .mockResolvedValueOnce(cancelledTx)
        .mockResolvedValueOnce({ ...cancelledTx, meetupCode: null });

      await service.cancelReservation(buyer.clerkUserId, cancelledTx.id);

      expect(paymentsService.retryClosedCheckoutStripeReleases).toHaveBeenCalledWith(cancelledTx.listingId, cancelledTx.id);
      expect(paymentsService.releaseListingIfUnowned).toHaveBeenCalledWith(cancelledTx.listingId);
    });

    it('does not relist when a later checkout already holds the listing', async () => {
      const cancelledTx = { ...heldTx, paymentStatus: 'UNPAID', orderStatus: 'CANCELLED' };
      prisma.user.findUnique.mockResolvedValueOnce(buyer);
      prisma.transaction.findUnique
        .mockResolvedValueOnce(cancelledTx)
        .mockResolvedValueOnce(cancelledTx)
        .mockResolvedValueOnce(cancelledTx)
        .mockResolvedValueOnce({ ...cancelledTx, meetupCode: null });
      paymentsService.releaseListingIfUnowned.mockResolvedValueOnce({ count: 0 });

      await service.cancelReservation(buyer.clerkUserId, cancelledTx.id);

      expect(paymentsService.releaseListingIfUnowned).toHaveBeenCalledWith(cancelledTx.listingId);
    });

    it('refunds and clears PAID_HELD when authorization lands after cancel loaded an unpaid checkout', async () => {
      const unpaidTx = {
        ...heldTx,
        paymentStatus: 'UNPAID',
        orderStatus: 'PENDING_PAYMENT',
      };
      const authorizedAfterLoad = {
        ...unpaidTx,
        paymentStatus: 'PAID_HELD',
        orderStatus: 'CANCELLED',
      };
      prisma.user.findUnique.mockResolvedValueOnce(buyer);
      prisma.transaction.findUnique
        .mockResolvedValueOnce(unpaidTx)
        .mockResolvedValueOnce(authorizedAfterLoad)
        .mockResolvedValueOnce(authorizedAfterLoad)
        .mockResolvedValueOnce({ ...authorizedAfterLoad, orderStatus: 'REFUNDED', paymentStatus: 'UNPAID', meetupCode: null });
      paymentsService.releaseStripePayment.mockResolvedValueOnce({ released: true, refunded: false });

      const result = await service.cancelReservation(buyer.clerkUserId, unpaidTx.id);

      expect(paymentsService.closeOwnedCheckoutHold).toHaveBeenCalledWith(
        unpaidTx.id,
        unpaidTx.listingId,
        ['PENDING_PAYMENT', 'PENDING_MEETUP', 'PAID_PENDING_MEETUP', 'MEETING_STARTED'],
        { orderStatus: 'CANCELLED' },
      );
      expect(paymentsService.releaseStripePayment).toHaveBeenCalledWith(
        expect.objectContaining({ id: unpaidTx.id, paymentStatus: 'PAID_HELD', stripePaymentIntentId: unpaidTx.stripePaymentIntentId }),
      );
      expect(prisma.transaction.update).toHaveBeenCalledWith({
        where: { id: unpaidTx.id },
        data: expect.objectContaining({ orderStatus: 'REFUNDED', paymentStatus: 'UNPAID', meetupCode: null }),
      });
      expect(result?.orderStatus).toBe('REFUNDED');
      expect(result?.paymentStatus).toBe('UNPAID');
    });
  });

  describe('meetup schedule', () => {
    const liveStatuses = ['PENDING_MEETUP', 'PAID_PENDING_MEETUP', 'MEETING_STARTED', 'MEETUP_CONFIRMED'];
    const closedTx = {
      id: 'tx_closed',
      buyerId: 'buyer_db',
      sellerId: 'seller_db',
      orderStatus: 'CANCELLED',
      meetupStatus: 'PROPOSED',
      meetupCode: '123456',
      meetupLocation: 'Library',
      meetupTime: new Date('2026-12-24T18:00:00.000Z'),
      buyer: { clerkUserId: 'buyer_clerk' },
      seller: { clerkUserId: 'seller_clerk' },
    };

    it('rejects proposeMeetup after the reservation is closed', async () => {
      prisma.user.findUnique.mockResolvedValueOnce({ id: 'seller_db', clerkUserId: 'seller_clerk' });
      prisma.transaction.findUnique.mockResolvedValueOnce(closedTx);

      await expect(
        service.proposeMeetup('seller_clerk', closedTx.id, 'Student Center', new Date('2026-12-25T18:00:00.000Z')),
      ).rejects.toBeInstanceOf(BadRequestException);

      expect(prisma.transaction.updateMany).not.toHaveBeenCalled();
      expect(chatGateway.sendMeetupUpdate).not.toHaveBeenCalled();
    });

    it('does not propose a meetup when a concurrent cancel closes the reservation', async () => {
      prisma.user.findUnique.mockResolvedValueOnce({ id: 'seller_db', clerkUserId: 'seller_clerk' });
      prisma.transaction.findUnique.mockResolvedValueOnce({ ...closedTx, orderStatus: 'PAID_PENDING_MEETUP' });
      prisma.transaction.updateMany.mockResolvedValueOnce({ count: 0 });

      await expect(
        service.proposeMeetup('seller_clerk', closedTx.id, 'Student Center', new Date('2026-12-25T18:00:00.000Z')),
      ).rejects.toBeInstanceOf(BadRequestException);

      expect(prisma.transaction.updateMany).toHaveBeenCalledWith({
        where: {
          id: closedTx.id,
          sellerId: 'seller_db',
          orderStatus: { in: liveStatuses },
        },
        data: {
          meetupLocation: 'Student Center',
          meetupTime: new Date('2026-12-25T18:00:00.000Z'),
          meetupStatus: 'PROPOSED',
        },
      });
      expect(chatGateway.sendMeetupUpdate).not.toHaveBeenCalled();
    });

    it('proposes a meetup on a live reservation and hides meetupCode from the seller', async () => {
      const liveTx = { ...closedTx, orderStatus: 'PAID_PENDING_MEETUP', meetupStatus: 'NONE' };
      prisma.user.findUnique.mockResolvedValueOnce({ id: 'seller_db', clerkUserId: 'seller_clerk' });
      prisma.transaction.findUnique
        .mockResolvedValueOnce(liveTx)
        .mockResolvedValueOnce({ ...liveTx, meetupLocation: 'Student Center', meetupStatus: 'PROPOSED' });

      const result = await service.proposeMeetup(
        'seller_clerk',
        liveTx.id,
        'Student Center',
        new Date('2026-12-25T18:00:00.000Z'),
      );

      expect(chatGateway.sendMeetupUpdate).toHaveBeenCalledWith('buyer_clerk', expect.objectContaining({
        type: 'PROPOSED',
        transactionId: liveTx.id,
        location: 'Student Center',
      }));
      expect(notificationsService.createNotification).toHaveBeenCalledWith(expect.objectContaining({
        userId: liveTx.buyerId,
        type: 'PURCHASE',
        title: 'Meetup proposed',
        linkUrl: '/purchase-history',
      }));
      expect(result).not.toHaveProperty('meetupCode');
    });

    it('rejects acceptMeetup after the reservation is closed', async () => {
      prisma.user.findUnique.mockResolvedValueOnce({ id: 'buyer_db', clerkUserId: 'buyer_clerk' });
      prisma.transaction.findUnique.mockResolvedValueOnce(closedTx);

      await expect(service.acceptMeetup('buyer_clerk', closedTx.id)).rejects.toBeInstanceOf(BadRequestException);

      expect(prisma.transaction.updateMany).not.toHaveBeenCalled();
      expect(chatGateway.sendMeetupUpdate).not.toHaveBeenCalled();
    });

    it('does not accept a meetup when a concurrent cancel closes the reservation', async () => {
      prisma.user.findUnique.mockResolvedValueOnce({ id: 'buyer_db', clerkUserId: 'buyer_clerk' });
      prisma.transaction.findUnique.mockResolvedValueOnce({ ...closedTx, orderStatus: 'MEETING_STARTED' });
      prisma.transaction.updateMany.mockResolvedValueOnce({ count: 0 });

      await expect(service.acceptMeetup('buyer_clerk', closedTx.id)).rejects.toBeInstanceOf(BadRequestException);

      expect(prisma.transaction.updateMany).toHaveBeenCalledWith({
        where: {
          id: closedTx.id,
          buyerId: 'buyer_db',
          meetupStatus: 'PROPOSED',
          orderStatus: { in: liveStatuses },
        },
        data: { meetupStatus: 'ACCEPTED' },
      });
      expect(chatGateway.sendMeetupUpdate).not.toHaveBeenCalled();
    });

    it('accepts a live proposed meetup and returns meetupCode to the buyer', async () => {
      const liveTx = { ...closedTx, orderStatus: 'MEETING_STARTED' };
      prisma.user.findUnique.mockResolvedValueOnce({ id: 'buyer_db', clerkUserId: 'buyer_clerk' });
      prisma.transaction.findUnique
        .mockResolvedValueOnce(liveTx)
        .mockResolvedValueOnce({ ...liveTx, meetupStatus: 'ACCEPTED' });

      const result = await service.acceptMeetup('buyer_clerk', liveTx.id);

      expect(chatGateway.sendMeetupUpdate).toHaveBeenCalledWith('seller_clerk', {
        type: 'ACCEPTED',
        transactionId: liveTx.id,
      });
      expect(notificationsService.createNotification).toHaveBeenCalledWith(expect.objectContaining({
        userId: liveTx.sellerId,
        type: 'PURCHASE',
        title: 'Meetup accepted',
        linkUrl: '/purchase-history',
      }));
      expect(result?.meetupCode).toBe('123456');
      expect(result?.meetupStatus).toBe('ACCEPTED');
    });

    it.each(['COMPLETED', 'CANCELLED', 'REFUNDED', 'EXPIRED'])(
      'rejects cancelMeetup on a %s reservation',
      async (orderStatus) => {
        prisma.user.findUnique.mockResolvedValueOnce({ id: 'buyer_db', clerkUserId: 'buyer_clerk' });
        prisma.transaction.findUnique.mockResolvedValueOnce({ ...closedTx, orderStatus });

        await expect(service.cancelMeetup('buyer_clerk', closedTx.id)).rejects.toBeInstanceOf(BadRequestException);

        expect(prisma.transaction.updateMany).not.toHaveBeenCalled();
        expect(chatGateway.sendMeetupUpdate).not.toHaveBeenCalled();
      },
    );

    it('does not cancel meetup fields when a concurrent close wins the write', async () => {
      prisma.user.findUnique.mockResolvedValueOnce({ id: 'seller_db', clerkUserId: 'seller_clerk' });
      prisma.transaction.findUnique.mockResolvedValueOnce({ ...closedTx, orderStatus: 'PENDING_MEETUP' });
      prisma.transaction.updateMany.mockResolvedValueOnce({ count: 0 });

      await expect(service.cancelMeetup('seller_clerk', closedTx.id)).rejects.toBeInstanceOf(BadRequestException);

      expect(prisma.transaction.updateMany).toHaveBeenCalledWith({
        where: {
          id: closedTx.id,
          orderStatus: { in: liveStatuses },
        },
        data: {
          meetupLocation: null,
          meetupTime: null,
          meetupStatus: 'CANCELLED',
        },
      });
      expect(chatGateway.sendMeetupUpdate).not.toHaveBeenCalled();
    });

    it('cancels meetup fields on a live reservation and hides meetupCode from the seller', async () => {
      const liveTx = { ...closedTx, orderStatus: 'MEETUP_CONFIRMED' };
      prisma.user.findUnique.mockResolvedValueOnce({ id: 'seller_db', clerkUserId: 'seller_clerk' });
      prisma.transaction.findUnique
        .mockResolvedValueOnce(liveTx)
        .mockResolvedValueOnce({
          ...liveTx,
          meetupLocation: null,
          meetupTime: null,
          meetupStatus: 'CANCELLED',
        });

      const result = await service.cancelMeetup('seller_clerk', liveTx.id);

      expect(chatGateway.sendMeetupUpdate).toHaveBeenCalledWith('buyer_clerk', {
        type: 'CANCELLED',
        transactionId: liveTx.id,
      });
      expect(notificationsService.createNotification).toHaveBeenCalledWith(expect.objectContaining({
        userId: liveTx.buyerId,
        type: 'PURCHASE',
        title: 'Meetup cancelled',
        linkUrl: '/purchase-history',
      }));
      expect(result).not.toHaveProperty('meetupCode');
    });
  });

  describe('getPurchaseHistory', () => {
    it('includes refunded reservations in purchase history', async () => {
      prisma.user.findUnique.mockResolvedValueOnce({ id: 'buyer_db' });
      prisma.transaction.findMany.mockResolvedValueOnce([
        { id: 'tx_refunded', buyerId: 'buyer_db', sellerId: 'seller_db', orderStatus: 'REFUNDED', meetupCode: null },
      ]);

      const result = await service.getPurchaseHistory('buyer_clerk');

      expect(prisma.transaction.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            orderStatus: expect.objectContaining({
              in: expect.arrayContaining(['REFUNDED']),
            }),
          }),
        }),
      );
      expect(result.buying).toEqual([
        expect.objectContaining({ id: 'tx_refunded', orderStatus: 'REFUNDED' }),
      ]);
    });
  });
});
