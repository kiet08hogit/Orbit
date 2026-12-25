import { Module, forwardRef } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { NotificationsService } from './notifications.service';
import { NotificationsController } from './notifications.controller';
import { PrismaModule } from '../../database/prisma.module';
import { ChatModule } from '../chat/chat.module';
import { UsersModule } from '../users/users.module';
import { PushTokenStore } from './push-token.store';
import { ExpoPushService } from './expo-push.service';

@Module({
  imports: [PrismaModule, ConfigModule, forwardRef(() => ChatModule), forwardRef(() => UsersModule)],
  providers: [NotificationsService, PushTokenStore, ExpoPushService],
  controllers: [NotificationsController],
  exports: [NotificationsService],
})
export class NotificationsModule {}
