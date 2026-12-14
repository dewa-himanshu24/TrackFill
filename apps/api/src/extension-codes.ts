import { type UserId, userIdSchema } from '@trackfill/shared';
import type { Redis } from 'ioredis';

/** One-time extension connect codes (ADR 0011): stored hashed, read once, expire on their own. */
export interface ExtensionCodeStore {
  save(codeHash: string, userId: UserId, ttlSeconds: number): Promise<void>;
  /** The code's user, deleting the code; null if it is unknown, used or expired. */
  take(codeHash: string): Promise<UserId | null>;
}

export function createRedisExtensionCodeStore(redis: Redis): ExtensionCodeStore {
  const key = (codeHash: string) => `extension-code:${codeHash}`;
  return {
    async save(codeHash, userId, ttlSeconds) {
      await redis.set(key(codeHash), userId, 'EX', ttlSeconds);
    },
    async take(codeHash) {
      const value = await redis.getdel(key(codeHash));
      return value === null ? null : userIdSchema.parse(value);
    },
  };
}
