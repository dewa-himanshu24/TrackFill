import type { UserId } from '@trackfill/shared';
import { and, eq, isNull } from 'drizzle-orm';

import type { Database } from '@trackfill/db';
import { users } from '@trackfill/db';

export type UserRow = typeof users.$inferSelect;

export type UserSettingsPatch = Partial<
  Pick<UserRow, 'timezone' | 'timezoneSetAt' | 'reminderEmails' | 'updatedAt'>
>;

export interface UsersRepository {
  /** The user's own row; deleted users are treated as missing. */
  findById(userId: UserId): Promise<UserRow | undefined>;
  /** Time zone and reminder settings (ADRs 0017, 0018). */
  updateSettings(userId: UserId, patch: UserSettingsPatch): Promise<UserRow | undefined>;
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

    async updateSettings(userId, patch) {
      const [row] = await db
        .update(users)
        .set(patch)
        .where(and(eq(users.id, userId), isNull(users.deletedAt)))
        .returning();
      return row;
    },
  };
}
