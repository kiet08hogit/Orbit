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

  it('does not delete throttle keys when the listing cache is cleared', async () => {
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
    const listingKey = `/listings/all?backend-fixes-clear=${Date.now()}`;
    const throttleKey = `{backend-fixes-clear:default}:hits`;
    await cache.set(listingKey, [{ id: 'listing-1' }], 60000);

    const settings = readRedisSettingsFrom((name) => process.env[name]);
    const redis = createClient({ url: redisUrl(settings) });
    await redis.connect();
    await redis.set(throttleKey, '4');
    await cache.clear();

    const listingCached = await cache.get(listingKey);
    const throttleHits = await redis.get(throttleKey);
    const keys = await redis.keys('*');
    await redis.del([
      throttleKey,
      ...keys.filter((redisKey) => redisKey.includes('backend-fixes-clear=')),
    ]);
    await redis.quit();
    await moduleRef.close();

    expect(listingCached).toBeUndefined();
    expect(throttleHits).toBe('4');
  }, 10000);
});
