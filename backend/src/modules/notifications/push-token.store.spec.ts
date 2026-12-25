import { ConfigService } from '@nestjs/config';
import Redis from 'ioredis';
import { PushTokenStore } from './push-token.store';

describe('PushTokenStore', () => {
  const config = {
    get: (key: string) => {
      if (key === 'REDIS_HOST') return process.env.REDIS_HOST?.trim() || '127.0.0.1';
      if (key === 'REDIS_PORT') return process.env.REDIS_PORT || 6379;
      return undefined;
    },
  } as unknown as ConfigService;

  let store: PushTokenStore;
  let redis: Redis;
  const userA = `push-test-a-${Date.now()}`;
  const userB = `push-test-b-${Date.now()}`;
  const token = `ExponentPushToken[test${Date.now()}]`;

  beforeAll(async () => {
    store = new PushTokenStore(config);
    redis = new Redis({
      host: process.env.REDIS_HOST?.trim() || '127.0.0.1',
      port: Number(process.env.REDIS_PORT) || 6379,
    });
    await redis.ping();
  });

  afterAll(async () => {
    await store.removeToken(token);
    await store.onModuleDestroy();
    await redis.quit();
  });

  it('stores a token for a user and moves it when another user registers the same device', async () => {
    await store.save(userA, token);
    await expect(store.list(userA)).resolves.toEqual([token]);

    await store.save(userB, token);
    await expect(store.list(userA)).resolves.toEqual([]);
    await expect(store.list(userB)).resolves.toEqual([token]);
  });

  it('removes a device token from the owning user', async () => {
    await store.save(userB, token);
    await store.removeToken(token);
    await expect(store.list(userB)).resolves.toEqual([]);
  });

  it('refuses to remove a token owned by another user', async () => {
    await store.save(userB, token);
    await store.remove(userA, token);
    await expect(store.list(userB)).resolves.toEqual([token]);
    await store.remove(userB, token);
    await expect(store.list(userB)).resolves.toEqual([]);
  });
});
