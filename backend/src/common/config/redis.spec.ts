import { bullRedisConnection, readRedisSettings, redisUrl } from './redis';

describe('readRedisSettings', () => {
  it('defaults to plaintext localhost Redis', () => {
    const settings = readRedisSettings({});
    expect(settings).toEqual({ host: 'localhost', port: 6379, username: undefined, password: undefined, tls: false });
    expect(redisUrl(settings)).toBe('redis://localhost:6379');
    expect(bullRedisConnection(settings)).toEqual({ host: 'localhost', port: 6379 });
  });

  it('turns on TLS and encodes the AUTH token for an ElastiCache endpoint', () => {
    const settings = readRedisSettings({
      REDIS_HOST: 'master.orbit.abc.use1.cache.amazonaws.com',
      REDIS_AUTH_TOKEN: 'p/ass word',
    });

    expect(settings.tls).toBe(true);
    expect(redisUrl(settings)).toBe(
      'rediss://:p%2Fass%20word@master.orbit.abc.use1.cache.amazonaws.com:6379',
    );
    expect(bullRedisConnection(settings)).toEqual({
      host: 'master.orbit.abc.use1.cache.amazonaws.com',
      port: 6379,
      password: 'p/ass word',
      tls: {},
    });
  });

  it('keeps an explicit REDIS_TLS=false override on an ElastiCache host', () => {
    const settings = readRedisSettings({
      REDIS_HOST: 'master.orbit.abc.use1.cache.amazonaws.com',
      REDIS_TLS: 'false',
    });
    expect(settings.tls).toBe(false);
    expect(redisUrl(settings)).toBe('redis://master.orbit.abc.use1.cache.amazonaws.com:6379');
  });

  it('reads REDIS_URL from a hosted Redis service', () => {
    const settings = readRedisSettings({
      REDIS_URL: 'redis://default:p%2Fass@redis.railway.internal:6379',
      REDIS_HOST: 'localhost',
    });
    expect(settings).toEqual({
      host: 'redis.railway.internal',
      port: 6379,
      username: 'default',
      password: 'p/ass',
      tls: false,
    });
    expect(redisUrl(settings)).toBe('redis://default:p%2Fass@redis.railway.internal:6379');
  });

  it('turns on TLS for a rediss URL', () => {
    const settings = readRedisSettings({
      REDIS_URL: 'rediss://:secret@hosted.example:6380',
    });
    expect(settings.tls).toBe(true);
    expect(bullRedisConnection(settings)).toEqual({
      host: 'hosted.example',
      port: 6380,
      password: 'secret',
      tls: {},
    });
  });

  it('includes the username when Redis ACL auth is configured', () => {
    const settings = readRedisSettings({
      REDIS_HOST: 'localhost',
      REDIS_PORT: '6380',
      REDIS_TLS: 'true',
      REDIS_USERNAME: 'app',
      REDIS_AUTH_TOKEN: 's3cret',
    });
    expect(redisUrl(settings)).toBe('rediss://app:s3cret@localhost:6380');
    expect(bullRedisConnection(settings)).toEqual({
      host: 'localhost',
      port: 6380,
      username: 'app',
      password: 's3cret',
      tls: {},
    });
  });
});
