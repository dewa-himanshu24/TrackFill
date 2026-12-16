# Milestones

Purpose: task breakdown and status for each milestone in [PROMPT.md](../../PROMPT.md) §8.

Status legend: ✅ done · 🔄 in progress · ⏳ not started

## M0 – Foundation 🔄 (in review)

Branch: `m0-foundation`

### Plan

Decisions (each has an ADR in [decisions/](decisions/)):

- pnpm workspaces + Turborepo; Node 26 LTS pinned in `.nvmrc` and `engines`.
- TypeScript 6.0 (not 7.x): typescript-eslint, which the type-aware lint rules depend on, does not support 7.x yet.
- API and worker run TypeScript directly with Node's built-in type stripping (no build or `tsx` step). That means erasable syntax only and `.ts` import extensions.
- Internal packages ship TypeScript source (no build step); apps compile or strip them.
- Import boundaries with dependency-cruiser, unused code with knip, git hooks with lefthook (gitleaks + commitlint).
- License check through `pnpm licenses list`, with a strict allowlist for production dependencies.

Tasks:

- [x] Root tooling: workspace, Turborepo, Prettier, `.nvmrc`, `.gitignore`, `.editorconfig`
- [x] `packages/config`: shared tsconfig, ESLint flat config (strict-type-checked + rules from §5.0)
- [x] `packages/shared`: env parsing helper, `Result` type, log redaction list; tests
- [x] `packages/parsers`: text normalization helper; test
- [x] `apps/api`: Fastify app with env validation, pino logger with redaction, `/healthz`; tests
- [x] `apps/worker`: process with env validation, logger and graceful shutdown; test
- [x] `apps/web`: Vite + React + TanStack Router + Query + Tailwind shell; test
- [x] `apps/extension`: WXT + React popup shell; test
- [x] Docker Compose: Postgres, Redis, MinIO, Mailpit; `.env.example`
- [x] Checks: dependency-cruiser, knip, gitleaks hook, commitlint, license check, coverage thresholds
- [x] CI workflow, PR title check, Dependabot
- [x] `.claude/settings.json` guardrails; GitHub settings doc
- [x] Documentation skeleton (§7.7), root and per-app `CLAUDE.md`, README, CONTRIBUTING, CHANGELOG, ADRs

Risks:

- Docker isn't installed on the dev machine yet, so `docker compose` and Testcontainers can't be checked locally in M0.
- The branch isn't pushed (local only for now), so CI is checked by running the same commands locally, not on GitHub.

## M1 – Auth, data and tracker 🔄 (in review)

