/** In-memory billing repository (ADRs 0020, 0022); paid periods feed the jobs fake's Pro state. */
import type { UserId } from '@trackfill/shared';

import type {
  BillingCustomer,
  BillingRepository,
  BillingUnitOfWork,
  SubscriptionRow,
  WebhookEventRow,
} from '../repositories/billing-repository.ts';
import type { JobRow } from '../repositories/jobs-repository.ts';
import { fakeJobAccess, type ProPeriods } from './fake-access.ts';

const done = <T>(value: T): Promise<T> => Promise.resolve(value);

export interface FakeBilling {
  readonly subscriptions: Map<string, SubscriptionRow>;
  readonly events: Map<string, WebhookEventRow>;
  readonly customers: Map<UserId, BillingCustomer>;
  readonly unitOfWork: BillingUnitOfWork;
}

const latestEnd = (rows: readonly SubscriptionRow[]) =>
  rows
    .map((row) => row.currentPeriodEnd)
    .filter((end): end is Date => end !== null)
    .sort((a, b) => b.getTime() - a.getTime())[0];

interface Rows {
  readonly subscriptions: Map<string, SubscriptionRow>;
  readonly events: Map<string, WebhookEventRow>;
  readonly ofUser: (userId: string) => SubscriptionRow[];
}

function webhookQueries(rows: Rows, syncPro: (userId: string) => void) {
  const { subscriptions, events, ofUser } = rows;
  return {
    findByRef: (provider: string, ref: string) =>
      done(
        [...subscriptions.values()].find(
          (row) => row.provider === provider && row.providerRef === ref,
        ),
      ),
    latestPassEnd: (userId: string, excludeId: string) =>
      done(
        latestEnd(ofUser(userId).filter((row) => row.kind === 'pass' && row.id !== excludeId)) ??
          null,
      ),
    updateSubscription(id: string, patch: Partial<SubscriptionRow>) {
      const row = subscriptions.get(id);
      if (row !== undefined) {
        subscriptions.set(id, { ...row, ...patch });
        syncPro(row.userId);
      }
      return done(undefined);
    },
    insertEvent(input: Parameters<BillingRepository['insertEvent']>[0]) {
      const key = `${input.provider}:${input.eventId}`;
      if (events.has(key)) return done(false);
      events.set(key, { processedAt: null, ...input } as WebhookEventRow);
      return done(true);
    },
    findEvent: (provider: string, eventId: string) => done(events.get(`${provider}:${eventId}`)),
    markProcessed(id: string, at: Date) {
      for (const [key, row] of events) {
        if (row.id === id) events.set(key, { ...row, processedAt: at });
      }
      return done(undefined);
    },
  };
}

export function fakeBilling(jobs: ReadonlyMap<string, JobRow>, proUntil: ProPeriods): FakeBilling {
  const subscriptions = new Map<string, SubscriptionRow>();
  const events = new Map<string, WebhookEventRow>();
  const customers = new Map<UserId, BillingCustomer>();
  const ofUser = (userId: string) =>
    [...subscriptions.values()].filter((row) => row.userId === userId);
  const paid = (userId: string) => ofUser(userId).filter((row) => row.currentPeriodEnd !== null);
  const running = (userId: string, now: Date) =>
    paid(userId).filter((row) => (row.currentPeriodEnd ?? now) > now);
  const syncPro = (userId: string) => {
    const end = latestEnd(ofUser(userId));
    if (end === undefined) proUntil.delete(userId as UserId);
    else proUntil.set(userId as UserId, end);
  };

  const repository: BillingRepository = {
    lockUser: () => done(undefined),
    customer: (userId) => done(customers.get(userId)),
    hasPro: (userId, now) => done(running(userId, now).length > 0),
    access: (userId, now) => done(fakeJobAccess(jobs.values(), proUntil, userId, now)),
    current: (userId) =>
      done(
        paid(userId).sort(
          (a, b) => (latestEnd([b])?.getTime() ?? 0) - (latestEnd([a])?.getTime() ?? 0),
        )[0],
      ),
    runningSubscription: (userId, now) =>
      done(running(userId, now).find((row) => row.kind === 'subscription')),
    paidSubscriptionRefs: (userId) =>
      done(
        paid(userId)
          .filter((row) => row.kind === 'subscription')
          .map((row) => row.providerRef),
      ),
    insertSubscription(input) {
      const row = {
        interval: null,
        currentPeriodEnd: null,
        cancelAtPeriodEnd: false,
        lastEventAt: null,
        createdAt: new Date(),
        updatedAt: new Date(),
        ...input,
      } as SubscriptionRow;
      subscriptions.set(row.id, row);
      return done(row);
    },
    ...webhookQueries({ subscriptions, events, ofUser }, syncPro),
  };

  // No rollback: unit tests check a failing apply's error; Postgres tests cover the rollback.
  return { subscriptions, events, customers, unitOfWork: (work) => work(repository) };
}
