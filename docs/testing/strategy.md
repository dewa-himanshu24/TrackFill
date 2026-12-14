# Testing strategy

Test layers, what each covers, and coverage targets (PROMPT.md §6).

| Layer         | Tool                                | Covers                                                                                | Status           |
| ------------- | ----------------------------------- | ------------------------------------------------------------------------------------- | ---------------- |
| Unit          | Vitest                              | Services, plan limits, quotas, money, field matching, dates and time zones            | Running since M0 |
| Parsers       | Vitest + jsdom                      | Every fixture produces its expected snapshot; JSON-LD and fallback parsers            | M2               |
| Autofill      | Vitest + jsdom                      | Fill results on form fixtures, React-controlled inputs, per-country synonyms          | M3               |
| Integration   | Vitest + Testcontainers             | API routes against real Postgres and Redis, auth, user scoping, webhooks, reminders   | M1               |
| E2E web       | Playwright                          | Sign in, create/move/delete job, reminder, upgrade, export, delete; axe on every page | M1               |
| E2E extension | Playwright with the built extension | Save from a fixture page, duplicates, autofill on a fixture form                      | M2               |
| Contract      | zod                                 | API responses validated against shared schemas                                        | M1               |

## Rules

- Coverage: at least 80% of lines in `packages/shared`, `packages/parsers` and API services (`apps/api/src/services`), enforced by `pnpm test:coverage`. UI has no threshold, but critical flows need E2E tests.
- Every bug fix starts with a failing test.
- Tests run offline: fixtures, MSW and fakes; never real job sites, payment, email or AI APIs.
- A dedicated security suite (M1 onward): authorization scoping, rate limits, webhook signature rejection, log redaction.
- `pnpm db:seed` creates realistic fake data (M1).

## Running

```bash
pnpm test            # all unit tests
pnpm test:coverage   # with coverage thresholds (what CI runs)
```

## What M0 tests

- `packages/config`: the ESLint setup turns on the rules §5.0 requires.
- `packages/shared`: env validation fails fast and never echoes values.
- `packages/parsers`: text normalization; no fixture contains an email address or Indian phone number.
- `apps/api`: `/healthz`, request ids, env validation, log redaction.
- `apps/worker`: env validation, log redaction.
- `apps/web`, `apps/extension`: the shells render.
