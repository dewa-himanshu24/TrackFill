/**
 * Applies verified payment webhooks (ADR 0022): recorded once, applied to the row the provider id
 * names, and only if newer than the last event applied to it. The only code that grants or ends
 * Pro (ADR 0020).
 */
import { PASS_MONTHS, type SubscriptionStatus } from '@trackfill/shared';
import type { FastifyBaseLogger } from 'fastify';

import type {
  BillingEvent,
  BillingProvider,
  SubscriptionChange,
  WebhookHeaders,
} from '../billing/provider.ts';
import type { Clock } from '../clock.ts';
import { NotFoundError, WebhookSignatureError } from '../errors.ts';
import type { IdGenerator } from '../ids.ts';
import type {
  BillingRepository,
  BillingUnitOfWork,
  SubscriptionPatch,
  SubscriptionRow,
} from '../repositories/billing-repository.ts';

export interface BillingWebhookDependencies {
  readonly unitOfWork: BillingUnitOfWork;
  readonly provider: BillingProvider;
  readonly clock: Clock;
  readonly generateId: IdGenerator;
  readonly logger: FastifyBaseLogger;
}

export type WebhookOutcome = 'applied' | 'duplicate' | 'stale' | 'ignored' | 'unknown-ref';

/** Statuses before any payment; at the same timestamp they never replace a later one. */
const EARLY: ReadonlySet<SubscriptionStatus> = new Set(['created', 'authenticated']);

function addMonths(from: Date, months: number): Date {
  const end = new Date(from);
  end.setUTCMonth(end.getUTCMonth() + months);
  return end;
}

const later = (a: Date | null, b: Date) => (a !== null && a > b ? a : b);
const earlier = (a: Date | null, b: Date) => (a !== null && a < b ? a : b);

function statusFor(row: SubscriptionRow, event: BillingEvent, status: SubscriptionStatus) {
  const sameTime = row.lastEventAt?.getTime() === event.createdAt.getTime();
  return sameTime && EARLY.has(status) && !EARLY.has(row.status) ? row.status : status;
}

/** The paid period after the event; a pass starts at the end of any running pass. */
async function periodEndFor(
  repository: BillingRepository,
  row: SubscriptionRow,
  event: BillingEvent,
  change: SubscriptionChange,
): Promise<Date | null> {
  const period = change.period;
  switch (period.kind) {
    case 'paid':
      return later(row.currentPeriodEnd, period.end);
    case 'ended':
      return row.currentPeriodEnd === null ? null : earlier(row.currentPeriodEnd, period.at);
    case 'pass-paid': {
      // Already applied (a replay): paying once extends once.
      if (row.currentPeriodEnd !== null) return row.currentPeriodEnd;
      const running = await repository.latestPassEnd(row.userId, row.id);
      return addMonths(later(running, event.createdAt), PASS_MONTHS);
    }
    case 'keep':
      return row.currentPeriodEnd;
  }
}

async function applyEvent(
  deps: BillingWebhookDependencies,
  repository: BillingRepository,
  event: BillingEvent,
): Promise<WebhookOutcome> {
  const change = event.change;
  if (change === undefined) return 'ignored';
  const row = await repository.findByRef(deps.provider.name, change.ref);
  if (row === undefined) {
    deps.logger.warn(
      { eventId: event.id, type: event.type },
      'webhook for an unknown subscription',
    );
    return 'unknown-ref';
  }
  if (row.lastEventAt !== null && event.createdAt < row.lastEventAt) return 'stale';
  const patch: SubscriptionPatch = {
    status: statusFor(row, event, change.status),
    currentPeriodEnd: await periodEndFor(repository, row, event, change),
    lastEventAt: event.createdAt,
    updatedAt: deps.clock.now(),
  };
  await repository.updateSubscription(row.id, patch);
  return 'applied';
}

function parse(deps: BillingWebhookDependencies, rawBody: Buffer, headers: WebhookHeaders) {
  try {
    return deps.provider.parseWebhook(rawBody, headers);
  } catch (error) {
    if (error instanceof WebhookSignatureError) {
      // Never log the payload: it is unverified and may hold customer details.
      deps.logger.warn({ provider: deps.provider.name, reason: error.message }, 'webhook_rejected');
    }
    throw error;
  }
}

/** Verifies, records and applies one delivery, in one transaction. */
async function handleWebhook(
  deps: BillingWebhookDependencies,
  rawBody: Buffer,
  headers: WebhookHeaders,
): Promise<WebhookOutcome> {
  const event = parse(deps, rawBody, headers);
  const context = { provider: deps.provider.name, type: event.type, eventId: event.id };
  try {
    const outcome = await deps.unitOfWork(async (repository) => {
      const now = deps.clock.now();
      const id = deps.generateId();
      const recorded = await repository.insertEvent({
        id,
        provider: deps.provider.name,
        eventId: event.id,
        type: event.type,
        payload: event.payload,
        receivedAt: now,
      });
      if (!recorded) return 'duplicate';
      const applied = await applyEvent(deps, repository, event);
      await repository.markProcessed(id, now);
      return applied;
    });
    deps.logger.info(
      { ...context, outcome },
      outcome === 'duplicate' ? 'webhook_duplicate' : 'webhook_received',
    );
    return outcome;
  } catch (error) {
    deps.logger.error({ ...context, err: error }, 'webhook_failed');
    throw error;
  }
}

/** Applies a stored event again (runbook); safe because applying respects event order. */
async function replayWebhook(
  deps: BillingWebhookDependencies,
  eventId: string,
): Promise<WebhookOutcome> {
  return deps.unitOfWork(async (repository) => {
    const stored = await repository.findEvent(deps.provider.name, eventId);
    if (stored === undefined) throw new NotFoundError('No stored event with that id');
    const outcome = await applyEvent(
      deps,
      repository,
      deps.provider.readEvent(eventId, stored.payload),
    );
    await repository.markProcessed(stored.id, deps.clock.now());
    return outcome;
  });
}

export function createBillingWebhooks(deps: BillingWebhookDependencies) {
  return {
    handle: (rawBody: Buffer, headers: WebhookHeaders) => handleWebhook(deps, rawBody, headers),
    replay: (eventId: string) => replayWebhook(deps, eventId),
  };
}

export type BillingWebhooks = ReturnType<typeof createBillingWebhooks>;
