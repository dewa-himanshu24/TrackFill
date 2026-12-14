import type { Redis } from 'ioredis';

/** Remembers the result of a request with an Idempotency-Key for a day (PROMPT.md §5). */
type Reservation =
  | { readonly status: 'new' }
  | { readonly status: 'pending' }
  | { readonly status: 'done'; readonly value: string };

export interface IdempotencyStore {
  reserve(key: string): Promise<Reservation>;
  complete(key: string, value: string): Promise<void>;
  release(key: string): Promise<void>;
}

const TTL_SECONDS = 24 * 60 * 60;
const PENDING = '__pending__';

export function createRedisIdempotencyStore(redis: Redis): IdempotencyStore {
  const redisKey = (key: string) => `idempotency:${key}`;
  return {
    async reserve(key) {
      const reserved = await redis.set(redisKey(key), PENDING, 'EX', TTL_SECONDS, 'NX');
      if (reserved === 'OK') return { status: 'new' };
      const value = await redis.get(redisKey(key));
      if (value === null) return this.reserve(key);
      return value === PENDING ? { status: 'pending' } : { status: 'done', value };
    },
    async complete(key, value) {
      await redis.set(redisKey(key), value, 'EX', TTL_SECONDS);
    },
    async release(key) {
      await redis.del(redisKey(key));
    },
  };
}
