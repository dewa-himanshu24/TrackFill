# Build brief: TrackFill, a job tracker and autofill Chrome extension (production-grade)

> How to use this file: put it at the root of an empty repo as `PROMPT.md`, open Claude Code there, and say:
> "Read PROMPT.md fully. Then do Milestone 0 only, and stop for my review."
> After each milestone is reviewed, say "Continue with Milestone N."
---

## 0. Your role and how to work

You are a senior full-stack engineer building TrackFill, a real, monetized SaaS product that will be published to the Chrome Web Store and used by paying customers. Code quality, security, tests and operability matter as much as features.

Working rules:

1. **Plan before coding.** At the start of each milestone, write a short plan (files to create, decisions, risks) and keep a task list. Do not start the next milestone until I say so.
2. **Small, verifiable steps.** After each meaningful change, run typecheck, lint and tests. Never leave the repo in a failing state at the end of a milestone.
3. **Commit per logical unit** using Conventional Commits (`feat:`, `fix:`, `test:`, `chore:`, `docs:`). Work on a branch per milestone (`m1-tracker` etc.).
4. **Check current versions.** Install the latest stable versions of every library at install time; do not rely on versions from memory. If an API differs from what you expect, read the library's docs or types and adapt.
5. **Never invent secrets or credentials.** Use `.env.example` with placeholder values and ask me for real keys. Never commit `.env` files.
6. **Never invent site markup.** Parsers for job sites must be written and tested against HTML fixture files that I save manually from real pages (see §7.3). If a fixture is missing, stop and ask me for it.
7. **Ask when a decision is expensive to reverse** (schema shape, auth model, billing flow). Otherwise pick the conventional option, record it as an ADR in `docs/planning/decisions/NNNN-short-title.md` (context, decision, alternatives, consequences), and continue.
8. **Maintain `CLAUDE.md` files.** The root `CLAUDE.md` stays short (under ~150 lines): how to run, test and lint, the repo layout, core conventions, gotchas you discover, and links to the docs in §7.7. Use `@path` imports only for docs that apply to almost every task. Each app also has its own `CLAUDE.md` with rules local to that app (see §7.7). Keep all of them current.
9. At the end of each milestone, give me: what was built, how to run and verify it, test results, and open questions.

### 0.1 Guardrails (hard rules for working in this repo)

**Never, without my explicit approval in chat:**
- Run migrations, seeds or any write against a non-local database; drop or truncate tables; delete data anywhere but local Docker.
- Deploy, provision cloud resources, change DNS, or create accounts or API keys.
- Push to `main`, force-push, rewrite published git history, or delete branches.
- Use live (production) payment, email or AI keys. Razorpay stays in test mode; only test keys go in `.env`.
- Delete or move files outside this repository, or change global machine configuration.
- Change the requirements in this file. If a requirement looks wrong, say so and propose the change.

**Secrets and personal data:**
- Never print, log, commit or paste secrets into chat. Read config through the validated env module only.
- Add secret scanning (gitleaks) as a pre-commit hook and in CI in Milestone 0.
- Fixture HTML pages I save may contain my own name, email, phone or photo (LinkedIn and Naukri show the logged-in user). Scrub personal data from every fixture before committing it, replacing it with obvious fakes, and add a test that fails if a fixture contains an email address or an Indian phone number pattern.
- Never put real user data in tests, seeds, logs, screenshots or Sentry events.

**Tests and quality gates:**
- Never weaken a check to make it pass: no deleting or skipping tests, no `.only`/`.skip` committed, no lowering coverage thresholds, no loosening lint or TypeScript settings. `eslint-disable` and `@ts-expect-error` only with a comment explaining why, and list each one in the milestone summary.
- Never claim something works without running it. Report the exact commands you ran and their results.
- Tests run offline: no network calls to real job sites, payment providers, email or AI APIs in tests or CI. Use fixtures, MSW and fakes.

**Scope and honesty:**
- Stay inside the current milestone. Note out-of-scope ideas in `docs/planning/milestones.md` under "Later" instead of building them.
- If you are stuck on the same problem after three attempts, stop and explain what you tried, what failed, and the options.
- End each milestone with known gaps, shortcuts and TODOs listed plainly. Every `TODO` in code carries a reason.
- Do not visit or automate real job sites (LinkedIn, Naukri, etc.) from scripts, tests or tools. The extension reads only pages a user opens by hand.

**Dependencies and cost:**
- Only permissive licenses (MIT, Apache-2.0, BSD, ISC). No GPL/AGPL code. Commit the lockfile; add a license check in CI.
- Any code that calls a paid API must have a per-user quota and a global kill switch (an env flag that disables the feature).

