import Redis from 'ioredis';
import { env } from './env';
import { logger } from './logger';

let redisClient: Redis | null = null;
const memoryStore = new Map<string, { value: string; expiresAt?: number }>();

export function getRedisClient(): Redis | null {
  if (redisClient) return redisClient;

  if (env.REDIS_URL && process.env.NODE_ENV !== 'test') {
    try {
      redisClient = new Redis(env.REDIS_URL, {
        maxRetriesPerRequest: 3,
        enableReadyCheck: false,
        retryStrategy(times) {
          if (times > 5) {
            logger.warn('Redis retry count exceeded, falling back to in-memory cache.');
            return null;
          }
          return Math.min(times * 100, 2000);
        },
      });

      redisClient.on('connect', () => {
        logger.info('Connected to Upstash Redis cluster for caching & rate limiting.');
      });

      redisClient.on('error', (err) => {
        logger.warn('Redis connection warning:', err.message);
      });
    } catch (e: any) {
      logger.warn('Failed to initialize Redis client, using in-memory store:', e.message);
    }
  }

  return redisClient;
}

export const cacheService = {
  async get(key: string): Promise<string | null> {
    const redis = getRedisClient();
    if (redis) {
      try {
        return await redis.get(key);
      } catch {
        // Fallback to memory
      }
    }

    const item = memoryStore.get(key);
    if (!item) return null;
    if (item.expiresAt && Date.now() > item.expiresAt) {
      memoryStore.delete(key);
      return null;
    }
    return item.value;
  },

  async set(key: string, value: string, ttlSeconds?: number): Promise<void> {
    const redis = getRedisClient();
    if (redis) {
      try {
        if (ttlSeconds) {
          await redis.set(key, value, 'EX', ttlSeconds);
        } else {
          await redis.set(key, value);
        }
        return;
      } catch {
        // Fallback to memory
      }
    }

    const expiresAt = ttlSeconds ? Date.now() + ttlSeconds * 1000 : undefined;
    memoryStore.set(key, { value, expiresAt });
  },

  async del(key: string): Promise<void> {
    const redis = getRedisClient();
    if (redis) {
      try {
        await redis.del(key);
      } catch {
        // Fallback
      }
    }
    memoryStore.delete(key);
  },
};
