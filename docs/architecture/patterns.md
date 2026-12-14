# Design patterns

The patterns from [PROMPT.md](../../PROMPT.md) §5.0.1, with where each lives in the code and why. A row is filled in when the pattern is first built; patterns not listed there need an ADR before use.

| Pattern                                                 | Where in the code                                                                                                                        | Milestone  |
| ------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- | ---------- |
| Layered architecture (routes → services → repositories) | `apps/api/src/routes/` → `services/` → `repositories/`; routes parse and shape, services hold rules, repositories hold SQL               | M1         |
| Repository                                              | `apps/api/src/repositories/jobs-repository.ts`, `users-repository.ts`; every function takes the user id                                  | M1         |
| Dependency injection via one composition root           | `apps/api/src/container.ts` builds real dependencies; `buildApp(deps)` in `app.ts` takes them; tests pass fakes (`src/testing/fakes.ts`) | M0, M1     |
| Adapter (billing, email, LLM, storage, clock)           | TODO                                                                                                                                     | M3–M6      |
| Factory (provider by env and country)                   | TODO                                                                                                                                     | M4–M6      |
| Strategy (site parsers, per-country matchers)           | Each `SiteEntry.parse` in `packages/parsers/src/sites/*.ts` is a strategy for one board, chosen by `findSite(url)`                       | M2, M3     |
| Registry (`packages/parsers/sites/*`)                   | `SITES` in `packages/parsers/src/sites/index.ts`: domains, in-page UI, parser, fixtures; the manifest's host permissions come from it    | M2         |
| Chain of responsibility (JSON-LD → site → fallback)     | `parseJobPage` in `packages/parsers/src/pipeline.ts`: each stage fills the fields the earlier ones missed                                | M2         |
| Result type                                             | `ParseResult` (`ok`, fields, `missing`, `missingRequired`) in `packages/parsers`; extension message replies are `{ kind }` unions        | M2         |
| State machine (job stage, subscription, reminder)       | Job stage: `transitionStage` in `packages/shared/src/stages.ts` (subscription M5, reminder M4)                                           | M1, M4, M5 |
| Observer / domain events                                | `apps/api/src/events.ts` (`EventBus`); `job.stageChanged` is published after the transaction commits                                     | M1         |
| Producer–consumer queue                                 | TODO                                                                                                                                     | M4         |
| Retry with backoff and jitter                           | TODO                                                                                                                                     | M4         |
| Idempotency key                                         | `apps/api/src/idempotency.ts` (Redis reservation, 24 h) used by `createJob`; duplicate postings by `url_hash`                            | M1, M4, M5 |
| Facade (`apiClient`)                                    | Web: `apps/web/src/lib/api-client.ts` and `lib/api.ts`. Extension: `apps/extension/lib/api.ts` (bearer token, one retry after 401)       | M1, M2     |
| Custom hooks + server-state cache + optimistic updates  | `apps/web/src/features/jobs/queries.ts`: TanStack Query hooks; moves, edits and deletes are optimistic with rollback                     | M1         |
| Typed message passing (extension)                       | `apps/extension/lib/protocol.ts`: zod request and reply schemas, checked in the service worker and by every sender                       | M2         |
| Shared contracts (zod)                                  | `packages/shared`: env, jobs, stages, problems, pagination, users; used for API validation, OpenAPI and web response checks              | M0 onward  |
