import { Test, TestingModule } from '@nestjs/testing';
import { BadRequestException, ConflictException } from '@nestjs/common';
import { validate } from 'class-validator';
import { plainToInstance } from 'class-transformer';
import { UsersService } from './users.service';
import { PrismaService } from '../../database/prisma.service';
import { NotificationsService } from '../notifications/notifications.service';
import { UpdateUserDto } from './dto/update-user.dto';

const resendSend = jest.fn();
jest.mock('resend', () => ({
  Resend: jest.fn().mockImplementation(() => ({
    emails: { send: resendSend },
  })),
}));

describe('UsersService', () => {
  let service: UsersService;
  let prisma: {
    user: { update: jest.Mock; findUnique: jest.Mock; delete: jest.Mock; create: jest.Mock };
    verificationCode: { create: jest.Mock; findFirst: jest.Mock; deleteMany: jest.Mock };
  };

  beforeEach(async () => {
    prisma = {
      user: { update: jest.fn(), findUnique: jest.fn(), delete: jest.fn(), create: jest.fn() },
      verificationCode: { create: jest.fn(), findFirst: jest.fn(), deleteMany: jest.fn() },
    };
    resendSend.mockReset();
    process.env.RESEND_API_KEY = 're_test';
    process.env.RESEND_FROM = 'Orbit <verify@orbit.example.edu>';

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        UsersService,
        { provide: PrismaService, useValue: prisma },
        { provide: NotificationsService, useValue: { createNotification: jest.fn() } },
      ],
    }).compile();

    service = module.get(UsersService);
  });

  describe('syncUser', () => {
    it('returns the existing row for the same auth subject without rewriting clerkUserId', async () => {
      const existing = { id: 'user-1', clerkUserId: 'supabase-uuid', email: 'alex@uic.edu', university: 'University of Illinois Chicago' };
      prisma.user.findUnique.mockResolvedValueOnce(existing);

      await expect(service.syncUser('supabase-uuid', 'alex@uic.edu')).resolves.toEqual(existing);
      expect(prisma.user.findUnique).toHaveBeenCalledWith({ where: { clerkUserId: 'supabase-uuid' } });
      expect(prisma.user.update).not.toHaveBeenCalled();
      expect(prisma.user.create).not.toHaveBeenCalled();
    });

    it('refuses a reused email instead of attaching the old Clerk row', async () => {
      prisma.user.findUnique
        .mockResolvedValueOnce(null)
        .mockResolvedValueOnce({ id: 'old-1', clerkUserId: 'user_2abc', email: 'alex@uic.edu' });

      await expect(service.syncUser('new-supabase-uuid', 'alex@uic.edu')).rejects.toThrow(ConflictException);
      expect(prisma.user.update).not.toHaveBeenCalled();
      expect(prisma.user.create).not.toHaveBeenCalled();
    });

    it('creates a fresh row when the auth subject and email are unused', async () => {
      prisma.user.findUnique.mockResolvedValue(null);
      const created = { id: 'user-2', clerkUserId: 'new-supabase-uuid', email: 'sam@uic.edu' };
      prisma.user.create.mockResolvedValue(created);

      await expect(service.syncUser('new-supabase-uuid', 'sam@uic.edu')).resolves.toEqual(created);
      expect(prisma.user.create).toHaveBeenCalledWith({
        data: { clerkUserId: 'new-supabase-uuid', email: 'sam@uic.edu', university: 'University of Illinois Chicago' },
      });
    });

    it('returns the raced row when a concurrent create already stored the same auth subject', async () => {
      const raced = { id: 'user-2', clerkUserId: 'new-supabase-uuid', email: 'sam@uic.edu', university: 'University of Illinois Chicago' };
      prisma.user.findUnique
        .mockResolvedValueOnce(null)
        .mockResolvedValueOnce(null)
        .mockResolvedValueOnce(raced);
      prisma.user.create.mockRejectedValue({ code: 'P2002' });

      await expect(service.syncUser('new-supabase-uuid', 'sam@uic.edu')).resolves.toEqual(raced);
      expect(prisma.user.findUnique).toHaveBeenLastCalledWith({ where: { clerkUserId: 'new-supabase-uuid' } });
    });

    it('refuses a reused email when create loses a unique race to a different auth subject', async () => {
      prisma.user.findUnique
        .mockResolvedValueOnce(null)
        .mockResolvedValueOnce(null)
        .mockResolvedValueOnce(null)
        .mockResolvedValueOnce({ id: 'old-1', clerkUserId: 'user_2abc', email: 'alex@uic.edu' });
      prisma.user.create.mockRejectedValue({ code: 'P2002' });

      await expect(service.syncUser('new-supabase-uuid', 'alex@uic.edu')).rejects.toThrow(ConflictException);
      expect(prisma.user.update).not.toHaveBeenCalled();
    });
  });

  describe('updateUser', () => {
    it('writes only profile and preference fields', async () => {
      prisma.user.update.mockResolvedValue({ id: 'user-1', name: 'Alex' });

      await service.updateUser('clerk-1', {
        name: 'Alex',
        username: 'alex',
        bio: 'Selling a lamp',
        notifyMeetups: false,
        role: 'ADMIN',
        isBanned: false,
        isEduVerified: true,
        stripeAccountLinked: true,
        email: 'other@school.edu',
        clerkUserId: 'someone-else',
      } as UpdateUserDto);

      expect(prisma.user.update).toHaveBeenCalledWith({
        where: { clerkUserId: 'clerk-1' },
        data: {
          name: 'Alex',
          username: 'alex',
          bio: 'Selling a lamp',
          notifyMeetups: false,
        },
      });
    });
  });

  describe('verifyEduCode', () => {
    it.each([undefined, '', '12345', '1234567', 'abcdef', '12 456'])(
      'rejects a missing or non-six-digit code %p without looking it up',
      async (code) => {
        prisma.user.findUnique.mockResolvedValue({ id: 'user-1', clerkUserId: 'clerk-1' });

        await expect(service.verifyEduCode('clerk-1', code as string))
          .rejects.toThrow(BadRequestException);
        expect(prisma.verificationCode.findFirst).not.toHaveBeenCalled();
        expect(prisma.user.update).not.toHaveBeenCalled();
      },
    );

    it('accepts a matching six-digit code', async () => {
      prisma.user.findUnique.mockResolvedValue({ id: 'user-1', clerkUserId: 'clerk-1' });
      prisma.verificationCode.findFirst.mockResolvedValue({ id: 'code-1', code: '123456' });
      prisma.user.update.mockResolvedValue({ id: 'user-1', isEduVerified: true });
      prisma.verificationCode.deleteMany.mockResolvedValue({ count: 1 });

      await expect(service.verifyEduCode('clerk-1', '123456')).resolves.toEqual({ verified: true });
      expect(prisma.verificationCode.findFirst).toHaveBeenCalledWith(expect.objectContaining({
        where: expect.objectContaining({ userId: 'user-1', code: '123456' }),
      }));
    });
  });

  describe('sendEduVerification', () => {
    const eduUser = { id: 'user-1', clerkUserId: 'clerk-1', email: 'alex@uic.edu' };

    beforeEach(() => {
      prisma.user.findUnique.mockResolvedValue(eduUser);
      prisma.verificationCode.create.mockResolvedValue({ id: 'code-1' });
    });

    it('sends from the configured verified domain', async () => {
      resendSend.mockResolvedValue({ data: { id: 'email-1' }, error: null });

      await expect(service.sendEduVerification('clerk-1'))
        .resolves.toEqual({ message: 'Verification code sent!' });

      expect(resendSend).toHaveBeenCalledWith(expect.objectContaining({
        from: 'Orbit <verify@orbit.example.edu>',
        to: 'alex@uic.edu',
      }));
      expect(resendSend.mock.calls[0][0].from).not.toContain('resend.dev');
    });

    it('treats a Resend error payload as a failed send', async () => {
      resendSend.mockResolvedValue({
        data: null,
        error: { message: 'Domain not verified', name: 'validation_error' },
      });

      await expect(service.sendEduVerification('clerk-1')).rejects.toThrow(BadRequestException);
    });

    it('refuses to send from the Resend test domain', async () => {
      process.env.RESEND_FROM = 'Orbit <onboarding@resend.dev>';

      await expect(service.sendEduVerification('clerk-1')).rejects.toThrow(BadRequestException);
      expect(resendSend).not.toHaveBeenCalled();
    });
  });

  describe('deleteUserByClerkId', () => {
    it('anonymizes the account instead of deleting the row', async () => {
      prisma.user.findUnique.mockResolvedValue({
        id: 'user-1',
        clerkUserId: 'clerk-1',
        email: 'alex@uic.edu',
      });
      prisma.verificationCode.deleteMany.mockResolvedValue({ count: 1 });
      prisma.user.update.mockResolvedValue({ id: 'user-1' });

      await service.deleteUserByClerkId('clerk-1');

      expect(prisma.user.delete).not.toHaveBeenCalled();
      expect(prisma.user.update).toHaveBeenCalledWith({
        where: { id: 'user-1' },
        data: expect.objectContaining({
          email: 'deleted-user-1@deleted.invalid',
          name: 'Deleted user',
          username: null,
          stripeAccountId: null,
          isEduVerified: false,
          isBanned: true,
        }),
      });
      expect(prisma.user.update.mock.calls[0][0].data.clerkUserId).toBeUndefined();
    });
  });
});

