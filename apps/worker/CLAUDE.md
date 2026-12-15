# apps/worker

Background worker process (BullMQ, M4). Runs TypeScript directly: `node src/main.ts`. How it works: [docs/architecture/background-jobs.md](../../docs/architecture/background-jobs.md).

## Rules

- Stateless: all state lives in Redis and Postgres; the process can be killed at any time.
- Every job is idempotent: running it twice has the same effect as once (store an idempotency key or check state before acting).
- Job and queue names are named constants in `packages/shared`, never inline strings.
- Retries use exponential backoff with jitter; failures after the last retry are logged with context and counted for alerting.
- External calls (email, AI) go through adapters with fakes for tests.
- Config only from `src/env.ts`; never log PII.
- Database access through `@trackfill/db`; the schema and migrations belong to `apps/api`.

## Queues

| Queue       | Jobs                               | Retries                                                         |
| ----------- | ---------------------------------- | --------------------------------------------------------------- |
| `reminders` | `send-reminder`, `sweep-reminders` | `send-reminder`: 6 attempts, exponential from 30 s, 20 % jitter |

## Layout

- `src/main.ts` wiring and shutdown · `src/handler.ts` routes jobs by name
- `src/reminders/` processor, sweep, store (Postgres and in-memory)
- `src/email/` senders (Mailpit, Resend) and templates; every value in HTML is escaped

## Tests

`pnpm test` (unit, fakes) and `pnpm test:integration` (Testcontainers: Postgres, Redis and real BullMQ workers).
