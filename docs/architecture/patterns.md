# Design patterns

The patterns from [PROMPT.md](../../PROMPT.md) §5.0.1, with where each lives in the code and why. A row is filled in when the pattern is first built; patterns not listed there need an ADR before use.

| Pattern                                                 | Where in the code                                                      | Milestone  |
| ------------------------------------------------------- | ---------------------------------------------------------------------- | ---------- |
| Layered architecture (routes → services → repositories) | TODO                                                                   | M1         |
| Repository                                              | TODO                                                                   | M1         |
| Dependency injection via one composition root           | `apps/api/src/app.ts` (`buildApp` takes its dependencies); grows in M1 | M0, M1     |
| Adapter (billing, email, LLM, storage, clock)           | TODO                                                                   | M3–M6      |
| Factory (provider by env and country)                   | TODO                                                                   | M4–M6      |
| Strategy (site parsers, per-country matchers)           | TODO                                                                   | M2, M3     |
| Registry (`packages/parsers/sites/*`)                   | TODO                                                                   | M2         |
| Chain of responsibility (JSON-LD → site → fallback)     | TODO                                                                   | M2         |
| Result type                                             | TODO                                                                   | M2         |
| State machine (job stage, subscription, reminder)       | TODO                                                                   | M1, M4, M5 |
| Observer / domain events                                | TODO                                                                   | M1         |
| Producer–consumer queue                                 | TODO                                                                   | M4         |
| Retry with backoff and jitter                           | TODO                                                                   | M4         |
| Idempotency key                                         | TODO                                                                   | M1, M4, M5 |
| Facade (`apiClient`)                                    | TODO                                                                   | M1, M2     |
| Custom hooks + server-state cache + optimistic updates  | TODO                                                                   | M1         |
| Typed message passing (extension)                       | TODO                                                                   | M2         |
| Shared contracts (zod)                                  | `packages/shared` (env schemas so far)                                 | M0 onward  |
