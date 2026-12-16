import { redisGet, redisSetEx, isRedisEnabled } from './client';

const DEFAULT_CACHE_TTL_SECONDS = Number(process.env.REDIS_CACHE_TTL_SECONDS || 60);

export async function getOrSetCache<T>(key: string, loader: () => Promise<T>, ttlSeconds = DEFAULT_CACHE_TTL_SECONDS) {
  if (!isRedisEnabled()) return loader();

  const cached = await redisGet(key);
  if (cached) return JSON.parse(cached) as T;

  const fresh = await loader();
  await redisSetEx(key, ttlSeconds, JSON.stringify(fresh));
  return fresh;
}
