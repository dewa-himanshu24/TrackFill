/**
 * The only code that reads or writes `subscriptions` and `webhook_events` (ADRs 0020, 0022).
 * Functions for a signed-in user take the user id first and filter by it (ADR 0009). Webhook
 * functions find a row by the provider's id instead: a webhook has no session, and the row was
 * written for its user at checkout, so the provider id is what ties an event to a user.
 */
import { type Database, subscriptions, users, webhookEvents } from '@trackfill/db';
import type { UserId } from '@trackfill/shared';
import { and, desc, eq, gt, isNotNull, max, ne, sql } from 'drizzle-orm';

import { hasPro, type JobAccess, jobAccess } from './plan-queries.ts';

export type SubscriptionRow = typeof subscriptions.$inferSelect;
type NewSubscriptionRow = typeof subscriptions.$inferInsert;
export type WebhookEventRow = typeof webhookEvents.$inferSelect;
type NewWebhookEventRow = typeof webhookEvents.$inferInsert;
export type SubscriptionPatch = Partial<
  Pick<
    SubscriptionRow,
    'status' | 'currentPeriodEnd' | 'cancelAtPeriodEnd' | 'lastEventAt' | 'updatedAt'
  >
>;

export interface BillingCustomer {
  readonly name: string;
  readonly email: string;
  readonly country: 'IN' | 'US';
}

export interface BillingRepository {
  /** Serializes one user's checkouts inside the current transaction. */
  lockUser(userId: UserId): Promise<void>;
  customer(userId: UserId): Promise<BillingCustomer | undefined>;
  hasPro(userId: UserId, now: Date): Promise<boolean>;
  access(userId: UserId, now: Date): Promise<JobAccess>;
  /** The paid row whose period ends last: the one paying for Pro now, or the last one that did. */
  current(userId: UserId): Promise<SubscriptionRow | undefined>;
  /** A renewing subscription with a paid period running past `now`. */
  runningSubscription(userId: UserId, now: Date): Promise<SubscriptionRow | undefined>;
  /** Provider ids of the user's subscriptions that were ever paid. */
  paidSubscriptionRefs(userId: UserId): Promise<string[]>;
  insertSubscription(row: NewSubscriptionRow): Promise<SubscriptionRow>;

  // Webhooks: by provider id (see the note above).
  findByRef(provider: string, ref: string): Promise<SubscriptionRow | undefined>;
  /** The latest end of the user's other passes, to extend a running pass (ADR 0020). */
  latestPassEnd(userId: string, excludeId: string): Promise<Date | null>;
  updateSubscription(id: string, patch: SubscriptionPatch): Promise<void>;
  /** Records an event; false when it was already recorded (a duplicate delivery). */
  insertEvent(row: NewWebhookEventRow): Promise<boolean>;
  findEvent(provider: string, eventId: string): Promise<WebhookEventRow | undefined>;
  markProcessed(id: string, at: Date): Promise<void>;
}

export type BillingUnitOfWork = <T>(
  work: (repository: BillingRepository) => Promise<T>,
) => Promise<T>;

type Executor = Pick<Database, 'select' | 'insert' | 'update' | 'execute'>;

async function first<T>(rows: Promise<T[]>): Promise<T | undefined> {
  const [row] = await rows;
  return row;
}

function userQueries(db: Executor) {
  const owned = (userId: UserId) => eq(subscriptions.userId, userId);
  return {
    async lockUser(userId: UserId) {
      await db.execute(
        sql`select pg_advisory_xact_lock(hashtextextended(${`billing:${userId}`}, 0))`,
      );
    },
    customer: (userId: UserId) =>
      first(
        db
          .select({ name: users.name, email: users.email, country: users.country })
          .from(users)
          .where(eq(users.id, userId))
          .limit(1),
      ),
    hasPro: (userId: UserId, now: Date) => hasPro(db, userId, now),
    access: (userId: UserId, now: Date) => jobAccess(db, userId, now),
    current: (userId: UserId) =>
      first(
        db
          .select()
          .from(subscriptions)
          .where(and(owned(userId), isNotNull(subscriptions.currentPeriodEnd)))
          .orderBy(desc(subscriptions.currentPeriodEnd), desc(subscriptions.id))
          .limit(1),
      ),
    runningSubscription: (userId: UserId, now: Date) =>
      first(
        db
          .select()
          .from(subscriptions)
          .where(
            and(
              owned(userId),
              eq(subscriptions.kind, 'subscription'),
              gt(subscriptions.currentPeriodEnd, now),
            ),
          )
          .orderBy(desc(subscriptions.currentPeriodEnd))
          .limit(1),
      ),
    async paidSubscriptionRefs(userId: UserId) {
      const rows = await db
        .select({ ref: subscriptions.providerRef })
        .from(subscriptions)
        .where(
          and(
            owned(userId),
            eq(subscriptions.kind, 'subscription'),
            isNotNull(subscriptions.currentPeriodEnd),
          ),
        );
      return rows.map((row) => row.ref);
    },
  };
}

function webhookQueries(db: Executor) {
  return {
    findByRef: (provider: string, ref: string) =>
      first(
        db
          .select()
          .from(subscriptions)
          .where(and(eq(subscriptions.provider, provider), eq(subscriptions.providerRef, ref)))
          .limit(1),
      ),
    async latestPassEnd(userId: string, excludeId: string) {
      const [row] = await db
        .select({ end: max(subscriptions.currentPeriodEnd) })
        .from(subscriptions)
        .where(
          and(
            eq(subscriptions.userId, userId),
            eq(subscriptions.kind, 'pass'),
            ne(subscriptions.id, excludeId),
          ),
        );
      return row?.end ?? null;
    },
    async updateSubscription(id: string, patch: SubscriptionPatch) {
      await db.update(subscriptions).set(patch).where(eq(subscriptions.id, id));
    },
    async insertEvent(row: NewWebhookEventRow) {
      const inserted = await db
        .insert(webhookEvents)
        .values(row)
        .onConflictDoNothing({ target: [webhookEvents.provider, webhookEvents.eventId] })
        .returning({ id: webhookEvents.id });
      return inserted.length > 0;
    },
    findEvent: (provider: string, eventId: string) =>
      first(
        db
          .select()
          .from(webhookEvents)
          .where(and(eq(webhookEvents.provider, provider), eq(webhookEvents.eventId, eventId)))
          .limit(1),
      ),
    async markProcessed(id: string, at: Date) {
      await db.update(webhookEvents).set({ processedAt: at }).where(eq(webhookEvents.id, id));
    },
  };
}

function createBillingRepository(db: Executor): BillingRepository {
  return {
    ...userQueries(db),
    ...webhookQueries(db),
    async insertSubscription(row) {
      const [inserted] = await db.insert(subscriptions).values(row).returning();
      if (inserted === undefined) throw new Error('subscription insert returned nothing');
      return inserted;
    },
  };
}

export function createBillingUnitOfWork(db: Database): BillingUnitOfWork {
  return (work) => db.transaction((tx) => work(createBillingRepository(tx)));
}
