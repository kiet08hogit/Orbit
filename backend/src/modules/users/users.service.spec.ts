import { Test, TestingModule } from '@nestjs/testing';
import { validate } from 'class-validator';
import { plainToInstance } from 'class-transformer';
import { UsersService } from './users.service';
import { PrismaService } from '../../database/prisma.service';
import { NotificationsService } from '../notifications/notifications.service';
import { UpdateUserDto } from './dto/update-user.dto';

describe('UsersService', () => {
  let service: UsersService;
  let prisma: { user: { update: jest.Mock } };

  beforeEach(async () => {
    prisma = { user: { update: jest.fn() } };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        UsersService,
        { provide: PrismaService, useValue: prisma },
        { provide: NotificationsService, useValue: { createNotification: jest.fn() } },
      ],
    }).compile();

    service = module.get(UsersService);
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