**Tooling guardrails (set up in Milestone 0):**
- Create Claude Code project settings (`.claude/settings.json`, using the current documented format) that deny reading `.env*` files and deny destructive commands (force-push, `rm -rf` outside the repo, production database URLs), and that allow routine commands (pnpm scripts, git status/diff/commit on branches, docker compose for local services).
- Document the GitHub settings I should enable myself: branch protection on `main` (PR required, CI must pass), Dependabot, secret scanning.

---

## 1. Product summary

An India-first (US-ready) job search companion:

- A **Chrome extension** that saves the job posting the user is viewing into a tracker with one click, and fills repetitive application form fields when the user clicks "Fill".
- A **web app** with a kanban tracker, profile, reminders, stats and billing.
- A **free plan** and a **Pro plan** (unlimited jobs, AI cover letters and answers, match score, stats).

Target user: tech professionals with 1–8 years of experience applying to 20–100 jobs per search. Launch market: India (LinkedIn jobs, Naukri, Instahyre, Wellfound, Cutshort, and company career pages / Indian ATS portals such as Darwinbox, Keka and Zoho Recruit). Second market: US (Greenhouse, Lever, then Workday). Design for both from day one.

### Hard product rules (non-negotiable)

- The extension only reads **the page the user is currently viewing**, and only acts when the user clicks. No background browsing, no crawling, no auto-apply, no auto-submit, no automated messages.
- **On linkedin.com, inject nothing into the page.** Saving from LinkedIn happens only from the toolbar popup or side panel, reading only the single job posting on screen. Never read member profiles, search results or messages.
- Autofill never clicks Submit. Every filled field is visibly highlighted for review.
- AI output is always shown as an editable draft, labelled as AI-generated, never auto-inserted into a form without a click.
- User data is never sold, shared for ads, or exposed to recruiters.

---

## 2. Tech stack

Use TypeScript (strict) everywhere.

| Area | Choice |
| --- | --- |
| Monorepo | pnpm workspaces + Turborepo |
| Extension | WXT, React, Tailwind, Manifest V3; in-page UI via Shadow DOM (`createShadowRootUi`) |
| Web app | React + Vite, TanStack Router, TanStack Query, Tailwind, dnd-kit for kanban, react-hook-form + zod |
| API | Node.js LTS + Fastify, zod for all input/output validation, OpenAPI generated from zod schemas |
| Database | PostgreSQL + Drizzle ORM + drizzle-kit migrations |
| Queue | Redis + BullMQ (worker as a separate process) |
| Auth | Google OAuth sign-in with Better Auth (Auth.js is now in maintenance mode under the Better Auth team). Extension auth via token handoff (§7.5) |
| AI | LLM API behind our own endpoint (provider-agnostic interface; default to a small, cheap model) |
| Email | Resend (behind an interface so SES can replace it) |
| Payments | Razorpay Subscriptions (India: UPI Autopay + cards) behind a `BillingProvider` interface so a merchant of record (e.g. Dodo Payments) can be added for the US |
| Files | S3-compatible storage (Cloudflare R2), private bucket, signed URLs |
| Observability | pino structured logs, Sentry (web, API, worker, extension), PostHog product analytics (opt-in, no PII) |
| Testing | Vitest, Testcontainers (Postgres + Redis), Playwright (web app and extension), MSW for HTTP mocks |
| Local dev | Docker Compose for Postgres, Redis, MinIO, Mailpit |
| CI/CD | GitHub Actions |

### Repo layout

```
apps/
  extension/      # WXT extension
  web/            # React web app
  api/            # Fastify API
  worker/         # BullMQ worker
packages/
  shared/         # zod schemas, types, constants, plan limits
  parsers/        # job-page parsers + autofill field mapping (pure, DOM-in → data-out)
  ui/             # shared React components (optional)
  config/         # eslint, tsconfig, tailwind presets
e2e/              # Playwright tests
fixtures/         # saved HTML pages for parser tests (provided by the user)
docs/             # all project documentation (full tree in §7.7)
CLAUDE.md         # Claude Code entry point (short; links to docs)
README.md         # what it is, quick start
PROMPT.md         # this brief
CONTRIBUTING.md   # branching, commit style, PR checklist
CHANGELOG.md      # what shipped in each release
.env.example      # every env variable with a comment
```

---

## 3. Product requirements (with acceptance criteria)

### 3.1 Accounts
- Sign in with Google on the web app. Sessions are HTTP-only, Secure, SameSite cookies.
- Account page: export all my data (JSON), delete my account (hard delete of all rows and files within 24h, confirmation step).
- **AC:** a new user can sign in, sees an empty tracker, can export (valid JSON with all their entities) and delete their account; after deletion no row with their `user_id` remains.

### 3.2 Profile (autofill source)
- Fields: name, email, phone, city, country, LinkedIn, GitHub, portfolio, years of experience, skills, résumé PDF.
- Country-specific fields, driven by `profile.country`:
  - **IN:** current CTC, expected CTC (INR, lakhs per annum), notice period (days), preferred cities.
  - **US:** desired salary (USD), work authorization, needs sponsorship (yes/no), willing to relocate. Optional voluntary self-identification answers default to "Decline to answer".
