/**
 * The only code that reads or writes `extension_tokens` (ADR 0011). Lookups by token hash are the
 * authentication step itself, so they can't be scoped by a user id yet; every other function is.
 */
import type { UserId } from '@trackfill/shared';
import { and, eq, isNull } from 'drizzle-orm';

import type { Database } from '../db/client.ts';
import { extensionTokens, users } from '../db/schema.ts';

export type ExtensionTokenRow = typeof extensionTokens.$inferSelect;
export type NewExtensionTokenRow = typeof extensionTokens.$inferInsert;

export interface ExtensionTokensRepository {
  insert(rows: readonly NewExtensionTokenRow[]): Promise<void>;
  /** The token with this hash, unless its user is deleted. */
  findByHash(tokenHash: string): Promise<ExtensionTokenRow | undefined>;
  /** Marks an unused refresh token used; false if it was already used (a concurrent refresh). */
  markUsed(userId: UserId, id: string, at: Date): Promise<boolean>;
  revokeFamily(userId: UserId, familyId: string, at: Date): Promise<void>;
  revokeAll(userId: UserId, at: Date): Promise<void>;
}

export function createExtensionTokensRepository(db: Database): ExtensionTokensRepository {
  return {
    async insert(rows) {
      if (rows.length > 0) await db.insert(extensionTokens).values([...rows]);
    },
    async findByHash(tokenHash) {
      const [row] = await db
        .select({ token: extensionTokens })
        .from(extensionTokens)
        .innerJoin(users, eq(users.id, extensionTokens.userId))
        .where(and(eq(extensionTokens.tokenHash, tokenHash), isNull(users.deletedAt)))
        .limit(1);
      return row?.token;
    },
    async markUsed(userId, id, at) {
      const updated = await db
        .update(extensionTokens)
        .set({ usedAt: at })
        .where(
          and(
            eq(extensionTokens.userId, userId),
            eq(extensionTokens.id, id),
            isNull(extensionTokens.usedAt),
          ),
        )
        .returning({ id: extensionTokens.id });
      return updated.length === 1;
    },
    async revokeFamily(userId, familyId, at) {
      await db
        .update(extensionTokens)
        .set({ revokedAt: at })
        .where(
          and(
            eq(extensionTokens.userId, userId),
            eq(extensionTokens.familyId, familyId),
            isNull(extensionTokens.revokedAt),
          ),
        );
    },
    async revokeAll(userId, at) {
      await db
        .update(extensionTokens)
        .set({ revokedAt: at })
        .where(and(eq(extensionTokens.userId, userId), isNull(extensionTokens.revokedAt)));
    },
  };
}
