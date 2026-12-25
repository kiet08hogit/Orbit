import { Test, TestingModule } from '@nestjs/testing';
import { NotificationsService } from './notifications.service';
import { PrismaService } from '../../database/prisma.service';
import { ChatGateway } from '../chat/chat.gateway';
import { UsersService } from '../users/users.service';
import { PushTokenStore } from './push-token.store';
import { ExpoPushService } from './expo-push.service';

describe('NotificationsService', () => {
  let service: NotificationsService;
  let prisma: any;
  let expoPush: { sendToUser: jest.Mock };
  let chatGateway: { server: { to: jest.Mock } };
  let pushTokens: { save: jest.Mock; remove: jest.Mock };
  let usersService: { syncUser: jest.Mock };

  const recipient = {
    id: 'user-2',
    clerkUserId: 'clerk-2',
    notifyMessages: true,
    notifyComments: true,
    notifyMeetups: true,
    notifyReminders: true,
  };

  beforeEach(async () => {
    prisma = {
      user: { findUnique: jest.fn() },
      notification: {
        create: jest.fn(),
        count: jest.fn().mockResolvedValue(3),
      },
    };
    expoPush = { sendToUser: jest.fn() };
    pushTokens = { save: jest.fn(), remove: jest.fn() };
    usersService = { syncUser: jest.fn() };
    chatGateway = {
      server: {
        to: jest.fn().mockReturnValue({ emit: jest.fn() }),
      },
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        NotificationsService,
        { provide: PrismaService, useValue: prisma },
        { provide: ChatGateway, useValue: chatGateway },
        { provide: PushTokenStore, useValue: pushTokens },
        { provide: ExpoPushService, useValue: expoPush },
        { provide: UsersService, useValue: usersService },
      ],
    }).compile();

    service = module.get(NotificationsService);
  });

  it('writes an inbox row and sends a push with the unread badge', async () => {
    prisma.user.findUnique.mockResolvedValue(recipient);
    prisma.notification.create.mockResolvedValue({
      id: 'n1',
      title: 'New message from Ada',
      content: 'Hello',
      linkUrl: '/chat/convo-1',
      type: 'COMMENT',
    });

    const result = await service.createNotification({
      userId: recipient.id,
      type: 'COMMENT',
      title: 'New message from Ada',
      content: 'Hello',
      actorId: 'user-1',
      linkUrl: '/chat/convo-1',
    });

    expect(result?.id).toBe('n1');
    expect(prisma.notification.create).toHaveBeenCalled();
    expect(expoPush.sendToUser).toHaveBeenCalledWith(recipient.id, {
      title: 'New message from Ada',
      body: 'Hello',
      badge: 3,
      data: {
        notificationId: 'n1',
        linkUrl: '/chat/convo-1',
        type: 'COMMENT',
      },
    });
  });

  it('returns the inbox row without waiting for Expo push', async () => {
    prisma.user.findUnique.mockResolvedValue(recipient);
    prisma.notification.create.mockResolvedValue({
      id: 'n1',
      title: 'New message from Ada',
      content: 'Hello',
      linkUrl: '/chat/convo-1',
      type: 'COMMENT',
    });
    let finishPush: () => void = () => {};
    expoPush.sendToUser.mockReturnValue(new Promise<void>((resolve) => {
      finishPush = resolve;
    }));

    const result = await service.createNotification({
      userId: recipient.id,
      type: 'COMMENT',
      title: 'New message from Ada',
      content: 'Hello',
      actorId: 'user-1',
      linkUrl: '/chat/convo-1',
    });

    expect(result?.id).toBe('n1');
    expect(expoPush.sendToUser).toHaveBeenCalled();
    finishPush();
  });

  it('registers a push token after syncing a missing user', async () => {
    usersService.syncUser.mockResolvedValue(recipient);

    await service.registerPushToken(recipient.clerkUserId, 'ada@school.edu', 'ExponentPushToken[abc]');

    expect(usersService.syncUser).toHaveBeenCalledWith(recipient.clerkUserId, 'ada@school.edu');
    expect(pushTokens.save).toHaveBeenCalledWith(recipient.id, 'ExponentPushToken[abc]');
  });

  it('unregisters only the signed-in user token', async () => {
    usersService.syncUser.mockResolvedValue(recipient);

    await service.unregisterPushToken(recipient.clerkUserId, 'ada@school.edu', 'ExponentPushToken[abc]');

    expect(usersService.syncUser).toHaveBeenCalledWith(recipient.clerkUserId, 'ada@school.edu');
    expect(pushTokens.remove).toHaveBeenCalledWith(recipient.id, 'ExponentPushToken[abc]');
  });

  it('skips chat notifications when notifyMessages is off', async () => {
    prisma.user.findUnique.mockResolvedValue({ ...recipient, notifyMessages: false });

    await expect(service.createNotification({
      userId: recipient.id,
      type: 'COMMENT',
      title: 'New message from Ada',
      actorId: 'user-1',
      linkUrl: '/chat/convo-1',
    })).resolves.toBeNull();

    expect(prisma.notification.create).not.toHaveBeenCalled();
    expect(expoPush.sendToUser).not.toHaveBeenCalled();
  });

  it('still writes community comments when notifyMessages is off', async () => {
    prisma.user.findUnique.mockResolvedValue({ ...recipient, notifyMessages: false });
    prisma.notification.create.mockResolvedValue({
      id: 'n2',
      title: 'New Comment',
      content: 'Nice post',
      linkUrl: null,
      type: 'COMMENT',
    });

    await service.createNotification({
      userId: recipient.id,
      type: 'COMMENT',
      title: 'New Comment',
      content: 'Nice post',
      actorId: 'user-1',
    });

    expect(prisma.notification.create).toHaveBeenCalled();
  });

  it('skips meetup notifications when notifyMeetups is off', async () => {
    prisma.user.findUnique.mockResolvedValue({ ...recipient, notifyMeetups: false });

    await expect(service.createNotification({
      userId: recipient.id,
      type: 'PURCHASE',
      title: 'Meetup started',
      actorId: 'user-1',
      linkUrl: '/purchase-history',
    })).resolves.toBeNull();

    expect(prisma.notification.create).not.toHaveBeenCalled();
  });

  it('skips offer notifications when notifyReminders is off', async () => {
    prisma.user.findUnique.mockResolvedValue({ ...recipient, notifyReminders: false });

    await expect(service.createNotification({
      userId: recipient.id,
      type: 'OFFER',
      title: 'New offer',
      actorId: 'user-1',
      linkUrl: '/offers',
    })).resolves.toBeNull();

    expect(prisma.notification.create).not.toHaveBeenCalled();
  });
});
