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
});
