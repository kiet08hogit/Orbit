import { Test } from '@nestjs/testing';
import { CacheModule, CACHE_MANAGER } from '@nestjs/cache-manager';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { Cache } from 'cache-manager';
import { createClient } from '@keyv/redis';
import { redisCacheOptions } from './app.module';
import { redisUrl, readRedisSettingsFrom } from './common/config/redis';

describe('Redis cache', () => {
  it('stores Nest cache entries in Redis and expires them', async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [
        ConfigModule.forRoot({ isGlobal: true }),
        CacheModule.registerAsync({
          imports: [ConfigModule],
          inject: [ConfigService],
          useFactory: (configService: ConfigService) => redisCacheOptions(configService),
        }),
      ],
    }).compile();

    const cache = moduleRef.get<Cache>(CACHE_MANAGER);
    const key = `/listings/all?backend-fixes=${Date.now()}`;
    await cache.set(key, [{ id: 'listing-1' }], 1500);
    await expect(cache.get(key)).resolves.toEqual([{ id: 'listing-1' }]);

    const settings = readRedisSettingsFrom((name) => process.env[name]);
    const redis = createClient({ url: redisUrl(settings) });
    await redis.connect();
    const keys = await redis.keys('*');
    const stored = keys.some((redisKey) => redisKey.includes(key));
    await new Promise((resolve) => setTimeout(resolve, 2000));
    const expired = await cache.get(key);
    await redis.del(keys.filter((redisKey) => redisKey.includes('backend-fixes=')));
    await redis.quit();
    await moduleRef.close();

    expect(stored).toBe(true);
    expect(expired).toBeUndefined();
  }, 10000);

  it('clears listing cache entries without deleting unrelated Redis keys', async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [
        ConfigModule.forRoot({ isGlobal: true }),
        CacheModule.registerAsync({
          imports: [ConfigModule],
          inject: [ConfigService],
          useFactory: (configService: ConfigService) => redisCacheOptions(configService),
        }),
      ],
    }).compile();

    const cache = moduleRef.get<Cache>(CACHE_MANAGER);
    const suffix = Date.now();
    const cacheKey = `/listings/all?session-c-clear=${suffix}`;
    const throttlerHits = `{session-c-${suffix}:throttler}:hits`;
    const throttlerBlocked = `{session-c-${suffix}:throttler}:blocked`;
    const bullJobId = `bull:upload-queue:id:session-c-${suffix}`;

    const settings = readRedisSettingsFrom((name) => process.env[name]);
    const redis = createClient({ url: redisUrl(settings) });
    await redis.connect();

    try {
      await cache.set(cacheKey, [{ id: 'listing-1' }], 5000);
      await redis.set(throttlerHits, '3');
      await redis.set(throttlerBlocked, '1');
      await redis.set(bullJobId, '42');

      await cache.clear();

      await expect(cache.get(cacheKey)).resolves.toBeUndefined();
      await expect(redis.get(throttlerHits)).resolves.toBe('3');
      await expect(redis.get(throttlerBlocked)).resolves.toBe('1');
      await expect(redis.get(bullJobId)).resolves.toBe('42');
    } finally {
      await redis.del([throttlerHits, throttlerBlocked, bullJobId]);
      const keys = await redis.keys(`*session-c-clear=${suffix}*`);
      if (keys.length > 0) {
        await redis.del(keys);
      }
      await redis.quit();
      await moduleRef.close();
    }
  });
});