describe('account and verification', () => {
  const prisma: any = {
    user: { findUnique: jest.fn(), update: jest.fn() },
    verificationCode: { findFirst: jest.fn(), create: jest.fn(), deleteMany: jest.fn() },
  };

  beforeEach(() => {
    prisma.user.findUnique.mockReset();
    prisma.user.update.mockReset();
    prisma.verificationCode.findFirst.mockReset();
    prisma.verificationCode.create.mockReset();
    prisma.verificationCode.deleteMany.mockReset();
    resendSend.mockReset();
  });

  it('anonymizes a deleted account instead of deleting the row', async () => {
    const module = await Test.createTestingModule({
      providers: [
        UsersService,
        { provide: PrismaService, useValue: prisma },
        { provide: NotificationsService, useValue: { createNotification: jest.fn() } },
      ],
    }).compile();
    const users = module.get(UsersService);
    prisma.user.findUnique.mockResolvedValue({ id: 'user-1', clerkUserId: 'clerk-1' });

    await users.deleteUserByClerkId('clerk-1');

    expect(prisma.user.update).toHaveBeenCalledWith({
      where: { id: 'user-1' },
      data: expect.objectContaining({
        email: 'deleted-user-1@deleted.invalid',
        name: 'Deleted user',
      }),
    });
    expect(prisma.user.update.mock.calls[0][0].data.clerkUserId).toBeUndefined();
  });

  it('rejects an edu code that is missing or the wrong length', async () => {
    const module = await Test.createTestingModule({
      providers: [
        UsersService,
        { provide: PrismaService, useValue: prisma },
        { provide: NotificationsService, useValue: { createNotification: jest.fn() } },
      ],
    }).compile();
    const users = module.get(UsersService);

    await expect(users.verifyEduCode('clerk-1', undefined as unknown as string)).rejects.toThrow('Code must be exactly 6 digits.');
    expect(prisma.verificationCode.findFirst).not.toHaveBeenCalled();
  });

  it('treats a Resend error object as a failed verification email', async () => {
    const module = await Test.createTestingModule({
      providers: [
        UsersService,
        { provide: PrismaService, useValue: prisma },
        { provide: NotificationsService, useValue: { createNotification: jest.fn() } },
      ],
    }).compile();
    const users = module.get(UsersService);
    prisma.user.findUnique.mockResolvedValue({ id: 'user-1', email: 'student@school.edu' });
    prisma.verificationCode.create.mockResolvedValue({ id: 'code-1' });
    process.env.RESEND_FROM = 'Orbit <verify@orbit.example.edu>';
    resendSend.mockResolvedValue({ error: { message: 'domain not verified' } });
    const consoleError = jest.spyOn(console, 'error').mockImplementation(() => undefined);

    await expect(users.sendEduVerification('clerk-1')).rejects.toThrow('Failed to send verification email');
    consoleError.mockRestore();
  });
});

