import type { Profile, UserId } from '@trackfill/shared';
import { and, eq, isNull } from 'drizzle-orm';

import type { Database } from '../db/client.ts';
import { profiles, users } from '../db/schema.ts';

export type ProfileRow = typeof profiles.$inferSelect;

/** The columns a profile save writes; résumé columns are written separately. */
export type ProfileValues = Omit<
  ProfileRow,
  | 'userId'
  | 'resumeKey'
  | 'resumeFileName'
  | 'resumeSizeBytes'
  | 'resumeUploadedAt'
  | 'createdAt'
  | 'updatedAt'
>;

export interface ResumeColumns {
  readonly key: string;
  readonly fileName: string;
  readonly sizeBytes: number;
  readonly uploadedAt: Date;
}

export interface StoredProfile {
  readonly country: Profile['country'];
  /** Undefined until the user first saves a profile or uploads a résumé. */
  readonly row: ProfileRow | undefined;
}

export interface ProfilesRepository {
  /** The user's country and profile row; undefined if the user doesn't exist or is deleted. */
  find(userId: UserId): Promise<StoredProfile | undefined>;
  /** Saves the profile and the user's country together. */
  save(userId: UserId, country: Profile['country'], values: ProfileValues): Promise<ProfileRow>;
  /**
   * Sets or clears the résumé and returns the key it replaced. Creates an empty profile row
   * (written with `keyVersion`) if there is none.
   */
  setResume(
    userId: UserId,
    resume: ResumeColumns | null,
    keyVersion: number,
  ): Promise<{ readonly previousKey: string | null }>;
}

function resumeColumns(resume: ResumeColumns | null) {
  return resume === null
    ? { resumeKey: null, resumeFileName: null, resumeSizeBytes: null, resumeUploadedAt: null }
    : {
        resumeKey: resume.key,
        resumeFileName: resume.fileName,
        resumeSizeBytes: resume.sizeBytes,
        resumeUploadedAt: resume.uploadedAt,
      };
}

export function createProfilesRepository(db: Database): ProfilesRepository {
  return {
    async find(userId) {
      const [found] = await db
        .select({ country: users.country, row: profiles })
        .from(users)
        .leftJoin(profiles, eq(profiles.userId, users.id))
        .where(and(eq(users.id, userId), isNull(users.deletedAt)))
        .limit(1);
      return found === undefined
        ? undefined
        : { country: found.country, row: found.row ?? undefined };
    },

    save(userId, country, values) {
      return db.transaction(async (tx) => {
        await tx.update(users).set({ country }).where(eq(users.id, userId));
        const [row] = await tx
          .insert(profiles)
          .values({ userId, ...values })
          .onConflictDoUpdate({
            target: profiles.userId,
            set: { ...values, updatedAt: new Date() },
          })
          .returning();
        if (row === undefined) throw new Error('profile upsert returned no row');
        return row;
      });
    },

    setResume(userId, resume, keyVersion) {
      return db.transaction(async (tx) => {
        const [current] = await tx
          .select({ key: profiles.resumeKey })
          .from(profiles)
          .where(eq(profiles.userId, userId))
          .for('update');
        const columns = resumeColumns(resume);
        await tx
          .insert(profiles)
          .values({ userId, keyVersion, ...columns })
          .onConflictDoUpdate({
            target: profiles.userId,
            set: { ...columns, updatedAt: new Date() },
          });
        return { previousKey: current?.key ?? null };
      });
    },
  };
}
