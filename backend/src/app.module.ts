import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { PrismaModule } from './database/prisma.module';
import { HealthModule } from './modules/health/health.module';
import { UsersModule } from './modules/users/users.module';
import { AuthModule } from './modules/auth/auth.module';
import { ListingsModule } from './modules/listings/listings.module';
import { WebhooksModule } from './modules/webhooks/webhooks.module';
import { ChatModule } from './modules/chat/chat.module';
import { StorageModule } from './modules/storage/storage.module';
import { ServeStaticModule } from '@nestjs/serve-static';
import { join } from 'path';
import { PostsModule } from './modules/posts/posts.module';
import { TransactionsModule } from './modules/transactions/transactions.module';
import { CacheModule } from '@nestjs/cache-manager';
import { BullModule } from '@nestjs/bullmq';
import { JobsModule } from './modules/jobs/jobs.module';
import { createKeyv } from '@keyv/redis';
import { ThrottlerModule, ThrottlerGuard } from '@nestjs/throttler';
import { ThrottlerStorageRedisService } from 'nestjs-throttler-storage-redis';
import { APP_GUARD } from '@nestjs/core';
import { ReportsModule } from './modules/reports/reports.module';
import { PaymentsModule } from './modules/payments/payments.module';
import { NotificationsModule } from './modules/notifications/notifications.module';
import { ReviewsModule } from './modules/reviews/reviews.module';
import { OffersModule } from './modules/offers/offers.module';
import { AdminModule } from './modules/admin/admin.module';
import { APP_INTERCEPTOR } from '@nestjs/core';
import { S3PresignInterceptor } from './common/interceptors/s3-presign.interceptor';
import { bullRedisConnection, readRedisSettingsFrom, redisUrl } from './common/config/redis';

export function redisCacheOptions(configService: ConfigService) {
    const redis = readRedisSettingsFrom((key) => configService.get(key));
    const store = createKeyv(redisUrl(redis), { namespace: 'listings' });
    store.on('error', (err) => console.error('Redis cache error:', err));
    return {
        stores: [store],
        ttl: 60000,
    };
}

@Module({
    imports: [
        ServeStaticModule.forRoot({
            rootPath: join(process.cwd(), 'uploads'),
            serveRoot: '/uploads',
        }),
        ConfigModule.forRoot({
            isGlobal: true, // This allows you to use ConfigService anywhere without importing the module
        }),
        PrismaModule,
        HealthModule,
        UsersModule,
        AuthModule,
        ListingsModule,
        WebhooksModule,
        ChatModule,
        StorageModule,
        PostsModule,
        TransactionsModule,
        ReportsModule,
        JobsModule,
        PaymentsModule,
        NotificationsModule,
        ReviewsModule,
        AdminModule,
        OffersModule,
        CacheModule.registerAsync({
            isGlobal: true,
            imports: [ConfigModule],
            inject: [ConfigService],
            useFactory: (configService: ConfigService) => redisCacheOptions(configService),
        }),
        ThrottlerModule.forRootAsync({
            imports: [ConfigModule],
            inject: [ConfigService],
            useFactory: (configService: ConfigService) => {
                const redis = readRedisSettingsFrom((key) => configService.get(key));
                return {
                    throttlers: [
                        {
                            ttl: 60000,
                            // Default stays 100 req/min/IP. Raise THROTTLE_LIMIT for a local k6 run.
                            limit: Number(configService.get('THROTTLE_LIMIT', 100)),
                        },
                    ],
                    storage: new ThrottlerStorageRedisService(redisUrl(redis)),
                };
            },
        }),
        BullModule.forRootAsync({
            imports: [ConfigModule],
            useFactory: async (configService: ConfigService) => ({
                connection: bullRedisConnection(readRedisSettingsFrom((key) => configService.get(key))),
            }),
            inject: [ConfigService],
        }),
        JobsModule,
        PaymentsModule,
    ],
    controllers: [],
    providers: [
        {
            provide: APP_GUARD,
            useClass: ThrottlerGuard,
        },
        {
            provide: APP_INTERCEPTOR,
            useClass: S3PresignInterceptor,
        },
    ],
})
export class AppModule { }
