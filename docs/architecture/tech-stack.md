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

| Library                 | Version | Used in              | Purpose                                                  |
| ----------------------- | ------- | -------------------- | -------------------------------------------------------- |
| zod                     | 4.6.7   | shared, api, worker  | Validation and contracts                                 |
| Fastify                 | 5.12.9  | api                  | HTTP server                                              |
| pino                    | 10.4.0  | api, worker          | Structured logs with redaction (pino-pretty 13.2 in dev) |
| React                   | 19.3.1  | web, extension       | UI                                                       |
| Vite                    | 8.4.2   | web (and inside WXT) | Build and dev server                                     |
| TanStack Router         | 1.171.0 | web                  | File-based routing, code splitting                       |
| TanStack Query          | 5.108.7 | web                  | Server-state cache                                       |
| Tailwind CSS            | 4.3.5   | web, extension       | Styling                                                  |
| WXT                     | 0.21.5  | extension            | MV3 extension framework                                  |
| jsdom                   | 31.3.0  | tests                | DOM for component tests                                  |
| Testing Library (React) | 16.3.3  | tests                | Component tests                                          |

Added in later milestones (ADR or entry here when installed): Drizzle ORM, Better Auth ([0002](../planning/decisions/0002-auth-provider.md)), BullMQ, Testcontainers, Playwright, MSW, dnd-kit, react-hook-form, Sentry, PostHog, Resend, Razorpay.

## Local services

| Service  | Image                     | Purpose                                  | ADR                                                               |
| -------- | ------------------------- | ---------------------------------------- | ----------------------------------------------------------------- |
| Postgres | `postgres:19.0-alpine`    | Database                                 |                                                                   |
| Redis    | `redis:8.12-alpine`       | Queues, rate limits                      |                                                                   |
| RustFS   | `rustfs/rustfs:1.0.7`     | S3-compatible storage (stands in for R2) | [0006](../planning/decisions/0006-rustfs-local-object-storage.md) |
| Mailpit  | `axllent/mailpit:v1.35.1` | Catches local email                      |                                                                   |

## License exceptions

Development-only, never shipped: lightningcss (MPL-2.0), argparse (Python-2.0), caniuse-lite (CC-BY-4.0). See [ADR 0005](../planning/decisions/0005-quality-gates.md).
