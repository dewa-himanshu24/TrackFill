# apps/worker

Background worker process (BullMQ from M4). Runs TypeScript directly: `node src/main.ts`.

## Rules

- Stateless: all state lives in Redis and Postgres; the process can be killed at any time.
- Every job is idempotent: running it twice has the same effect as once (store an idempotency key or check state before acting).
- Job and queue names are named constants in `packages/shared`, never inline strings.
- Retries use exponential backoff with jitter; failures after the last retry are logged with context and counted for alerting.
- External calls (email, AI) go through adapters with fakes for tests.
- Config only from `src/env.ts`; never log PII.

TODO (M4): queue list, job naming scheme, retry settings per queue.
