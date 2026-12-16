/**
 * Runbook: applies a stored payment webhook again (ADR 0022), e.g. after fixing a bug in how an
 * event type is applied. Safe to repeat: events apply only if newer than the row's last event,
 * and a pass is extended once. Usage: `pnpm --filter @trackfill/api webhooks:replay <event-id>`.
 * Against any database but local Docker, run it only with approval (PROMPT.md §0.1).
 */
import { createDatabase } from '@trackfill/db';

import { systemClock } from '../clock.ts';
import { billingProvider } from '../container.ts';
import { loadApiEnv } from '../env.ts';
import { generateId } from '../ids.ts';
import { createLogger } from '../logger.ts';
import { createBillingUnitOfWork } from '../repositories/billing-repository.ts';
import { createBillingWebhooks } from '../services/billing-webhooks.ts';

const eventId = process.argv[2];
if (eventId === undefined || eventId.length === 0) {
  process.stderr.write('Usage: webhooks:replay <event-id>\n');
  process.exit(2);
}

const env = loadApiEnv(process.env);
const logger = createLogger({ level: env.LOG_LEVEL, service: 'webhook-replay' });
const handle = createDatabase(env.DATABASE_URL);
try {
  const webhooks = createBillingWebhooks({
    unitOfWork: createBillingUnitOfWork(handle.db),
    provider: billingProvider(env).provider,
    clock: systemClock,
    generateId,
    logger,
  });
  const outcome = await webhooks.replay(eventId);
  process.stdout.write(`Replayed ${eventId}: ${outcome}\n`);
} finally {
  await handle.close();
}