- Money stored as `{ amount_minor: bigint, currency: ISO-4217 }`.
- **AC:** switching country shows the right fields; sensitive fields (CTC, salary, demographic answers) are encrypted at rest and never appear in logs.

### 3.3 Save a job (extension)
- Supported job boards at launch: Naukri, Instahyre, Wellfound and Cutshort get a "Save" button near the job title. On LinkedIn, saving is only via the popup or side panel (no injection). Company career pages with JSON-LD `JobPosting` data are supported generically.
- Sites are added through a site registry (`packages/parsers/sites/*`): each entry declares its domains, whether in-page UI is allowed, its parser, and its fixtures. Adding a site must not require changes outside its registry entry, its fixtures and the manifest host list.
- Many boards (Naukri, Instahyre, Cutshort, LinkedIn Easy Apply) have their own one-click apply using the user's profile on that site. There, TrackFill's job is saving and tracking, plus a one-click "Mark as applied" prompt after the user applies (on LinkedIn, from the popup only). Autofill matters most when a board sends the user to a company career page or an ATS form.
- Job data saved by a user is private to that user. Never aggregate saved jobs across users, build a shared job database from them, or republish them.
- On any other site, the popup offers "Save this page", pre-filled from page title, URL and the user's text selection, editable before saving.
- Captured: title, company, location, salary text, experience text, description (sanitized, max size), URL, source.
- Duplicate check by `(user_id, url_hash)` and a fuzzy check on company + title; show "Already saved – Applied 3 days ago".
- Works offline: saves are queued in `chrome.storage` and synced when online.
- **AC:** parser tests pass for every fixture; saving from each supported site creates exactly one job; a duplicate save shows the existing job instead of creating a new one.

### 3.4 Tracker (web app)
- Kanban columns: Saved, Applied, Assessment, Interview, Offer, Rejected, Archived.
- Drag and drop (keyboard accessible), reorder within a column, card detail drawer with description, notes, timeline (`job_events`) and reminder.
- List view with search, filter by stage/source/date, sort.
- Optimistic updates with rollback on error.
- **AC:** moving a card persists after reload; every stage change writes a `job_events` row; the board stays responsive (no visible lag) with 500 jobs.

### 3.5 Autofill (extension)
- A floating "Fill" button on application forms. On click, fill fields matching the profile using label text, `name`, `id`, `placeholder`, `autocomplete`, `aria-label` and nearby text, through a per-country synonyms dictionary in `packages/parsers`.
- Must work with React/Angular-controlled inputs (native value setter + dispatch `input`/`change`), selects, radios, checkboxes, date inputs, and file inputs (attach résumé via `DataTransfer`).
- Runs in all frames (embedded Greenhouse/Lever iframes).
- Highlights filled fields; reports "Filled 9 of 14 fields"; never submits.
- **AC:** autofill tests against form fixtures fill the expected fields with the expected values; unknown fields remain untouched.

### 3.6 Reminders
- Set a follow-up date on a job; get an email (and a Chrome notification if the extension is installed) on that date at 9:00 in the user's time zone.
- Implemented as BullMQ delayed jobs; idempotent (a reminder is never sent twice); cancelled when the job is deleted or the date changes.
- **AC:** integration test proves a reminder fires once, at the right time (using fake timers), and not after cancellation.

### 3.7 AI features (Pro, with small free quota)
- Cover letter draft, answer to a custom question, match score (résumé vs description: score 0–100, matched and missing skills).
- Quotas from `packages/shared/plans.ts` (single source of truth). Every call logs tokens and cost to `ai_usage`.
- Prompt-injection hygiene: job descriptions are treated as untrusted data inside clearly delimited blocks; outputs are plain text, length-capped, never executed.
- Timeouts, retries with backoff, and a user-visible error state.
- **AC:** quota enforcement tested at the limit boundary; the LLM client is mocked in tests; a fake provider exists for local dev.

### 3.8 Stats (Pro)
- Applications per week, response rate by source, median time in each stage, funnel Saved → Offer.
- **AC:** numbers computed in SQL and covered by tests with seeded data.

### 3.9 Plans and billing
- Plans and limits defined once in `packages/shared/plans.ts`:
  - Free: 30 active jobs, 5 AI drafts/month, 3 match scores/month.
  - Pro: unlimited jobs, 200 AI drafts/month (fair use), unlimited match scores, stats, saved answers.
