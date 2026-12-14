# apps/api

Fastify API. Runs TypeScript directly: `node src/main.ts`.

## Rules

- Layering: routes → services → repositories. Routes parse input and shape output; services hold business rules (unit-tested without HTTP or DB); repositories are the only code that touches the database.
- Every query is scoped by `user_id` in the repository layer; authorization denies by default.
- `src/container.ts` builds the real dependencies and `src/app.ts` (`buildApp`) receives them all (logger, database, Redis, auth, clock, ids, events). Tests build the app with fakes and call `app.inject`.
- Config only from `src/env.ts` (zod, fails fast). Add a new variable there, in `.env.example` with a comment, and in `docs/ops/environments.md`.
- Errors: typed error classes (`src/errors.ts`) mapped to RFC 9457 problem+json by `src/plugins/error-handler.ts`. Never leak stack traces.
- Every response carries `x-request-id`.
- Never log PII; extend `REDACTED_LOG_PATHS` in `packages/shared` and the redaction test when adding a sensitive field.

## Adding an endpoint

Follow `src/routes/jobs.ts` as the example.

1. **Contract**: request and response zod schemas in `packages/shared/src/` (exported from its `index.ts`). The web app validates responses with the same schemas.
2. **Repository**: add the query to `src/repositories/*`; every function takes `userId` and filters on it (ADR 0009).
3. **Service**: the business rule in `src/services/*` as a plain function over its dependencies (unit of work, clock, ids, events). Throw typed errors from `src/errors.ts`; never return HTTP details.
4. **Route**: one function per route in `src/routes/*`, registered inside the authenticated scope in `app.ts`. Give it `schema` (params, query, body, headers, `response`) and `tags`; it then validates input and appears in OpenAPI at `/docs`. Get the user with `currentUserId(request)`.
5. **Wiring**: new dependencies go in `src/container.ts` (real) and `src/testing/fakes.ts` (fake).
6. **Tests**: service unit tests with fakes (coverage gate on `src/services/**`); an integration test in `test/integration/` against Testcontainers; add the endpoint to `scoping.test.ts` if it touches user data.
7. **Docs**: a row in `docs/api/endpoints.md`.

## Coverage

80% lines on `src/services/**` (enforced by `pnpm test:coverage`).
