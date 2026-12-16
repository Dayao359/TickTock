import Redis from 'ioredis';

let redis: Redis | null = null;

const redisEnabled = Boolean(process.env.REDIS_URL || process.env.REDIS_HOST);

if (redisEnabled) {
  redis = process.env.REDIS_URL
    ? new Redis(process.env.REDIS_URL)
    : new Redis({
        host: process.env.REDIS_HOST,
        port: Number(process.env.REDIS_PORT || 6379),
        password: process.env.REDIS_PASSWORD || undefined,
      });

  redis.on('error', (err) => {
    console.error('[Redis] connection error:', err);
  });
}

export function isRedisEnabled() {
  return redisEnabled && !!redis;
}

export async function redisGet(key: string) {
  if (!redis) return null;
  return redis.get(key);
}

export async function redisSetEx(key: string, ttlSeconds: number, value: string) {
  if (!redis) return;
  await redis.set(key, value, 'EX', ttlSeconds);
}

export async function redisDel(key: string) {
  if (!redis) return;
  await redis.del(key);
}
