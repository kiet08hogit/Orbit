import { Test, TestingModule } from '@nestjs/testing';
import { ListingsService } from './listings.service';
import { PrismaService } from '../../database/prisma.service';
import { StorageService } from '../storage/storage.service';
import { AiService } from '../ai/ai.service';
import { ChatGateway } from '../chat/chat.gateway';
import { CACHE_MANAGER } from '@nestjs/cache-manager';
import { ConflictException, ForbiddenException, NotFoundException } from '@nestjs/common';
import { InteractionType, ListingStatus, ListingCategory } from '@prisma/client';
import { UsersService } from '../users/users.service';

describe('ListingsService', () => {
  let service: ListingsService;
  let prisma: any;
  let storageService: any;
  let aiService: any;
  let chatGateway: any;
  let cache: { clear: jest.Mock };
  let usersService: { syncUser: jest.Mock };

  beforeEach(async () => {
    const mockPrisma = {
      user: {
        findUnique: jest.fn(),
        create: jest.fn(),
      },
      listing: {
        create: jest.fn(),
        findMany: jest.fn(),
        findUnique: jest.fn(),
        update: jest.fn(),
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
        delete: jest.fn(),
      },
      transaction: {
        findFirst: jest.fn(),
      },
      listingImage: {
        create: jest.fn(),
        findMany: jest.fn(),
        deleteMany: jest.fn(),
      },
      interaction: {
        upsert: jest.fn(),
        count: jest.fn(),
        findMany: jest.fn(),
      },
      $executeRaw: jest.fn(),
      $queryRaw: jest.fn(),
    };

    const mockStorageService = {
      saveFile: jest.fn(),
      deleteFile: jest.fn(),
    };

    const mockAiService = {
      generateEmbedding: jest.fn(),
    };

    const mockChatGateway = {
      server: {
        to: jest.fn().mockReturnThis(),
        emit: jest.fn(),
      },
    };

    cache = { clear: jest.fn() };
    usersService = { syncUser: jest.fn() };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        ListingsService,
        { provide: PrismaService, useValue: mockPrisma },
        { provide: StorageService, useValue: mockStorageService },
        { provide: AiService, useValue: mockAiService },
        { provide: ChatGateway, useValue: mockChatGateway },
        { provide: CACHE_MANAGER, useValue: cache },
        { provide: UsersService, useValue: usersService },
      ],
    }).compile();

    service = module.get<ListingsService>(ListingsService);
    prisma = module.get(PrismaService);
    storageService = module.get(StorageService);
    aiService = module.get(AiService);
    chatGateway = module.get(ChatGateway);
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  describe('create', () => {
    it('should create a listing and its images, and save AI embedding', async () => {
      const clerkUserId = 'user_123';
      const email = 'test@test.com';
      const createDto: any = {
        title: 'MacBook Pro',
        description: 'M1 chip',
        price: 1000,
        category: ListingCategory.OTHER,
      };
      const files = [{ buffer: Buffer.from('test') }];
      const mockUser = { id: 'db_user_123', clerkUserId };
      const mockListing = { id: 'listing_123', ...createDto, sellerId: mockUser.id };

      usersService.syncUser.mockResolvedValueOnce(mockUser);
      prisma.listing.create.mockResolvedValueOnce(mockListing);
      aiService.generateEmbedding.mockResolvedValueOnce([0.1, 0.2, 0.3]);
      storageService.saveFile.mockResolvedValueOnce('/uploads/img.jpg');

      const result = await service.create(clerkUserId, email, createDto, files);

      expect(result).toEqual(mockListing);
      expect(prisma.listing.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          title: 'MacBook Pro',
          price: 1000,
          status: ListingStatus.ACTIVE,
          sellerId: mockUser.id,
          images: {
            create: [{ url: '/uploads/img.jpg' }]
          }
        })
      });
      expect(aiService.generateEmbedding).toHaveBeenCalled();
      expect(prisma.$executeRaw).toHaveBeenCalled();
      expect(storageService.saveFile).toHaveBeenCalledWith(files[0]);
      expect(cache.clear).toHaveBeenCalled();
    });

    it('refuses a reused email instead of creating a seller row', async () => {
      usersService.syncUser.mockRejectedValueOnce(
        new ConflictException('This email is already associated with an existing Orbit account.'),
      );

      await expect(
        service.create('new-supabase-uuid', 'alex@uic.edu', {
          title: 'Lamp',
          description: 'Warm light',
          price: 20,
          category: ListingCategory.OTHER,
        } as any),
      ).rejects.toThrow(ConflictException);

      expect(usersService.syncUser).toHaveBeenCalledWith('new-supabase-uuid', 'alex@uic.edu');
      expect(prisma.user.create).not.toHaveBeenCalled();
      expect(prisma.listing.create).not.toHaveBeenCalled();
    });
  });

  describe('listing cache', () => {
    it('clears cached listing entries after an update', async () => {
      prisma.user.findUnique.mockResolvedValue({ id: 'db_user_123' });
      prisma.listing.findUnique.mockResolvedValue({
        id: 'listing_123',
        sellerId: 'db_user_123',
        title: 'Old lamp',
        description: 'Warm light',
        status: ListingStatus.ACTIVE,
      });
      prisma.listing.update.mockResolvedValue({
        id: 'listing_123',
        title: 'Lamp',
        description: 'Warm light',
      });
      aiService.generateEmbedding.mockResolvedValue([0.1, 0.2]);

      await service.updateListing('user_123', 'listing_123', { title: 'Lamp' });

      expect(cache.clear).toHaveBeenCalled();
    });

    it('clears cached listing entries after a delete', async () => {
      prisma.user.findUnique.mockResolvedValue({ id: 'db_user_123' });
      prisma.listing.findUnique.mockResolvedValue({ id: 'listing_123', sellerId: 'db_user_123' });
      prisma.listingImage.findMany.mockResolvedValue([]);
      prisma.listingImage.deleteMany.mockResolvedValue({ count: 0 });
      prisma.listing.delete.mockResolvedValue({ id: 'listing_123' });

      await service.deleteListing('user_123', 'listing_123');

      expect(cache.clear).toHaveBeenCalled();
    });
  });

  describe('backfillEmbeddings', () => {
    it('re-embeds listings that already have embeddings', async () => {
      prisma.$queryRaw.mockImplementation(async (strings: TemplateStringsArray) => {
        const sql = strings.join('');
        if (sql.includes('embedding IS NULL')) {
          return [];
        }
        return [{ id: 'listing_123', title: 'Lamp', description: 'Warm light' }];
      });
      aiService.generateEmbedding.mockResolvedValue(Array(768).fill(0.1));
      prisma.$executeRaw.mockResolvedValue(1);

      const result = await service.backfillEmbeddings();

      expect(aiService.generateEmbedding).toHaveBeenCalledWith('Lamp. Warm light');
      expect(prisma.$executeRaw).toHaveBeenCalled();
      expect(result).toEqual({ message: 'Backfilled 1 out of 1 listings' });
    });
  });

  describe('getSwipeFeed', () => {
    it('should return active listings excluding user own items and previously interacted items', async () => {
      const clerkUserId = 'user_123';
      const mockUser = { id: 'db_user_123' };
      const mockFeed = [{ id: 'listing_1' }, { id: 'listing_2' }];

      prisma.user.findUnique.mockResolvedValueOnce(mockUser);
      prisma.listing.findMany.mockResolvedValueOnce(mockFeed);

      const result = await service.getSwipeFeed(clerkUserId, 10);

      expect(result).toEqual(mockFeed);
      expect(prisma.listing.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: {
            status: 'ACTIVE',
            sellerId: { not: mockUser.id },
            interactions: { none: { userId: mockUser.id } }
          },
          take: 10,
        })
      );
    });

    it('should throw NotFoundException if user not found', async () => {
      prisma.user.findUnique.mockResolvedValueOnce(null);
      await expect(service.getSwipeFeed('invalid_user', 10)).rejects.toThrow(NotFoundException);
    });
  });

  describe('recordSwipe', () => {
    it('should upsert interaction and emit websocket event for wishlist update', async () => {
      const clerkUserId = 'user_123';
      const listingId = 'listing_abc';
      const type = InteractionType.LIKE;
      const mockUser = { id: 'db_user_123', clerkUserId };
      const mockInteraction = { id: 'int_1', userId: mockUser.id, listingId, type };

      prisma.user.findUnique.mockResolvedValueOnce(mockUser);
      prisma.interaction.upsert.mockResolvedValueOnce(mockInteraction);

      const result = await service.recordSwipe(clerkUserId, listingId, type);

      expect(result).toEqual(mockInteraction);
      expect(prisma.interaction.upsert).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { userId_listingId: { userId: mockUser.id, listingId } },
          update: { type },
          create: { userId: mockUser.id, listingId, type }
        })
      );
      expect(chatGateway.server.to).toHaveBeenCalledWith(clerkUserId);
      expect(chatGateway.server.to().emit).toHaveBeenCalledWith('update_wishlist_count');
    });
  });

  describe('deleteListing', () => {
    it('does not delete photos when the caller does not own the listing', async () => {
      prisma.user.findUnique.mockResolvedValueOnce({ id: 'attacker' });
      prisma.listing.findUnique.mockResolvedValueOnce({ id: 'listing_1', sellerId: 'owner' });

      await expect(service.deleteListing('attacker_clerk', 'listing_1')).rejects.toThrow(ForbiddenException);

      expect(storageService.deleteFile).not.toHaveBeenCalled();
      expect(prisma.listingImage.deleteMany).not.toHaveBeenCalled();
      expect(prisma.listing.delete).not.toHaveBeenCalled();
    });

    it('deletes photos only after confirming the caller owns the listing', async () => {
      prisma.user.findUnique.mockResolvedValueOnce({ id: 'owner' });
      prisma.listing.findUnique.mockResolvedValueOnce({ id: 'listing_1', sellerId: 'owner' });
      prisma.listingImage.findMany.mockResolvedValueOnce([{ url: 'https://bucket.s3.us-east-1.amazonaws.com/a.png' }]);
      prisma.listing.delete.mockResolvedValueOnce({ id: 'listing_1' });

      await service.deleteListing('owner_clerk', 'listing_1');

      expect(storageService.deleteFile).toHaveBeenCalledWith('https://bucket.s3.us-east-1.amazonaws.com/a.png');
      expect(prisma.listing.delete).toHaveBeenCalledWith({ where: { id: 'listing_1', sellerId: 'owner' } });
      expect(cache.clear).toHaveBeenCalled();
    });
  });

  describe('findById', () => {
    it('asks only for public seller fields', async () => {
      prisma.listing.findUnique.mockResolvedValueOnce({ id: 'listing_1' });

      await service.findById('listing_1');

      const seller = prisma.listing.findUnique.mock.calls[0][0].include.seller;
      expect(seller).toEqual({
        select: {
          id: true,
          clerkUserId: true,
          name: true,
          username: true,
          email: true,
          avatarUrl: true,
          university: true,
          major: true,
          isEduVerified: true,
        },
      });
    });
  });

  describe('updateListing', () => {
    it('keeps a held listing status when the seller saves ACTIVE during an open checkout', async () => {
      prisma.user.findUnique.mockResolvedValueOnce({ id: 'seller_db' });
      prisma.listing.findUnique
        .mockResolvedValueOnce({
          id: 'listing_1',
          sellerId: 'seller_db',
          status: ListingStatus.PENDING_PAYMENT,
          title: 'Desk lamp',
          description: 'Works',
        })
        .mockResolvedValueOnce({
          id: 'listing_1',
          status: ListingStatus.PENDING_PAYMENT,
          title: 'Desk lamp',
          description: 'Works',
        });
      prisma.transaction.findFirst.mockResolvedValueOnce({ id: 'tx_open' });
      prisma.listing.update.mockResolvedValueOnce({
        id: 'listing_1',
        status: ListingStatus.PENDING_PAYMENT,
        title: 'Desk lamp',
        description: 'Works',
      });

      await service.updateListing('seller_clerk', 'listing_1', {
        title: 'Desk lamp',
        status: ListingStatus.ACTIVE,
      });

      expect(prisma.listing.update).toHaveBeenCalledWith({
        where: { id: 'listing_1', sellerId: 'seller_db' },
        data: expect.objectContaining({
          title: 'Desk lamp',
        }),
      });
      expect(prisma.listing.updateMany).not.toHaveBeenCalled();
    });

    it('lets the seller set ACTIVE when no checkout holds the listing', async () => {
      prisma.user.findUnique.mockResolvedValueOnce({ id: 'seller_db' });
      prisma.listing.findUnique
        .mockResolvedValueOnce({
          id: 'listing_1',
          sellerId: 'seller_db',
          status: ListingStatus.RESERVED,
          title: 'Desk lamp',
          description: 'Works',
        })
        .mockResolvedValueOnce({
          id: 'listing_1',
          status: ListingStatus.ACTIVE,
          title: 'Desk lamp',
          description: 'Works',
        });
      prisma.transaction.findFirst.mockResolvedValueOnce(null);
      prisma.listing.update.mockResolvedValueOnce({
        id: 'listing_1',
        status: ListingStatus.RESERVED,
        title: 'Desk lamp',
        description: 'Works',
      });

      await service.updateListing('seller_clerk', 'listing_1', {
        status: ListingStatus.ACTIVE,
      });

      expect(prisma.listing.updateMany).toHaveBeenCalledWith({
        where: expect.objectContaining({
          id: 'listing_1',
          sellerId: 'seller_db',
          status: ListingStatus.RESERVED,
        }),
        data: { status: ListingStatus.ACTIVE },
      });
    });

    it('does not write a hold status onto an active listing with no open checkout', async () => {
      prisma.user.findUnique.mockResolvedValueOnce({ id: 'seller_db' });
      prisma.listing.findUnique
        .mockResolvedValueOnce({
          id: 'listing_1',
          sellerId: 'seller_db',
          status: ListingStatus.ACTIVE,
          title: 'Desk lamp',
          description: 'Works',
        })
        .mockResolvedValueOnce({
          id: 'listing_1',
          status: ListingStatus.ACTIVE,
          title: 'Desk lamp',
          description: 'Works',
        });
      prisma.transaction.findFirst.mockResolvedValueOnce(null);
      prisma.listing.update.mockResolvedValueOnce({
        id: 'listing_1',
        status: ListingStatus.ACTIVE,
        title: 'Desk lamp',
        description: 'Works',
      });

      await service.updateListing('seller_clerk', 'listing_1', {
        status: ListingStatus.PENDING_PAYMENT,
      });

      expect(prisma.listing.updateMany).not.toHaveBeenCalled();
      expect(prisma.listing.update).toHaveBeenCalledWith({
        where: { id: 'listing_1', sellerId: 'seller_db' },
        data: expect.not.objectContaining({ status: ListingStatus.PENDING_PAYMENT }),
      });
    });

    it('does not rewrite a hold status after the listing has already returned to active', async () => {
      prisma.user.findUnique.mockResolvedValueOnce({ id: 'seller_db' });
      prisma.listing.findUnique
        .mockResolvedValueOnce({
          id: 'listing_1',
          sellerId: 'seller_db',
          status: ListingStatus.PENDING_PAYMENT,
          title: 'Desk lamp',
          description: 'Works',
        })
        .mockResolvedValueOnce({
          id: 'listing_1',
          status: ListingStatus.ACTIVE,
          title: 'Desk lamp',
          description: 'Works',
        });
      prisma.transaction.findFirst.mockResolvedValueOnce({ id: 'tx_open' });
      prisma.listing.update.mockResolvedValueOnce({
        id: 'listing_1',
        status: ListingStatus.PENDING_PAYMENT,
        title: 'Desk lamp',
        description: 'Works',
      });
      prisma.listing.updateMany.mockResolvedValueOnce({ count: 0 });

      await service.updateListing('seller_clerk', 'listing_1', {
        status: ListingStatus.ACTIVE,
      });

      expect(prisma.listing.updateMany).not.toHaveBeenCalled();
      expect(prisma.listing.update).not.toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ status: ListingStatus.PENDING_PAYMENT }),
        }),
      );
    });

    it('does not write a stale PENDING_PAYMENT status over a paid RESERVED listing', async () => {
      prisma.user.findUnique.mockResolvedValueOnce({ id: 'seller_db' });
      prisma.listing.findUnique
        .mockResolvedValueOnce({
          id: 'listing_1',
          sellerId: 'seller_db',
          status: ListingStatus.PENDING_PAYMENT,
          title: 'Desk lamp',
          description: 'Works',
        })
        .mockResolvedValueOnce({
          id: 'listing_1',
          status: ListingStatus.RESERVED,
          title: 'Desk lamp',
          description: 'Works',
        });
      prisma.transaction.findFirst.mockResolvedValueOnce({ id: 'tx_open' });
      prisma.listing.update.mockResolvedValueOnce({
        id: 'listing_1',
        status: ListingStatus.RESERVED,
        title: 'Desk lamp',
        description: 'Works',
      });

      await service.updateListing('seller_clerk', 'listing_1', {
        status: ListingStatus.PENDING_PAYMENT,
      });

      expect(prisma.listing.updateMany).not.toHaveBeenCalled();
    });

    it('saves RESERVED on an active listing when no checkout is open', async () => {
      prisma.user.findUnique.mockResolvedValueOnce({ id: 'seller_db' });
      prisma.listing.findUnique
        .mockResolvedValueOnce({
          id: 'listing_1',
          sellerId: 'seller_db',
          status: ListingStatus.ACTIVE,
          title: 'Desk lamp',
          description: 'Works',
        })
        .mockResolvedValueOnce({
          id: 'listing_1',
          status: ListingStatus.RESERVED,
          title: 'Desk lamp',
          description: 'Works',
        });
      prisma.transaction.findFirst.mockResolvedValueOnce(null);
      prisma.listing.update.mockResolvedValueOnce({
        id: 'listing_1',
        status: ListingStatus.ACTIVE,
        title: 'Desk lamp',
        description: 'Works',
      });

      const result = await service.updateListing('seller_clerk', 'listing_1', {
        status: ListingStatus.RESERVED,
      });

      expect(prisma.listing.updateMany).toHaveBeenCalledWith({
        where: expect.objectContaining({
          id: 'listing_1',
          sellerId: 'seller_db',
          status: ListingStatus.ACTIVE,
        }),
        data: { status: ListingStatus.RESERVED },
      });
      expect(result).toEqual(expect.objectContaining({ status: ListingStatus.RESERVED }));
    });

    it('does not release a held checkout when the seller saves ACTIVE', async () => {
      prisma.user.findUnique.mockResolvedValueOnce({ id: 'seller_db' });
      prisma.listing.findUnique
        .mockResolvedValueOnce({
          id: 'listing_1',
          sellerId: 'seller_db',
          status: ListingStatus.RESERVED,
          title: 'Desk lamp',
          description: 'Works',
        })
        .mockResolvedValueOnce({
          id: 'listing_1',
          status: ListingStatus.RESERVED,
          title: 'Desk lamp',
          description: 'Works',
        });
      prisma.transaction.findFirst.mockResolvedValueOnce({ id: 'tx_open' });
      prisma.listing.update.mockResolvedValueOnce({
        id: 'listing_1',
        status: ListingStatus.RESERVED,
        title: 'Desk lamp',
        description: 'Works',
      });

      await service.updateListing('seller_clerk', 'listing_1', {
        title: 'Desk lamp',
        status: ListingStatus.ACTIVE,
      });

      expect(prisma.listing.updateMany).not.toHaveBeenCalled();
    });

    it('does not release a pending-payment hold before the checkout row is visible', async () => {
      prisma.user.findUnique.mockResolvedValueOnce({ id: 'seller_db' });
      prisma.listing.findUnique
        .mockResolvedValueOnce({
          id: 'listing_1',
          sellerId: 'seller_db',
          status: ListingStatus.PENDING_PAYMENT,
          title: 'Desk lamp',
          description: 'Works',
        })
        .mockResolvedValueOnce({
          id: 'listing_1',
          status: ListingStatus.PENDING_PAYMENT,
          title: 'Desk lamp',
          description: 'Works',
        });
      prisma.transaction.findFirst.mockResolvedValueOnce(null);
      prisma.listing.update.mockResolvedValueOnce({
        id: 'listing_1',
        status: ListingStatus.PENDING_PAYMENT,
        title: 'Desk lamp',
        description: 'Works',
      });

      await service.updateListing('seller_clerk', 'listing_1', {
        title: 'Desk lamp',
        status: ListingStatus.ACTIVE,
      });

      expect(prisma.listing.updateMany).not.toHaveBeenCalled();
    });

    it('does not write ACTIVE over a checkout that opened after the listing was read', async () => {
      prisma.user.findUnique.mockResolvedValueOnce({ id: 'seller_db' });
      prisma.listing.findUnique
        .mockResolvedValueOnce({
          id: 'listing_1',
          sellerId: 'seller_db',
          status: ListingStatus.ACTIVE,
          title: 'Desk lamp',
          description: 'Works',
        })
        .mockResolvedValueOnce({
          id: 'listing_1',
          status: ListingStatus.PENDING_PAYMENT,
          title: 'Desk lamp',
          description: 'Works',
        });
      prisma.transaction.findFirst.mockResolvedValueOnce(null);
      prisma.listing.update.mockResolvedValueOnce({
        id: 'listing_1',
        status: ListingStatus.ACTIVE,
        title: 'Desk lamp',
        description: 'Works',
      });
      prisma.listing.updateMany.mockResolvedValueOnce({ count: 0 });

      await service.updateListing('seller_clerk', 'listing_1', {
        status: ListingStatus.ACTIVE,
      });

      expect(prisma.listing.updateMany).toHaveBeenCalledWith({
        where: expect.objectContaining({
          id: 'listing_1',
          sellerId: 'seller_db',
          status: ListingStatus.ACTIVE,
          transactions: {
            none: { orderStatus: { in: expect.any(Array) } },
          },
        }),
        data: { status: ListingStatus.ACTIVE },
      });
    });
  });
});