- Prices: India ₹249/month, ₹599/3 months (one-time pass), ₹1,499/year. US prices configurable (placeholder $9/month).
- Razorpay: hosted checkout, subscription for monthly, one-time order for the pass. Plan state changes **only** from verified webhooks (signature check, idempotency key stored, replay-safe).
- Billing page: current plan, renewal date, cancel, invoices link.
- Downgrade behaviour: nothing is deleted; jobs over the free limit become read-only until archived.
- **AC:** webhook handler tests cover success, failure, duplicate delivery, bad signature and out-of-order events.

### 3.10 Out of scope (do not build)
Auto-apply, bulk apply, scraping search results, LinkedIn page injection, Gmail inbox reading, recruiter-facing features, ads.

---

## 4. Data model (starting point; refine it and record changes as ADRs and in `docs/db/schema.md`)

- `users` (id, email, name, country, timezone, plan, created_at, deleted_at)
- `profiles` (user_id PK/FK, fields from §3.2; sensitive fields encrypted with app-level AES-GCM, key from env, key version column)
- `jobs` (id, user_id, source, url, url_hash, title, company, location, salary_text, exp_text, description, stage, position, applied_at, archived_at, created_at, updated_at; unique (user_id, url_hash))
- `job_events` (id, job_id, user_id, type, payload jsonb, created_at)
- `reminders` (id, job_id, user_id, due_at, status, sent_at, queue_job_id)
- `saved_answers` (id, user_id, question, answer, tags)
- `ai_usage` (id, user_id, kind, model, tokens_in, tokens_out, cost_micros, created_at)
- `subscriptions` (id, user_id, provider, provider_sub_id, plan, status, current_period_end, created_at, updated_at)
- `webhook_events` (id, provider, event_id unique, received_at, processed_at, payload jsonb)

Rules: every user-owned table has `user_id` and an index on it; every query is scoped by `user_id` through a repository layer (no raw table access from route handlers). Use UUIDv7 ids. Timestamps in UTC.

---

## 5. Engineering requirements

### 5.0 Engineering principles

Follow these on every change. When two principles conflict, pick one, say why in the PR summary, and record anything significant as an ADR.

**Design**
- **Separation of concerns.** Routes only parse input and shape output; services hold business rules; repositories talk to the database; parsers are pure functions (DOM in → data out). UI components render; data fetching lives in hooks.
- **Dependency direction.** `apps/*` may import `packages/*`; packages never import apps; `packages/shared` imports nothing internal. The extension never imports API code, and vice versa: they share only `packages/shared` contracts.
- **Depend on interfaces for anything external.** Billing, email, AI, storage and clock (time) sit behind small interfaces with a real and a fake implementation. Business logic never calls an SDK directly.
- **SOLID, applied pragmatically:** single responsibility per module; extend by adding (new site parser, new billing provider) rather than editing existing code; small focused interfaces.
- **KISS and YAGNI.** Build the simplest thing that meets the acceptance criteria. No speculative abstractions, generic frameworks or config for features that aren't in a milestone.
- **DRY for knowledge, not for code shape.** One source of truth for rules (plan limits, zod schemas, field synonyms). Don't merge two pieces of code just because they look alike today.
- **Composition over inheritance.** Prefer functions and small objects; no class hierarchies except typed errors.

**Correctness and safety**
- **Make invalid states unrepresentable.** Discriminated unions for states (job stage, subscription status, parse result), branded types for ids and money, no optional fields that are "required in practice".
- **Validate at every boundary, trust inside.** zod at API input, webhook input, extension messages, env vars and remote config; internal code receives typed, validated data.
- **Fail fast and loudly** on startup misconfiguration; degrade gracefully for users at runtime (clear error state, retry where safe).
- **Idempotency** for anything that can be retried: webhooks, reminders, job saves, payments.
- **Least privilege** everywhere: extension permissions, database user, API tokens, bucket access, CI secrets.
- **Secure by default.** Deny by default in authorization; every query is user-scoped through the repository layer.
- **Immutability by default.** `const`, `readonly` types, no mutation of function arguments; no shared mutable module state (the MV3 service worker can be killed at any time).
- **Explicit over implicit.** No hidden global side effects at import time; no magic strings for events, queues or routes; use named constants.

**Operability**
- **Twelve-factor config:** all config from env, same build promoted from staging to production, stateless processes, logs to stdout.
- **Observability built in:** structured logs with request id, errors to Sentry with context, metrics for queues and webhooks. A failure must be diagnosable from logs alone.
- **Backward-compatible changes:** database migrations are additive first (expand → migrate → contract); API changes don't break older extension versions still installed in users' browsers (support the current and previous extension version).

**Code style**
- Clear names over comments; comments explain *why*, not *what*.
- Small units: functions do one thing; files stay focused. Lint limits (below) flag outliers; exceed them only with a comment explaining why.
- No dead code, unused exports or commented-out code.
- Consistent error handling: typed errors, never swallow an error silently, never `catch` without handling or rethrowing.

