# Tech stack

Every tool and library: purpose, installed version, why it was chosen, and its ADR. Versions are what `pnpm install` resolved on 2026-12-14; update this table whenever a dependency is added or changes major version.

## Runtime and tooling

| Tool               | Version               | Purpose                             | Why                                               | ADR                                                                                                                          |
| ------------------ | --------------------- | ----------------------------------- | ------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| Node.js            | 26.15 (LTS)           | Runtime for API, worker and tooling | Current LTS; native TypeScript type stripping     | [0001](../planning/decisions/0001-monorepo-pnpm-turbo.md), [0004](../planning/decisions/0004-native-typescript-execution.md) |
| pnpm               | 12.29                 | Package manager, workspaces         | Strict layout, build-script allowlist             | [0001](../planning/decisions/0001-monorepo-pnpm-turbo.md)                                                                    |
| Turborepo          | 2.11.14               | Task running and caching            | Named in the brief                                | [0001](../planning/decisions/0001-monorepo-pnpm-turbo.md)                                                                    |
| TypeScript         | 6.0.3                 | Types everywhere                    | Latest that typescript-eslint supports            | [0003](../planning/decisions/0003-typescript-6.md)                                                                           |
| ESLint             | 10.17.0               | Linting                             | With typescript-eslint 8.75 (strict-type-checked) | [0005](../planning/decisions/0005-quality-gates.md)                                                                          |
| Prettier           | 3.10.2                | Formatting                          | Standard                                          |                                                                                                                              |
| dependency-cruiser | 18.9.1                | Import boundaries, cycles           | One config for all boundary rules                 | [0005](../planning/decisions/0005-quality-gates.md)                                                                          |
| knip               | 6.55.0                | Unused files, exports, dependencies | Monorepo-aware                                    | [0005](../planning/decisions/0005-quality-gates.md)                                                                          |
| lefthook           | 2.3.2                 | Git hooks                           | Single binary, no extra packages                  | [0005](../planning/decisions/0005-quality-gates.md)                                                                          |
| commitlint         | 21.3.0                | Conventional Commit messages        | Standard                                          | [0005](../planning/decisions/0005-quality-gates.md)                                                                          |
| gitleaks           | 8.30 (system install) | Secret scanning                     | Standard; runs in hook and CI                     | [0005](../planning/decisions/0005-quality-gates.md)                                                                          |
| Vitest             | 5.1.2                 | Unit tests, coverage (v8)           | Vite-native, fast                                 |                                                                                                                              |

## Apps and packages

| Library                      | Version                     | Used in              | Purpose                                                                                                                                                                      |
| ---------------------------- | --------------------------- | -------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| zod                          | 4.6.7                       | shared, api, worker  | Validation and contracts                                                                                                                                                     |
| Fastify                      | 5.12.9                      | api                  | HTTP server                                                                                                                                                                  |
| pino                         | 10.4.0                      | api, worker          | Structured logs with redaction (pino-pretty 13.2 in dev)                                                                                                                     |
| React                        | 19.3.1                      | web, extension       | UI                                                                                                                                                                           |
| Vite                         | 8.4.2                       | web (and inside WXT) | Build and dev server                                                                                                                                                         |
| TanStack Router              | 1.171.0                     | web                  | File-based routing, code splitting                                                                                                                                           |
| TanStack Query               | 5.108.7                     | web                  | Server-state cache                                                                                                                                                           |
| Tailwind CSS                 | 4.3.5                       | web, extension       | Styling                                                                                                                                                                      |
| WXT                          | 0.21.5                      | extension            | MV3 extension framework                                                                                                                                                      |
| jsdom                        | 31.3.0                      | tests                | DOM for component tests                                                                                                                                                      |
| Testing Library (React)      | 16.3.3                      | tests                | Component tests                                                                                                                                                              |
| user-event                   | 14.6.15                     | tests                | Realistic typing and clicks in component tests                                                                                                                               |
| Drizzle ORM                  | 0.45.4                      | api                  | Typed SQL and schema; drizzle-kit 0.31.11 generates migrations ([0007](../planning/decisions/0007-users-table-is-auth-user.md))                                              |
| @aws-sdk/client-s3           | 3.1189.0                    | api                  | Résumé storage: S3 API for RustFS locally and R2 later; `s3-request-presigner` 3.1189.0 signs 5-minute download links ([0015](../planning/decisions/0015-resume-storage.md)) |
| node-postgres (pg)           | 8.23.1                      | api                  | Postgres driver                                                                                                                                                              |
| Better Auth                  | 1.7.30                      | api                  | Google sign-in and cookie sessions ([0002](../planning/decisions/0002-auth-provider.md), [0010](../planning/decisions/0010-same-site-api-and-sessions.md))                   |
| ioredis                      | 6.1.1                       | api                  | Redis client: rate limits, idempotency keys                                                                                                                                  |
| uuid                         | 14.0.3                      | api                  | UUIDv7 ids                                                                                                                                                                   |
| @fastify/helmet              | 13.2.1                      | api                  | Security headers                                                                                                                                                             |
| @fastify/rate-limit          | 11.3.0                      | api                  | Rate limits shared through Redis                                                                                                                                             |
| @fastify/swagger, swagger-ui | 9.10.0, 6.1.5               | api                  | OpenAPI spec and `/docs` (outside production)                                                                                                                                |
| fastify-type-provider-zod    | 7.0.0                       | api                  | zod schemas as Fastify route schemas and OpenAPI                                                                                                                             |
| dnd-kit                      | core 6.3.1, sortable 10.0.0 | web                  | Kanban drag and drop with keyboard support and announcements                                                                                                                 |
| Testcontainers               | 12.2.2                      | api, e2e tests       | Real Postgres and Redis in integration and E2E tests                                                                                                                         |
| Playwright                   | 1.66.0                      | e2e tests            | End-to-end tests in Chrome                                                                                                                                                   |
| @axe-core/playwright         | 4.14.1                      | e2e tests            | WCAG 2.2 AA checks on each page                                                                                                                                              |

Added in later milestones (ADR or entry here when installed): BullMQ, MSW, react-hook-form, Sentry, PostHog, Resend, Razorpay. M1 needed neither MSW (component tests use an in-memory fake `fetch`) nor react-hook-form (the job forms are small enough for plain state).

## Local services

| Service  | Image                     | Purpose                                  | ADR                                                               |
| -------- | ------------------------- | ---------------------------------------- | ----------------------------------------------------------------- |
| Postgres | `postgres:19.0-alpine`    | Database                                 |                                                                   |
| Redis    | `redis:8.12-alpine`       | Queues, rate limits                      |                                                                   |
| RustFS   | `rustfs/rustfs:1.0.7`     | S3-compatible storage (stands in for R2) | [0006](../planning/decisions/0006-rustfs-local-object-storage.md) |
| Mailpit  | `axllent/mailpit:v1.35.1` | Catches local email                      |                                                                   |

## License exceptions

Development-only, never shipped: lightningcss (MPL-2.0), argparse (Python-2.0), caniuse-lite (CC-BY-4.0), axe-core and @axe-core/playwright (MPL-2.0; run only in end-to-end tests, as PROMPT.md §5.7 asks). See [ADR 0005](../planning/decisions/0005-quality-gates.md).
