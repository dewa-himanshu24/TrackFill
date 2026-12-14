# apps/api

Fastify API. Runs TypeScript directly: `node src/main.ts`.

## Rules

- Layering: routes → services → repositories. Routes parse input and shape output; services hold business rules (unit-tested without HTTP or DB); repositories are the only code that touches the database.
- Every query is scoped by `user_id` in the repository layer; authorization denies by default.
- `src/app.ts` (`buildApp`) is the composition root: it receives all dependencies (logger now; db, clock and providers later). Tests build the app with fakes and call `app.inject`.
- Config only from `src/env.ts` (zod, fails fast). Add a new variable there, in `.env.example` with a comment, and in `docs/ops/environments.md`.
- Errors: typed error classes mapped to RFC 9457 problem+json (M1). Never leak stack traces.
- Every response carries `x-request-id`.
- Never log PII; extend `REDACTED_LOG_PATHS` in `packages/shared` and the redaction test when adding a sensitive field.

## Adding an endpoint

TODO (M1): written with the first real endpoint (route file, zod schemas in `packages/shared`, service, repository, tests, OpenAPI).

## Coverage

80% lines on `src/services/**` (enforced by `pnpm test:coverage`).