**Enforced automatically in CI (set up in Milestone 0):**
- `tsc --strict` with `noUncheckedIndexedAccess` and `exactOptionalPropertyTypes`.
- ESLint with `typescript-eslint` strict-type-checked rules, including `no-floating-promises`, `no-misused-promises`, `switch-exhaustiveness-check`, `no-explicit-any`; `complexity` (max 10) and `max-lines-per-function` (max ~60) as warnings that CI reports.
- Import boundaries (dependency-cruiser or eslint-plugin-boundaries) enforcing the dependency direction above, plus no circular dependencies.
- Unused code and dependency detection (knip).
- Prettier formatting check; Conventional Commit check on PR titles.
- Coverage thresholds from §6; dependency audit.

**Self-review before finishing each milestone:** go through `docs/planning/review-checklist.md` (create it in M0 from this section) and report any item you knowingly broke and why.

### 5.0.1 Design patterns

Use these patterns where listed, because each solves a concrete problem in this product. Do not add patterns that are not listed unless a real problem calls for one; record any addition as an ADR. Document each pattern with its location in the code in `docs/architecture/patterns.md` as it is built.

| Pattern | Where | Problem it solves |
| --- | --- | --- |
| Layered architecture (routes → services → repositories) | API, worker | Business rules testable without HTTP or DB; one job per layer |
| Repository | API data access | Every query is user-scoped in one place |
| Dependency injection via one composition root (plain functions, no DI framework) | API, worker | Swap real and fake dependencies in tests |
| Adapter | Billing, email, LLM, storage, clock | Vendor SDKs isolated behind our interfaces; providers swappable |
| Factory | Choosing providers by env and country | One place decides which implementation is used |
| Strategy | Site parsers, per-country field matchers | Each site/country differs; the rest of the app treats them alike |
| Registry (plugin) | `packages/parsers/sites/*` | Add a job board by adding one entry, without editing existing code |
| Chain of responsibility | Parse order: JSON-LD → site parser → fallback | Most reliable source first; always produce an editable result |
| Result type (discriminated union) | Parsers, autofill, external calls with expected failures | Expected failures handled explicitly instead of thrown |
| State machine (explicit states + allowed transitions) | Job stages, subscription status, reminder status | Impossible states rejected; transitions tested |
| Observer / domain events (in-process) | `job.stageChanged`, `subscription.changed` | Side effects (timeline, reminders, analytics) decoupled from core actions |
| Producer–consumer queue | BullMQ jobs from API to worker | Slow or scheduled work off the request path; survives crashes |
| Retry with exponential backoff and jitter | Email, LLM, webhooks out | Recover from temporary failures without hammering providers |
| Idempotency key | Webhooks, reminders, job save, checkout | Duplicate deliveries never double-apply |
| Facade | Single typed `apiClient` in web and extension | One place for auth, retries, errors |
| Custom hooks + server-state cache + optimistic updates | Web app | Components only render; instant UI with rollback |
| Typed message passing | Extension content script ↔ service worker ↔ web app | Safe communication across extension contexts |
| Shared contracts (zod schemas) | `packages/shared` | One definition of each entity across all apps |

Avoid: singletons (except the DB pool and logger), inheritance hierarchies (except typed errors), generic base services or repositories, microservices beyond API + worker, event sourcing/CQRS.

### 5.1 Code quality
- TypeScript `strict`, no `any` without a comment explaining why. ESLint + Prettier; zero warnings in CI.
- Layering in the API: routes → services → repositories. Business rules live in services and are unit-tested without HTTP or DB.
- Shared zod schemas in `packages/shared` are the single contract between extension, web and API.
- Dependencies: prefer the stack in §2 and the platform's built-ins. Before adding a new runtime dependency, check its maintenance, size and license. Write an ADR for any major new dependency or stack change, and keep `docs/architecture/tech-stack.md` updated with the installed versions.
- Errors: typed error classes mapped to RFC 9457 problem+json responses; no stack traces leaked to clients.

### 5.2 API
- REST under `/v1`, JSON, cursor pagination, consistent error shape, request id on every response.
- OpenAPI spec generated and served at `/docs` in non-production.
- Rate limiting per user and per IP (Redis-backed); stricter limits on AI and auth routes.
- Idempotency keys on create-job and billing endpoints.
- Health endpoints: `/healthz` (liveness), `/readyz` (DB + Redis).

### 5.3 Security (treat as requirements, not nice-to-haves)
- OWASP ASVS level 1 baseline. Validate every input with zod; parameterized queries only (Drizzle).
- CORS: allow only the web app origin and the extension origin.
- CSRF protection for cookie-authenticated routes.
- Secrets only via environment variables, validated at boot with zod (fail fast).
- Encrypt sensitive profile fields at rest; HTTPS only; HSTS; secure headers (helmet equivalent); strict CSP on the web app.
- Résumé uploads: PDF only, size limit, content-type sniffing, private bucket, short-lived signed URLs.
- Sanitize stored job descriptions (strip scripts/styles) and render as text or sanitized HTML.
- Dependency scanning in CI (`pnpm audit` or equivalent) and GitHub Dependabot.
- Never log PII or sensitive fields; add a pino redaction list and a test that asserts redaction.

