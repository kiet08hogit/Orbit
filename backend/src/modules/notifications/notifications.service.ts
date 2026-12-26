import { Injectable, NotFoundException, Inject, forwardRef } from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service';
import { ChatGateway } from '../chat/chat.gateway';
import { NotificationType } from '@prisma/client';
import { UsersService } from '../users/users.service';
import { ExpoPushService } from './expo-push.service';
import { PushTokenStore } from './push-token.store';

type NotificationInput = {
  userId: string;
  type: NotificationType;
  title: string;
  content?: string;
  linkUrl?: string;
  actorId?: string;
  postId?: string;
  listingId?: string;
};

@Injectable()
export class NotificationsService {
  constructor(
    private prisma: PrismaService,
    private chatGateway: ChatGateway,
    private pushTokens: PushTokenStore,
    private expoPush: ExpoPushService,
    @Inject(forwardRef(() => UsersService))
    private usersService: UsersService,
  ) {}

  async createNotification(data: NotificationInput) {
    // Don't notify yourself
    if (data.userId === data.actorId) return null;

    const user = await this.prisma.user.findUnique({ where: { id: data.userId } });
    if (!user) return null;
    if (!this.preferenceAllows(user, data)) return null;

    const notification = await this.prisma.notification.create({
      data,
      include: {
        actor: {
          select: { id: true, name: true, username: true, avatarUrl: true }
        }
      }
    });

    // We can emit this notification directly through the chat gateway
    // Assuming user joined a room with their userId
    this.chatGateway.server.to(user.clerkUserId).emit('new_notification', notification);

    const unreadCount = await this.prisma.notification.count({
      where: { userId: user.id, isRead: false }
    });
    void this.expoPush.sendToUser(user.id, {
      title: notification.title,
      body: notification.content ?? undefined,
      badge: unreadCount,
      data: {
        notificationId: notification.id,
        linkUrl: notification.linkUrl,
        type: notification.type,
      },
    });

    return notification;
  }

  async registerPushToken(clerkUserId: string, email: string, token: string) {
    const user = await this.usersService.syncUser(clerkUserId, email);
    await this.pushTokens.save(user.id, token);
    return { success: true };
  }

  async unregisterPushToken(clerkUserId: string, email: string, token: string) {
    const user = await this.usersService.syncUser(clerkUserId, email);
    await this.pushTokens.remove(user.id, token);
    return { success: true };
  }

  async getUserNotifications(clerkUserId: string, filter?: string) {
    const user = await this.prisma.user.findUnique({ 
      where: { clerkUserId },
      include: { following: { select: { id: true } } }
    });
    if (!user) throw new NotFoundException('User not found');
    
    const followingIds = new Set(user.following.map(f => f.id));

    const whereClause: any = { userId: user.id };
    
    if (filter && filter !== 'ALL') {
      whereClause.type = filter as NotificationType;
    }

    const notifications = await this.prisma.notification.findMany({
      where: whereClause,
      orderBy: { createdAt: 'desc' },
      take: 50,
      include: {
        actor: { select: { id: true, name: true, username: true, avatarUrl: true } }
      }
    });

    return notifications.map(notif => {
      if (notif.actor) {
        return {
          ...notif,
          actor: {
            ...notif.actor,
            isFollowedByMe: followingIds.has(notif.actor.id)
          }
        };
      }
      return notif;
    });
  }

  async getUnreadCount(clerkUserId: string) {
    const user = await this.prisma.user.findUnique({ where: { clerkUserId } });
    if (!user) return { unreadCount: 0 };

    const count = await this.prisma.notification.count({
      where: { userId: user.id, isRead: false }
    });
    return { unreadCount: count };
  }

  async markAsRead(clerkUserId: string, notificationId: string) {
    const user = await this.prisma.user.findUnique({ where: { clerkUserId } });
    if (!user) throw new NotFoundException('User not found');

    const notification = await this.prisma.notification.findUnique({ where: { id: notificationId } });
    if (!notification || notification.userId !== user.id) {
      throw new NotFoundException('Notification not found');
    }

    return this.prisma.notification.update({
      where: { id: notificationId },
      data: { isRead: true }
    });
  }

  async markAllAsRead(clerkUserId: string) {
    const user = await this.prisma.user.findUnique({ where: { clerkUserId } });
    if (!user) throw new NotFoundException('User not found');

    await this.prisma.notification.updateMany({
      where: { userId: user.id, isRead: false },
      data: { isRead: true }
    });

    return { success: true };
  }

  private preferenceAllows(
    user: {
      notifyMessages: boolean;
      notifyComments: boolean;
      notifyMeetups: boolean;
      notifyReminders: boolean;
    },
    data: NotificationInput,
  ) {
    if (data.type === 'COMMENT' && data.linkUrl?.startsWith('/chat/')) {
      return user.notifyMessages;
    }
    if (data.type === 'COMMENT') return user.notifyComments;
    if (data.type === 'OFFER') return user.notifyReminders;
    if (data.type === 'PURCHASE') return user.notifyMeetups;
    return true;
  }
}