describe('UpdateUserDto', () => {
  it('accepts the fields the web and mobile clients already send', async () => {
    const dto = plainToInstance(UpdateUserDto, {
      name: 'Alex',
      username: 'alex',
      bio: 'Hi',
      avatarUrl: 'https://example.com/a.png',
      major: 'CS',
      classYear: 'Junior',
      university: 'University of Illinois Chicago',
      onboardingComplete: true,
      emailNotifications: true,
      emailFrequency: 'daily',
      digestTime: '04:00',
      notifyMessages: true,
      notifyComments: true,
      notifyWishlists: false,
      notifyMeetups: true,
      notifyReminders: true,
      profanityFilter: true,
    });

    expect(await validate(dto, { whitelist: true, forbidNonWhitelisted: true })).toHaveLength(0);
  });

  it('accepts profile strings longer than the dropped length caps', async () => {
    const dto = plainToInstance(UpdateUserDto, {
      name: 'A'.repeat(81),
      username: 'u'.repeat(41),
      bio: 'B'.repeat(501),
      major: 'M'.repeat(81),
      classYear: 'C'.repeat(41),
      university: 'U'.repeat(121),
    });

    expect(await validate(dto, { whitelist: true, forbidNonWhitelisted: true })).toHaveLength(0);
  });

  it('rejects privileged account fields', async () => {
    const dto = plainToInstance(UpdateUserDto, {
      name: 'Alex',
      role: 'ADMIN',
      isEduVerified: true,
      isBanned: false,
    });

    const errors = await validate(dto, { whitelist: true, forbidNonWhitelisted: true });
    const properties = errors.map((error) => error.property);
    expect(properties).toEqual(expect.arrayContaining(['role', 'isEduVerified', 'isBanned']));
  });
});