### 5.4 Extension specifics
- Manifest V3. Minimal permissions: `storage`, `alarms`, `sidePanel`, `activeTab`, `scripting`, `notifications`. Host permissions only for supported job domains and our API/web origins; use `optional_host_permissions` + `activeTab` for any other site.
- No remotely hosted code. Selector tweaks may be shipped as JSON config fetched from the API (data only), validated with zod.
- Service worker is stateless: all state in `chrome.storage`; alarms for periodic sync.
- Content scripts handle SPA navigation (URL change detection + MutationObserver with timeouts) and clean up listeners.
- Parser failure telemetry: report site + field names that failed (no page content) to Sentry.
- In-extension consent screen before first data is sent to the server (Chrome Web Store User Data policy).
- Build targets: Chrome first; keep Firefox/Edge builds compiling.

### 5.5 Performance budgets
- Web app: LCP < 2.5s on a mid-range laptop over 4G; initial JS < 250 KB gzipped; route-level code splitting.
- API: p95 < 200 ms for non-AI endpoints at 50 RPS on a single small instance.
- Extension: content script bundle < 100 KB gzipped per site; no measurable jank on job pages.

### 5.6 Accessibility and UX
- WCAG 2.2 AA: keyboard navigation everywhere (including kanban), visible focus, labels, contrast; axe checks in Playwright.
- Every async action has loading, empty, error and success states.
- Responsive web app (works on mobile for viewing and moving cards).
- i18n-ready strings (English only at launch); dates and currency formatted by locale.

### 5.7 Observability and operations
- Structured JSON logs with request id and user id (hashed). Sentry for errors with release tags and source maps.
- Metrics worth alerting on: 5xx rate, queue lag, failed reminders, webhook failures, AI error rate, parser failure rate per site.
- `docs/ops/runbook.md`: how to deploy, roll back, rotate secrets, replay a webhook, and handle a data deletion request.

### 5.8 Privacy and compliance
- Privacy policy and terms pages in the web app (draft text clearly marked for my review).
- Data export and deletion (see §3.1). Retention: delete `job_events` payloads and AI logs older than 18 months.
- A data inventory in `docs/privacy.md`: what we collect, why, where it is stored, who processes it (subprocessors).
- Built to satisfy India's DPDP Act and Rules and US state privacy laws at a basic level: notice, consent, access, deletion, breach procedure.

---

## 6. Testing requirements

