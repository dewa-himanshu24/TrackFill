import type { UserId } from '@trackfill/shared';
import { and, eq, isNull } from 'drizzle-orm';

import type { Database } from '../db/client.ts';
import { users } from '../db/schema.ts';

export type UserRow = typeof users.$inferSelect;

export interface UsersRepository {
  /** The user's own row; deleted users are treated as missing. */
  findById(userId: UserId): Promise<UserRow | undefined>;
}

export function createUsersRepository(db: Database): UsersRepository {
  return {
    async findById(userId) {
      const [row] = await db
        .select()
        .from(users)
        .where(and(eq(users.id, userId), isNull(users.deletedAt)))
        .limit(1);
      return row;
    },
  };
}