Branch: `m1-tracker` (stacked on `m0-foundation` until PR #1 is merged; rebased afterwards).

### Plan

Libraries (latest stable on 2026-12-14): drizzle-orm 0.45 + drizzle-kit 0.31 + pg, better-auth 1.7, fastify-type-provider-zod 7 + @fastify/swagger, @fastify/cors, @fastify/helmet, @fastify/rate-limit, ioredis, Testcontainers 12, Playwright 1.66 + @axe-core/playwright, @dnd-kit/core 6 + sortable 10, react-hook-form 7, @faker-js/faker.

Not installed after all (simpler without): **@fastify/cors**, because the API is same-site and needs no CORS (ADR 0010); **react-hook-form**, because the two job forms are small enough for plain state; **@faker-js/faker**, because the seed's 40 fake jobs come from short hand-written lists.

Tasks:

- [x] Shared contracts (`packages/shared`): job stage state machine, job/job-event schemas, branded ids, pagination and problem+json shapes
- [x] Database: Drizzle schema for users/auth tables, jobs, job_events; first migration; UUIDv7 ids; `db:migrate`, `db:seed`
- [x] API foundation: composition root with db, Redis, clock; problem+json errors; zod type provider; OpenAPI at `/docs` (non-production); `/readyz`; CORS, helmet, CSRF, rate limits
- [x] Auth: Better Auth with Google, cookie sessions, `TEST_AUTH` mode for `NODE_ENV=test` only
- [x] Jobs: repository (user-scoped), service (stage transitions, ordering, events, idempotent create), routes with cursor pagination
- [x] Web: `apiClient` facade, sign-in page, kanban (keyboard-accessible drag and drop, reorder), list view (search, filter, sort), card drawer with timeline and notes, optimistic updates with rollback, loading/empty/error states
- [x] Tests: unit (services, state machine, ordering), integration with Testcontainers (routes, auth, scoping suite), contract tests, Playwright E2E with axe, CI jobs for integration and E2E
- [x] Docs: `auth.md`, `db/schema.md`, `db/migrations.md`, `api/conventions.md`, `api/endpoints.md`, patterns, ADRs

### Summary

What was built:

- **Shared contracts** (`packages/shared`): branded ids, job and job-event schemas, the stage state machine, fractional order keys, URL normalization, pagination, problem+json and current-user shapes.
- **Database**: Drizzle schema for users (shared with Better Auth), sessions, accounts, verifications, jobs and job_events; migration `0000_init`; local-only guard on migrate and seed; seed of `demo@example.com` with 40 fake jobs. See [db/schema.md](../db/schema.md).
- **API**: composition root (`container.ts`); problem+json errors with request ids; zod type provider and OpenAPI at `/docs` outside production; `/readyz`; helmet, CSRF origin check, JSON-only bodies, Redis-backed rate limits; Better Auth with Google and 7-day cookie sessions; test sign-in only with `NODE_ENV=test`; jobs repository, service and routes with cursor pagination, duplicate detection, idempotency keys, per-user board lock and a timeline. See [api/endpoints.md](../api/endpoints.md).
- **Web**: `apiClient` facade; sign-in page and route guard; kanban with pointer and keyboard drag and drop and screen-reader announcements; list view with search, filters and sort in the URL; job drawer with stage menu, details, notes, timeline and delete; optimistic updates with rollback; loading, empty and error states; strings in one messages module.
- **Tests and CI**: unit tests, Testcontainers integration tests (auth, jobs, user scoping, contracts), Playwright end-to-end tests with axe on each page; new CI steps for integration and an E2E job.
- **Docs**: auth, schema, migrations, API conventions and endpoints, patterns, environments, tech stack, E2E testing, ADRs 0007–0010, `apps/api/CLAUDE.md` "Adding an endpoint".

Commands run on 2026-12-14 and their results:

| Command                                                                                                          | Result                                                                                                                                       |
| ---------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- |
| `pnpm check` (format, typecheck, lint, boundaries, unused, unit tests with coverage, integration, E2E, licenses) | Exit 0. 0 lint errors, 0 warnings                                                                                                            |
| `pnpm test:coverage`                                                                                             | 119 unit tests pass: api 50, web 30, shared 27, parsers 6, worker 3, config 2, extension 1. `apps/api/src/services` at 100% lines (gate 80%) |
| `pnpm test:integration`                                                                                          | 27 pass (auth, jobs, scoping, contracts) against Postgres 19 and Redis 8.12 in Testcontainers                                                |
| `pnpm test:e2e`                                                                                                  | 6 pass in Chrome with axe; also run 3 × `--repeat-each 3` (54 runs), all passing                                                             |
| `pnpm check:boundaries`                                                                                          | No violations (134 modules)                                                                                                                  |
| `pnpm check:unused`                                                                                              | Clean (only the known WXT warning)                                                                                                           |
| `pnpm check:licenses`                                                                                            | All allowed                                                                                                                                  |
| `pnpm build`                                                                                                     | Web initial JS 133 KB gzipped (budget 250 KB; 103 KB at M0); board chunk 18 KB, loaded separately                                            |
| `pnpm --filter @trackfill/api db:migrate` and `db:seed` on local Docker                                          | Migration applied; "Seeded 40 jobs for demo@example.com."                                                                                    |

`eslint-disable` and `@ts-expect-error`: none added. One lint configuration change, scoped to `apps/web/src/routes/**`: `@typescript-eslint/only-throw-error` allows TanStack Router's `Redirect` type, because the router redirects by throwing `redirect(...)` (a Response, not an Error). The rule stays on for everything else.

Bugs found by the new tests and fixed:

- Test sign-in sent a cookie that expired in 1970 (Better Auth's test helper gives seconds; it was read as milliseconds). Integration tests missed it because they copied the cookie by hand; the E2E suite caught it in a real browser. The auth integration test now checks the 7-day expiry.
- The board announced "X is over X" right after a card was picked up, replacing "Picked up X", and "Dropped X on X" when a card went back to its place. It now keeps the pickup announcement and says "X was not moved."

Review checklist ([review-checklist.md](review-checklist.md)): every item holds, with these notes.

- Retryable writes are idempotent: job creation has idempotency keys and URL duplicate detection; moves and edits set state, so repeating them is safe.
- Paid API calls: none in M1.
- Dependency licenses: axe-core and @axe-core/playwright are MPL-2.0, allowed as development-only (E2E tests), like lightningcss; listed in [tech-stack.md](../architecture/tech-stack.md).

Before you run M1 locally, update your `.env` (I don't read or edit it):

- `DATABASE_URL` port is now `54320` (compose maps Postgres there because 5432 is taken on this machine).
- Add `BETTER_AUTH_SECRET`: the API won't start without it. The placeholder in `.env.example` works locally.
- To sign in before Google is set up: `NODE_ENV=test` and `TEST_AUTH=true`, then use "Sign in as the demo user".
- For Google: create a client as in [auth.md](../auth.md#setting-up-a-google-oauth-client-local) and set `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET`.

Follow-ups:

- Rebase `m1-tracker` onto `main` once the M0 PR is merged.
- Google sign-in has only been checked up to "not configured" (the button is disabled with a message). The full Google round trip needs your OAuth client.
- Large boards: columns are memoized and cards render cheaply; not measured with 500 jobs in a browser yet (the seed has 40).

Out of M1 (later milestones): reminders on cards (M4), plan limits (M5), export/delete account (M7).

Risks:

- 500-card board responsiveness: needs memoized columns and, if measured slow, virtualization.
- Cookie auth across web (5173) and API (3000): solved in development by a Vite proxy so the API is same-origin; production needs both on one site (ADR in this milestone).

## M2 – Extension: save jobs ✅

Scope notes, settled from PROMPT.md on 2026-12-14:

- **"Mark as applied" is in M2.** It is part of §3.3 (Save a job), which M2 builds. A "Mark as applied" button in the popup and side panel works on every site, including LinkedIn (popup only). On boards whose registry entry allows in-page UI (Naukri, Instahyre, Wellfound, Cutshort), a one-click prompt appears after the user clicks that board's own apply button. The stage changes only when the user clicks the prompt, never automatically.
- **Indian ATS portals (Darwinbox, Keka, Zoho Recruit):** saving a job from them uses the generic paths (JSON-LD `JobPosting`, then the "Save this page" fallback). They get no site-specific parser in M2.

Branch: `m2-extension` (stacked on `m1-tracker` until PR #2 is merged).

### Plan

Decisions (ADRs 0011–0013):

- **Extension tokens** (ADR 0011): the web app's "Connect extension" page gets a one-time code (60 s, stored hashed in Redis) and hands it to the extension through `externally_connectable`. The extension swaps it at `POST /api/v1/extension/token` for an opaque 15-minute access token and a 30-day rotating refresh token, stored SHA-256-hashed in Postgres. Reusing a spent refresh token revokes the whole token family. Web sign-out and extension sign-out revoke tokens. Bearer requests skip the cookie CSRF check because they carry no cookies.
- **Plain-text descriptions** (ADR 0012, your choice): parsers turn description HTML into text with paragraphs and bullets kept as line breaks, so nothing is ever rendered as markup.
- **Parser pipeline and site registry** (ADR 0013): parsers run in the page on click, never on the server. JSON-LD `JobPosting` → site parser → generic fallback, merged field by field; each run reports its missing fields. Each site entry declares its id, domains, whether in-page UI is allowed, its parser and its fixtures. The manifest host list and content-script matches are generated from the registry.
- **Duplicates** (your choice): an exact URL match shows the existing job instead of saving; a same-company, similar-title match warns and offers "Save anyway".
- **No CORS plugin**: the extension reaches the API through its host permission for the web origin, which Chrome exempts from CORS; browsers get no cross-origin access at all (still "only the web app and extension").
- Parser failure telemetry: **not built in M2**. The user sees which fields were missing; reporting them (`reportParseFailure`) comes with Sentry in M7. Remote selector config ("may be shipped") is not built.

Tasks:

- [x] Shared contracts: extension code/token schemas, connect message, job lookup query and result
- [x] Parsers: types, HTML-to-text, JSON-LD parser, generic fallback, site registry, pipeline, fixture snapshot harness
- [x] Site parsers for Naukri, Instahyre, Wellfound, Cutshort, LinkedIn, written against scrubbed fixtures (`m2-parsers`)
- [x] API: `extension_tokens` table and migration, token service (issue, exchange, refresh with rotation, reuse detection, revoke), bearer auth beside cookies, revocation on sign-out, `GET /api/v1/jobs/lookup` (URL + fuzzy match)
- [x] Web: `/connect-extension` page that hands a code to the extension
- [x] Extension: permissions, background (token store and refresh, connect handler, offline queue with alarms), consent screen, popup and side panel (read page on open, editable form, duplicate notice, save, mark as applied, queued count, disconnect), in-page Save button in Shadow DOM for boards that allow it with SPA navigation handling, LinkedIn popup-only
- [x] Tests: parsers on fixtures, token service unit + integration (expiry, rotation, reuse, revocation, scoping), lookup, extension unit tests, Playwright with the built extension (connect, save from a local fixture page, duplicate)
- [x] Docs: `architecture/extension.md`, parser patterns in `architecture/patterns.md`, `testing/fixtures.md`, `testing/e2e.md`, `auth.md` (token handoff), endpoints, schema, ADRs

Fixtures needed from you (none in the repo yet): `fixtures/naukri/job-basic.html` (and `job-no-salary.html` if possible), `fixtures/instahyre/job-basic.html`, `fixtures/wellfound/job-basic.html`, `fixtures/cutshort/job-basic.html`, `fixtures/linkedin/job-basic.html` (a single `/jobs/view/…` posting). Until they arrive, those sites fall back to JSON-LD and the generic parser.

Risks:

- Site parsers and the in-page button's placement depend on fixtures; without them only the generic paths are tested.
- Chrome 137+ ignores `--load-extension`, so extension E2E runs in Playwright's Chromium.

### Summary

What was built:

- **Contracts** (`packages/shared`): extension code, token, revoke and connect-message schemas; job lookup query and result.
- **Parsers** (`packages/parsers`): JSON-LD `JobPosting` parser (including `@graph`, locations, remote, INR salaries in lakh grouping), generic fallback, HTML-to-text, the site registry with LinkedIn, Naukri, Instahyre, Wellfound and Cutshort entries, the JSON-LD → site → fallback pipeline, and a fixture snapshot harness. The five site parsers are stubs until fixtures are saved.
- **API**: `extension_tokens` table (migration `0001`), one-time codes in Redis, token exchange, rotation with reuse detection, revoke, bearer auth beside cookies (no cookie fallback, CSRF skipped), web sign-out revoking extension tokens, `GET /api/v1/jobs/lookup` (URL or similar company and title).
- **Web**: Extension page (`/connect-extension`) that hands a one-time code to the extension.
- **Extension**: consent screen; connect; popup (reads on open) and side panel (reads on click, asks for per-site access); editable form with missing-field notes; "Already saved" and similar-job warning with Save anyway; save; Mark as applied; offline queue with alarm and Sync now; Disconnect. In-page Save button in Shadow DOM on Naukri, Instahyre, Wellfound and Cutshort, following SPA navigation, with a Mark as applied prompt after the board's own apply button. Nothing on LinkedIn.
- **Tests and CI**: unit tests for the token manager, API client, queue, background handlers, board button and popup/side panel screens; API unit and integration tests for tokens and lookup; Playwright tests that load the built extension.
- **Docs**: `architecture/extension.md`, parser patterns, `testing/fixtures.md`, `testing/e2e.md`, auth token handoff, endpoints, schema, environments, ADRs 0011–0013, changelog.

Commands run on 2026-12-14 and their results:

| Command                                                        | Result                                                                                                                                                |
| -------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| `pnpm check`                                                   | Exit 0. 0 lint errors, 0 warnings                                                                                                                     |
| `pnpm test:coverage`                                           | 214 unit tests pass: api 71, extension 39, web 39, shared 30, parsers 30, worker 3, config 2. API services 100% lines; extension 97.8%; parsers 97.2% |
| `pnpm test:integration`                                        | 38 pass against Postgres 19 and Redis 8.12 in Testcontainers                                                                                          |
| `pnpm test:e2e`                                                | 8 pass (6 tracker in Chrome, 2 extension in Playwright's Chromium); also `--repeat-each 2`, 16 of 16 passing                                          |
| `pnpm check:boundaries`, `check:unused`, `check:licenses`      | No violations (204 modules); clean; all allowed                                                                                                       |
| `wxt build`, `build:firefox`, `build:edge` in `apps/extension` | All build. Content script 36 KB gzipped (budget 100 KB); page reader 28 KB; Firefox warns that MV3 needs an add-on id (store work, M8)                |

The E2E save test also settles that `scripting.executeScript` returns `extract.js`'s parse result: the side panel shows the salary only the in-page parser can produce.

`eslint-disable` and `@ts-expect-error`: one added. `e2e/tests/extension.spec.ts`: `no-empty-pattern` on the `context` fixture, because Playwright fixtures must take a destructured first argument even when they use none.

Other changes outside the extension: the pre-commit format hook now passes `--no-error-on-unmatched-pattern`, because Prettier failed on staged deletions.

Review checklist ([review-checklist.md](review-checklist.md)): every item holds, with these notes.

- The extension imports `packages/parsers` as well as `packages/shared`; the parsers run in the page, so the extension needs them (ADR 0013). The API doesn't import them.
- Least privilege: permissions and reasons are in [extension.md](../architecture/extension.md#permissions-and-why). Host permissions for four boards are needed for the in-page button.
- API changes are additive: new endpoints, and bearer auth on existing ones.
- Paid API calls: none in M2.

After review (`m2-parsers`, commands as above: 56 parser tests, all unit tests, typecheck, lint, boundaries, unused, licenses, extension build with the content script at 37 KB gzipped):

- **Site parsers** were added after review on `m2-parsers`: five fixtures saved by you and scrubbed with the new `fixtures:scrub` script (your name, email, profile and member ids, and three recruiters' names replaced). Naukri's JSON-LD `"-"` placeholders and array addresses are now handled. Still wanted: a Naukri page with a salary, an open Instahyre job (apply button), a Cutshort `/job/…` page.

Not done in M2:

- "Real pages" from the Done-when line: not checked. That needs you to load the extension and save a few postings by hand (I don't visit job sites).
- Parser failure telemetry (M7, with Sentry) and cleanup of expired `extension_tokens` rows (worker, M4).

Before you try the extension locally: run `pnpm --filter @trackfill/extension build`, load `apps/extension/.output/chrome-mv3` as an unpacked extension in Chrome, accept the consent screen, then open **Extension** in the web app and click Connect. A non-default web origin needs `WXT_WEB_ORIGIN` at build time.

## M3 – Profile and autofill 🔄

Scope notes, settled from PROMPT.md on 2026-12-14:

- **Indian ATS portals are covered by the generic autofill in M3.** §1 names them as launch targets, and §3.3 says autofill matters most on company career pages and ATS forms. §3.5 describes one generic matcher (labels, attributes, per-country synonyms, all frames), and "Later" lists site-specific adapters only for US ATSs (Greenhouse, Lever, Workday). So M3 tests the generic matcher against Darwinbox, Keka and Zoho Recruit form fixtures and adds no portal-specific code. If a portal can't be filled generically, that becomes an open question for you, not a silent adapter.
- Fixtures needed from you for M3: one saved application form each from Darwinbox, Keka and Zoho Recruit (`fixtures/<portal>/form-basic.html`). Keka and Zoho Recruit arrived 2026-12-15; both fill generically, so no portal-specific code was needed.

Branch: `m3-autofill`.

### Plan

Decisions (ADRs 0014–0016):

- **Encryption** (ADR 0014): CTC, expected CTC, desired salary and self-identification answers are AES-256-GCM encrypted with versioned keys from `PROFILE_ENCRYPTION_KEYS`; user id and field name are bound in as authenticated data.
- **Résumé** (ADR 0015): one PDF per user, at most 5 MB, uploaded through the API (checked for `%PDF-`), stored in a private bucket; the web gets 5-minute signed URLs, the extension downloads through the API.
- **Autofill** (ADR 0016, your choice): "Fill this form" from the popup or side panel on any page (all frames, `activeTab`); a floating Fill button only on sites you turn on (optional permission, registered content script). Scored matcher with per-country synonyms in `packages/parsers`. Fields that already have a value are left alone; nothing is ever submitted.
- **Country** stays on `users.country` (one source of truth); the profile page edits it and shows that country's fields.

Tasks:

- [x] Shared contracts: profile (common, IN, US fields), money, self-identification answers, résumé metadata
- [x] API: `profiles` table and migration, encryption module and keyring env, object storage adapter (S3 + fake), profile service and routes (`GET/PUT /api/v1/profile`, résumé upload, signed URL, download, delete), redaction paths
- [x] Web: profile page with country-specific fields, money inputs (lakhs per annum, USD), résumé upload, "Decline to answer" defaults
- [x] Parsers: field descriptors, normalizer, synonyms dictionary (IN, US), scored matcher with threshold
- [x] Extension: filler (native setter + events, selects, radios, checkboxes, files; date inputs are recognised but the profile has no date answers yet), highlight and report, "Fill this form" across frames, per-site button with registered content scripts, host permission for embedded ATS frames
- [x] Tests: encryption (round trip, wrong AAD, key rotation), profile service and routes, integration (encrypted columns hold no plain text, scoping), matcher per synonym, filler on hand-written forms, Playwright fill on a local form page that never submits
- [ ] Tests: filler against your saved form fixtures. Done (2026-12-15) for Greenhouse, Lever, Keka and Zoho Recruit (`fixtures/*/form-basic.html`, checked by `packages/parsers/src/autofill/fixtures.test.ts`). Still waiting on one company career-page form. M3's done-when ("Fill correctly completes my test forms") is met once that passes and you have tried Fill on your own forms
- [x] Docs: `ux-flows.md`, autofill section of `extension.md`, schema, endpoints, environments, security (encryption), privacy inventory

Form fixtures needed from you (you chose all four kinds): `fixtures/greenhouse/form-basic.html`, `fixtures/lever/form-basic.html`, one Indian ATS (`fixtures/darwinbox/form-basic.html`, `keka` or `zoho-recruit`), and one company career page (`fixtures/<company>/form-basic.html`). Save the empty form, with the page's own URL; I scrub them as in M2.

Risks:

- Form fixtures decide the synonyms; until they arrive the matcher is tested on hand-written forms only.
- Some ATS forms use custom widgets (div-based dropdowns, typeaheads) that no generic filler can set. Confirmed on Greenhouse: 11 of its questions are react-select dropdowns. They are left unfilled and not counted in "Filled N of M"; choosing options in them would be a Greenhouse adapter, which PROMPT.md §8 lists under "Later".

## M4 – Reminders and email 🔄

Branch: `m4-reminders`. Plan written 2026-12-15, for your review before any code.

### Plan

Your choices (2026-12-15):

- **One reminder per job**: a date and an optional note (at most 200 characters), sent at 9:00 local. Changing the date replaces it; clearing it cancels.
- **Time zone**: detected from the browser once after sign-in, editable on the Profile page.
- **Chrome notifications**: the extension checks the API every 15 minutes, with no push service.

Decisions (ADRs 0017–0019):

- **Scheduling** (ADR 0017): the `reminders` row is the source of truth; a BullMQ delayed job (id = reminder id + due time) only wakes the worker. The worker claims a reminder with one conditional update, so it sends at most once. A sweep every 5 minutes re-queues lost jobs and recovers reminders stuck mid-send. 9:00 local is computed with `Temporal`.
- **Email** (ADR 0018): an `EmailSender` interface with Resend (production, HTTP, idempotency key), Mailpit (local) and fake implementations. Plain template functions. `EMAIL_ENABLED` kill switch, 20 reminder emails per user per day, and an "Email me reminders" setting; a blocked email still lets the reminder fire. Up to 6 attempts with backoff and jitter.
- **Notifications** (ADR 0019): `notifications` permission; an alarm every 15 minutes asks for fired, unshown reminders, shows each once and marks it shown; a click opens the job.

Tasks:

- [x] Shared contracts: reminder (date, note, status), set-reminder request, notification list; queue and job name constants; time zone and email setting on the user
- [x] API: `reminders` table and migration (plus `users.timezone_set_at`, `users.reminder_emails`); reminders repository; reminder service (set, cancel, reschedule on time zone change, cancel on job delete); `ReminderScheduler` (BullMQ + fake); routes `PUT/DELETE /api/v1/jobs/:id/reminder`, `GET /api/v1/reminders/notifications`, `POST /api/v1/reminders/:id/notified`; `PATCH /api/v1/me` for time zone and email setting
- [x] Worker: BullMQ worker and queues, reminder processor (claim, email, mark sent, timeline event), sweep, `EmailSender` (Resend, Mailpit, fake), templates, kill switch and quota, retries with backoff and jitter, clean shutdown
- [x] Web: reminder section in the card drawer (date, note, cancel), reminder shown on cards, time zone detection after sign-in, time zone picker and email setting on the Profile page; loading, empty and error states
- [x] Extension: `notifications` permission, 15-minute alarm and startup check, show once and mark shown, click opens the job
- [x] Tests: 9:00 across zones and daylight saving, state machine, claim, kill switch, quota and setting, template escaping, Resend and Mailpit with an injected fake `fetch` (no MSW needed); integration with Testcontainers (fires once at the right time, not after cancelling, a date change or deleting the job; two workers send one email; sweep recovers a lost job; scoping); web drawer and Profile tests; extension notification check; E2E: set a reminder in the drawer
- [x] Docs: `architecture/background-jobs.md`, `apps/worker/CLAUDE.md` (queues, naming, retries), schema, endpoints, environments (`EMAIL_*`, `RESEND_API_KEY`), privacy (Resend as subprocessor), CHANGELOG

Done when: a reminder set in the drawer arrives in Mailpit at 9:00 your time and shows as a Chrome notification, once; cancelling or deleting the job stops it; the integration tests prove both.

Risks:

- BullMQ's delays may not follow a faked clock cleanly. If not, the timing test drives time through the injected `Clock` instead, and the change is reported.
- Notifications can arrive up to 15 minutes after the email, and only while Chrome is running.
- Resend sending from a real domain needs an account and DNS records: deployment work (M8), with your approval.

## M5 – Plans, billing and limits 🔄

Branch: `m5-billing`. Plan written 2026-12-16, for your review before any code.

### Plan

Your choices (2026-12-16):

- **Yearly (₹1,499) auto-renews**, like monthly; the 3-month pass (₹599) is a one-time payment.
- **After a downgrade** the 30 most recently updated active jobs stay editable; the rest are read-only until archived. Nothing is deleted.
- **US users** see the $9 placeholder price marked "coming soon"; no checkout until the US provider (Later).
- **No Razorpay account yet**: everything is built and tested against a fake provider; the real test-mode click-through waits for your test keys.

Decisions (ADRs 0020–0022):

- **Plan state** (ADR 0020): `plans.ts` holds limits and prices. Pro is derived from `subscriptions` rows (an active subscription or a pass whose paid period hasn't ended); `users.plan` is no longer read. Free users: at most 30 active jobs; active jobs outside the 30 most recently updated are read-only (archive and delete always allowed). Enforced in API services with `plan-limit` and `job-read-only` problems; jobs carry `readOnly`.
- **Checkout** (ADR 0021): a `BillingProvider` interface; Razorpay subscriptions and Payment Links through their hosted pages, by redirect (no third-party script, CSP unchanged); a fake provider for development and E2E; `BILLING_DRIVER`, Razorpay test keys only.
- **Webhooks** (ADR 0022): signature checked in constant time; each event recorded once in `webhook_events`; applied to its subscription only if newer than the last event applied; errors return 500 so Razorpay retries; a replay command.

Tasks:

- [x] Shared: `plans.ts` (limits, prices in minor units, options per country), billing contracts (checkout request and response, billing summary, invoices), `plan-limit` and `job-read-only` problem types, `readOnly` on jobs, `plan: 'free' | 'pro'` on the user
- [x] API: `subscriptions` and `webhook_events` tables and migration; entitlement service (derived plan); limit and read-only checks in the jobs and reminders services; `BillingProvider` with Razorpay and fake implementations; routes `POST /api/v1/billing/checkout`, `GET /api/v1/billing`, `POST /api/v1/billing/cancel`, `GET /api/v1/billing/invoices`, `POST /api/v1/webhooks/razorpay` (both drivers), the fake hosted page (test and development only); env (`BILLING_DRIVER`, `RAZORPAY_*`); replay script
- [x] Web: Billing page (plans and prices, upgrade, renewal or end date, cancel, invoices, US "coming soon", return page that waits for activation); nav item; read-only cards (lock, no drag, disabled drawer); over-limit banner; "Add job" at the limit; loading, empty and error states
- [x] Extension: `plan-limit` message with a link to Billing
- [x] Tests: plan limits at 29, 30 and 31; derived plan (active, ended, halted within period, cancelling, pass extending pass); read-only ranking; Razorpay adapter against recorded shapes; webhook suite on Postgres (success, failure, duplicate, bad signature, out of order, unknown type); scoping; E2E upgrade and downgrade with the fake provider, axe on Billing
- [x] Docs: `billing.md`, `api/webhooks.md`, `product/plans-pricing.md`, schema, endpoints, environments, runbook (replay a webhook), CHANGELOG

Done when: the webhook suite proves success, failure, duplicate delivery, bad signature and out-of-order events; the E2E upgrade and downgrade flows pass with the fake provider; a free user can't go past 30 active jobs and extra jobs are read-only after Pro ends. When you add Razorpay test keys: one real test-mode checkout upgrades you through a webhook.

Risks:

- Razorpay's subscription states for UPI Autopay (`authenticated` before the first charge) are taken from its documentation; a real test-mode checkout confirms them once you have keys.
- Webhooks can't reach `localhost` without a tunnel you run; the fake provider covers development until then.
- The read-only rule ranks a free user's jobs on each write; fine at hundreds of jobs per user, revisit if lists get large.

### Status

Built and tested with the fake provider (branch `m5-billing`). Stays 🔄 until a real Razorpay test-mode click-through: create the two plans and test keys, set `BILLING_DRIVER=razorpay`, point a webhook at a tunnel, and buy with a test card ([billing.md](../billing.md#trying-razorpay-test-mode)).

## M6 – AI features ⏳

## M7 – Stats, polish and hardening ⏳

## M8 – Launch readiness ⏳

## Later

Ideas outside the current milestone go here, not into code.

- `packages/ui` (shared React components) is optional in the brief. It isn't created until the web app and extension actually share a component.
