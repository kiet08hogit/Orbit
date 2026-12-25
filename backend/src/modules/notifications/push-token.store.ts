import { Injectable, OnModuleDestroy } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import Redis from 'ioredis';
import { readRedisSettingsFrom, redisUrl } from '../../common/config/redis';

const userKey = (userId: string) => `orbit:expo-push:user:${userId}`;
const tokenKey = (token: string) => `orbit:expo-push:token:${token}`;

@Injectable()
export class PushTokenStore implements OnModuleDestroy {
    private readonly redis: Redis;

    constructor(config: ConfigService) {
        const settings = readRedisSettingsFrom((key) => config.get(key));
        this.redis = new Redis(redisUrl(settings));
        this.redis.on('error', (err) => console.error('Redis push-token error:', err));
    }

    async onModuleDestroy() {
        await this.redis.quit();
    }

    async save(userId: string, token: string) {
        const previousUserId = await this.redis.get(tokenKey(token));
        if (previousUserId && previousUserId !== userId) {
            await this.redis.srem(userKey(previousUserId), token);
        }
        await this.redis.set(tokenKey(token), userId);
        await this.redis.sadd(userKey(userId), token);
    }

    async remove(userId: string, token: string) {
        const owner = await this.redis.get(tokenKey(token));
        if (owner && owner !== userId) return;
        await this.redis.srem(userKey(userId), token);
        if (!owner || owner === userId) {
            await this.redis.del(tokenKey(token));
        }
    }

    async removeToken(token: string) {
        const owner = await this.redis.get(tokenKey(token));
        if (owner) {
            await this.redis.srem(userKey(owner), token);
        }
        await this.redis.del(tokenKey(token));
    }

    async list(userId: string): Promise<string[]> {
        return this.redis.smembers(userKey(userId));
    }
}