| Layer | Tool | What must be covered |
| --- | --- | --- |
| Unit | Vitest | services, plan limits, quota logic, money/currency utils, field-matching, date/timezone logic |
| Parsers | Vitest + jsdom | every fixture in `fixtures/` produces the expected snapshot; JSON-LD parser; fallback parser |
| Autofill | Vitest + jsdom | fill results on form fixtures, React-controlled input handling, per-country synonyms |
| Integration | Vitest + Testcontainers | API routes against real Postgres and Redis; auth; user scoping (user A can never read user B's data); webhooks; reminders with fake timers |
| E2E web | Playwright | sign in (test auth mode), create/move/delete job, set reminder, upgrade flow with Razorpay mocked, export and delete account; axe accessibility check on each page |
| E2E extension | Playwright with the built extension loaded | save from a local fixture page, duplicate detection, autofill on a local form fixture |
| Contract | zod schemas | API responses validated against shared schemas in tests |

Rules:
- Coverage thresholds enforced in CI: 80% lines for `packages/shared`, `packages/parsers` and API services; no threshold on UI components but critical flows must have E2E tests.
- Every bug fix starts with a failing test.
- A dedicated security test suite: authz scoping, rate limits, webhook signature rejection, log redaction.
- Seed script with realistic fake data (`pnpm db:seed`) for local dev and E2E.

---

## 7. Implementation notes

### 7.1 Environments
`local` (Docker Compose), `staging`, `production`. Separate databases, keys, OAuth clients and Razorpay test/live modes. A `TEST_AUTH` mode exists only when `NODE_ENV=test`.

### 7.2 Deployment (suggested; confirm with me before provisioning anything)
API and worker as Docker images on Railway, Render or Fly.io (Mumbai or Singapore region). Postgres on Neon or Supabase. Redis on Upstash. Web app on Cloudflare Pages or Vercel. Migrations run as a release step, never at app boot.

### 7.3 Parser fixtures (I provide these)
I will save real pages with "Save page as → HTML only" into `fixtures/<site>/<case>.html` (for example `fixtures/naukri/job-basic.html`, `fixtures/naukri/job-no-salary.html`, `fixtures/greenhouse/form-basic.html`). For each fixture, create an `expected.json` snapshot after I confirm the values. If a site has no fixture yet, write the parser interface and a TODO, and tell me which fixtures you need.

Parser order: JSON-LD `JobPosting` → site-specific parser → generic fallback. Prefer stable attributes (`data-*`, ARIA, semantic tags) over generated class names. Each parser returns `ParsedJob | ParseFailure` with a list of missing fields.

### 7.4 Field-matching for autofill
A scored matcher: normalize label text, compare against synonym lists per profile field and country, pick the highest score above a threshold, never fill below it. Keep the dictionary in data files with tests for each synonym.

### 7.5 Extension ↔ web app auth
User signs in on the web app. The web app sends a one-time code to the extension through `externally_connectable` messaging. The extension exchanges it at `/v1/extension/token` for a short-lived access token (15 min) and a rotating refresh token stored in `chrome.storage.local`. Logout or account deletion revokes all extension tokens. Write tests for expiry, rotation and revocation.

### 7.6 CI/CD (GitHub Actions)
On every PR: install with cache → typecheck → lint → unit → integration (Testcontainers) → build all apps → E2E (web + extension) → upload Playwright traces on failure. On merge to `main`: deploy to staging automatically. Production deploy on a tagged release with manual approval. Extension: build a versioned zip artifact on tag; publishing to the Chrome Web Store stays manual.

### 7.7 Documentation

Docs explain the *why*: decisions, rules, flows and trade-offs. Anything that can be generated (OpenAPI reference, schema field lists) is generated, not hand-copied. Docs are written in the milestone that builds the thing they describe, never as invented content upfront.

```
docs/
├── product/
│   ├── prd.md               # requirements, user stories, acceptance criteria (from §3)
│   ├── plans-pricing.md     # free vs Pro limits, prices per country
│   └── roadmap.md           # milestones, later items, out of scope
├── planning/
│   ├── milestones.md        # task breakdown and status per milestone
│   ├── review-checklist.md  # engineering principles from §5.0 as a checklist for every milestone and PR
│   └── decisions/           # ADRs: 0001-monorepo-pnpm-turbo.md, 0002-auth-provider.md, ...
├── architecture/
│   ├── overview.md          # system diagram (Mermaid), components, data flow
│   ├── patterns.md          # design patterns used, where they live in the code, and why (from §5.0.1)
│   ├── tech-stack.md        # every tool and library: purpose, version, why chosen, alternatives, link to its ADR
│   ├── extension.md         # MV3 pieces, permissions, parsers, autofill, LinkedIn rules
│   ├── background-jobs.md   # worker, queues, reminders, retries, idempotency
│   └── ai.md                # LLM client, prompts, quotas, cost tracking, injection hygiene
├── api/
│   ├── conventions.md       # versioning, errors, pagination, rate limits, idempotency
│   ├── endpoints.md         # short endpoint index; full reference = generated OpenAPI
│   └── webhooks.md          # payment events, signature checks, replay
├── auth.md                  # Google sign-in, sessions, extension token handoff, revocation
├── db/
│   ├── schema.md            # tables, relations, indexes, and why
│   ├── migrations.md        # create, run, roll back
│   └── data-retention.md    # what is deleted when
├── design/
│   ├── design-system.md     # colors, type, spacing, components
│   ├── ux-flows.md          # save job, fill form, upgrade, onboarding
│   └── accessibility.md     # WCAG targets, keyboard rules
├── testing/
│   ├── strategy.md          # test layers, what each covers, coverage targets (from §6)
│   ├── fixtures.md          # how to save pages, naming, expected.json
│   └── e2e.md               # Playwright setup, loading the extension, test auth mode
├── security.md              # threat model, checklist from §5.3, encryption, secrets, review findings
├── privacy.md               # data inventory, consent, DPDP / US state laws, subprocessors
├── billing.md               # payment flow, plan state machine, downgrades, refunds
├── ops/
│   ├── environments.md      # local, staging, production; env variables per environment
│   ├── deployment.md        # CI/CD, release steps, extension publishing
│   ├── runbook.md           # rollback, rotate keys, replay webhook, delete user data
│   └── observability.md     # logs, Sentry, alerts, dashboards
└── launch/
    ├── store-listing.md     # Chrome Web Store text, screenshots, permission justifications
    └── checklist.md         # pre-launch checklist
```

Per-app `CLAUDE.md` files hold rules local to that code:

- `apps/extension/CLAUDE.md`: MV3 constraints, permission policy, "never inject on linkedin.com", no remote code, parser and fixture workflow.
- `apps/api/CLAUDE.md`: routes → services → repositories layering, user scoping, how to add an endpoint, error format.
- `apps/web/CLAUDE.md`: UI conventions, data fetching and state rules, loading/empty/error states, accessibility.
- `apps/worker/CLAUDE.md`: job naming, idempotency, retry and backoff rules.

Which milestone writes which docs (Milestone 0 creates every file as a skeleton):

| Milestone | Docs it fills in |
| --- | --- |
| M0 | `CLAUDE.md` files, README, CONTRIBUTING, `product/prd.md`, `product/roadmap.md`, `planning/milestones.md`, `architecture/overview.md`, `architecture/tech-stack.md`, `ops/environments.md`, `testing/strategy.md`, first ADRs, `architecture/patterns.md` skeleton |
| M1 | `auth.md`, `db/schema.md`, `db/migrations.md`, `api/conventions.md`, `api/endpoints.md` |
| M2 | `architecture/extension.md`, `architecture/patterns.md` (parser patterns), `testing/fixtures.md`, `testing/e2e.md` |
| M3 | `design/ux-flows.md` (fill flow), encryption section of `security.md`, profile fields in `privacy.md` |
| M4 | `architecture/background-jobs.md` |
| M5 | `billing.md`, `api/webhooks.md`, `product/plans-pricing.md` |
| M6 | `architecture/ai.md` |
| M7 | `security.md` (review findings), `privacy.md`, `db/data-retention.md`, `design/design-system.md`, `design/accessibility.md`, `ops/observability.md`, `ops/runbook.md` |
| M8 | `ops/deployment.md`, `launch/store-listing.md`, `launch/checklist.md`, CHANGELOG |

---

## 8. Milestones (stop after each for my review)

**M0 – Foundation**
Monorepo, tooling (including every automated check listed in §5.0), Docker Compose, env validation, CI skeleton, empty apps that build and run, one passing test per package. Create the full documentation skeleton from §7.7 (every file with a title, a one-line purpose and TODO headings; no invented content), the root `CLAUDE.md`, the per-app `CLAUDE.md` files, `README.md`, `CONTRIBUTING.md`, `CHANGELOG.md`, `.env.example`, and ADRs 0001+ for the choices made so far.
*Done when:* `pnpm dev` starts everything locally; `pnpm test` and CI are green.

**M1 – Auth, data and tracker**
Schema + migrations, Google sign-in, repository layer with user scoping, jobs CRUD API, kanban + list view, job events, seed data, authz tests.
*Done when:* I can sign in, create and move jobs, and the scoping test suite passes.

**M2 – Extension: save jobs**
WXT extension, token handoff, popup and side panel, site registry, JSON-LD parser, Naukri, Instahyre, Wellfound and Cutshort parsers (from fixtures), LinkedIn popup-only save, generic fallback, duplicate check, offline queue, consent screen, Playwright extension tests.
*Done when:* I can save jobs from fixture pages and real pages and see them on the board.

**M3 – Profile and autofill**
Profile with country-specific fields and encryption, résumé upload, field matcher + dictionary, autofill across frames, highlight and report, tests on form fixtures.
*Done when:* "Fill" correctly completes my test forms and never submits.

**M4 – Reminders and email**
BullMQ worker, delayed reminders with time zones, email templates, Chrome notifications, idempotency tests.

**M5 – Plans, billing and limits**
`plans.ts`, limit enforcement, Razorpay checkout + webhooks (test mode), billing page, downgrade behaviour, webhook test suite. `BillingProvider` interface ready for a second provider.

**M6 – AI features**
Provider-agnostic LLM client, cover letter, question answer, match score, quotas, cost logging, saved answers library, prompt-injection hygiene, mocked tests.

**M7 – Stats, polish and hardening**
Stats page, accessibility pass with axe, performance budgets checked, security review against §5.3 (write findings to `docs/security.md` under "Review findings" and fix them), Sentry and PostHog wired, privacy/terms pages, export/delete account, runbook.

**M8 – Launch readiness**
Staging deploy, production deploy plan, Chrome Web Store listing assets checklist (description, screenshots list, privacy disclosures, permission justifications), `docs/launch/store-listing.md`, and a pre-launch checklist in `docs/launch/checklist.md`.

**Later (do not build until I ask):** Greenhouse and Lever autofill adapters for the US, US pricing via a merchant of record, Workday support, Firefox/Edge release, Gmail sync, college/bootcamp team plans.

---

## 9. Definition of done (applies to every milestone)

- Typecheck, lint (including import boundaries and unused-code checks), unit, integration and E2E tests pass locally and in CI.
- The review checklist (§5.0) has been gone through, with any knowing exceptions explained.
- New behaviour has tests; coverage thresholds hold.
- No secrets, PII or sensitive fields in code, logs or fixtures committed to git.
- The docs this milestone owns (§7.7) are written or updated, new ADRs are added for decisions made, and `CLAUDE.md` still matches how the repo works.
- Loading, empty and error states exist for every new screen.
- You have summarized what changed, how to verify it, and any open questions.
