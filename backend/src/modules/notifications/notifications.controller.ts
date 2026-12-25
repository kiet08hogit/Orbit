import { Body, Controller, Delete, Get, Patch, Param, Post, Query, UseGuards, Req } from '@nestjs/common';
import { NotificationsService } from './notifications.service';
import { ClerkAuthGuard } from '../../common/guards/clerk-auth.guard';
import { PushTokenDto } from './dto/push-token.dto';

@Controller('notifications')
export class NotificationsController {
  constructor(private readonly notificationsService: NotificationsService) {}

  @Get()
  @UseGuards(ClerkAuthGuard)
  async getNotifications(@Req() req, @Query('filter') filter?: string) {
    const clerkUserId = req.user.clerkUserId;
    return this.notificationsService.getUserNotifications(clerkUserId, filter);
  }

  @Get('unread-count')
  @UseGuards(ClerkAuthGuard)
  async getUnreadCount(@Req() req) {
    const clerkUserId = req.user.clerkUserId;
    return this.notificationsService.getUnreadCount(clerkUserId);
  }

  @Post('push-token')
  @UseGuards(ClerkAuthGuard)
  async registerPushToken(@Req() req, @Body() body: PushTokenDto) {
    const clerkUserId = req.user.clerkUserId;
    return this.notificationsService.registerPushToken(clerkUserId, body.token);
  }

  @Delete('push-token')
  @UseGuards(ClerkAuthGuard)
  async unregisterPushToken(@Req() req, @Body() body: PushTokenDto) {
    const clerkUserId = req.user.clerkUserId;
    return this.notificationsService.unregisterPushToken(clerkUserId, body.token);
  }

  @Patch('read-all')
  @UseGuards(ClerkAuthGuard)
  async markAllAsRead(@Req() req) {
    const clerkUserId = req.user.clerkUserId;
    return this.notificationsService.markAllAsRead(clerkUserId);
  }

  @Patch(':id/read')
  @UseGuards(ClerkAuthGuard)
  async markAsRead(@Req() req, @Param('id') id: string) {
    const clerkUserId = req.user.clerkUserId;
    return this.notificationsService.markAsRead(clerkUserId, id);
  }
}
