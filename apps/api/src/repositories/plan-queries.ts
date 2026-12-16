/**
 * Plan state read from the database (ADR 0020): Pro is derived from `subscriptions`, and a free
 * user's editable jobs are the 30 most recently updated active ones. Used inside the jobs,
 * reminders and billing transactions, always scoped by user.
 */
import { type Database, jobs, subscriptions } from '@trackfill/db';
import { PLAN_LIMITS, type UserId } from '@trackfill/shared';
import { and, count, desc, eq, gt, ne } from 'drizzle-orm';

type Reader = Pick<Database, 'select'>;

export type JobAccess =
  | { readonly pro: true }
  | {
      readonly pro: false;
      /** Jobs not archived. */
      readonly activeCount: number;
      /** Ids of the active jobs a free user may still change. */
      readonly editable: ReadonlySet<string>;
    };

/** True while any subscription or pass has a paid period ending after `now`. */
export async function hasPro(db: Reader, userId: UserId, now: Date): Promise<boolean> {
  const [row] = await db
    .select({ id: subscriptions.id })
    .from(subscriptions)
    .where(and(eq(subscriptions.userId, userId), gt(subscriptions.currentPeriodEnd, now)))
    .limit(1);
  return row !== undefined;
}

export async function jobAccess(db: Reader, userId: UserId, now: Date): Promise<JobAccess> {
  if (await hasPro(db, userId, now)) return { pro: true };
  const active = and(eq(jobs.userId, userId), ne(jobs.stage, 'archived'));
  const [counted] = await db.select({ total: count() }).from(jobs).where(active);
  const editable = await db
    .select({ id: jobs.id })
    .from(jobs)
    .where(active)
    .orderBy(desc(jobs.updatedAt), desc(jobs.id))
    .limit(PLAN_LIMITS.free.activeJobs ?? 0);
  return {
    pro: false,
    activeCount: counted?.total ?? 0,
    editable: new Set(editable.map((row) => row.id)),
  };
}
