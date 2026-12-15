# Background jobs

Worker, queues, reminders, retries and idempotency. Decisions: [ADR 0017](../planning/decisions/0017-reminder-scheduling.md) (scheduling), [ADR 0018](../planning/decisions/0018-email-delivery.md) (email), [ADR 0019](../planning/decisions/0019-extension-reminder-notifications.md) (Chrome notifications).

## Queues

One BullMQ queue, `reminders` (`QUEUES.reminders` in `packages/shared/src/reminders.ts`), served by `apps/worker` with concurrency 5. Job names are constants in `REMINDER_JOBS`:

| Job               | Added by                                                           | Does                                                         |
| ----------------- | ------------------------------------------------------------------ | ------------------------------------------------------------ |
| `send-reminder`   | The API when a reminder is set or moved; the sweep when one is due | Sends one reminder (`src/reminders/process-reminder.ts`)     |
| `sweep-reminders` | A BullMQ job scheduler, every 5 minutes                            | Recovers lost and stuck reminders (`src/reminders/sweep.ts`) |

`send-reminder` job ids are `reminderJobId(id, dueAt)` = `<reminder id>-<due time in ms>`, so adding the same reminder twice is ignored, and a moved reminder gets a new id. Completed jobs are kept 7 days, failed ones 30.

## Reminders

A reminder is a row in `reminders` (one pending per job, a date and an optional note). Its `due_at` is 9:00 on that date in the user's time zone, computed with `Temporal` in `apps/api/src/reminder-time.ts`, so daylight-saving changes are handled. The row is the source of truth; the delayed BullMQ job only wakes the worker at `due_at`.

- **Set or change**: the API cancels the old row and inserts a new one in one transaction, then (after commit) removes the old wake-up and adds the new one.
- **Cancel**: status `cancelled`, wake-up removed. A wake-up that is missed (Redis down) is harmless: the worker finds nothing to claim.
- **Delete the job**: the row goes with it (cascade).
- **Time zone change**: every pending reminder is moved to 9:00 in the new zone.
- **Send**: the worker claims the row (`pending → sending`, only if `due_at <= now`), emails it unless something rules that out, then marks it `sent` and writes a `reminder-sent` timeline event in one transaction. The extension then shows it as a Chrome notification.

Status: `pending → sending → sent | failed`, `pending → cancelled`, `sending → pending` (a retry or the sweep).

## Retries and backoff

`send-reminder` runs up to 6 times with exponential backoff and 20 % jitter starting at 30 seconds (`REMINDER_RETRY`). Before each retry the reminder goes back to `pending`. A message the provider rejects (4xx other than 429) is not retried.

## Idempotency

- **One send per reminder**: the claim is one conditional update, so two workers, a duplicate wake-up or a retry after success find nothing to claim.
- **One email per reminder**: the email carries the idempotency key `reminder-<id>`, which Resend honours for 24 hours, covering a crash between sending and recording.
- **Sweep**: re-adding a waiting reminder is a no-op (same job id).

## Failure handling

- **Email can't be sent** (kill switch off, the user turned emails off, 20 a day used, provider rejected it, or still failing on the last attempt): the reminder is still marked `sent` with no `email_sent_at`, so the notification shows. Logged as `reminder_email_skipped` or `reminder_email_failed` with the reminder id, never the address.
- **Anything else fails on the last attempt** (for example the database): the reminder becomes `failed`, logged as `reminder_failed`.
- **The worker dies mid-send**: the sweep returns reminders stuck in `sending` for 15 minutes to `pending` and queues them again.
- **A wake-up is lost** (Redis flushed, or the API couldn't queue it): the sweep queues every overdue pending reminder.

Tests: unit tests in `apps/worker/src/**` with fakes; `apps/worker/test/integration/` runs two real workers against Postgres and Redis (fires once, not after cancel or delete, sweep recovery); `apps/api/test/integration/reminders.test.ts` checks scheduling against the real queue.
