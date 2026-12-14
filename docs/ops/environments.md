# Environments

The environments TrackFill runs in and the variables each needs. Every variable is listed with a comment in [`.env.example`](../../.env.example) and validated at startup by the app that uses it (`apps/*/src/env.ts`).

| Environment | Purpose                                         | Services                                                                                | Keys                                  |
| ----------- | ----------------------------------------------- | --------------------------------------------------------------------------------------- | ------------------------------------- |
| local       | Development on your machine                     | Docker Compose: Postgres, Redis, RustFS, Mailpit ([`compose.yaml`](../../compose.yaml)) | Local defaults and test keys only     |
| staging     | Pre-release checks; deployed on merge to `main` | Managed services (decided in M8; see PROMPT.md §7.2)                                    | Test-mode keys (Razorpay test mode)   |
| production  | Real users                                      | Managed services                                                                        | Live keys, in the host's secret store |

Each environment has its own database, keys, OAuth client and Razorpay mode. `TEST_AUTH` mode exists only when `NODE_ENV=test`.

## Local setup

```bash
cp .env.example .env
pnpm services:up   # needs Docker
pnpm dev:apps
```

| Service                    | Address                                                              |
| -------------------------- | -------------------------------------------------------------------- |
| Web app                    | http://localhost:5173                                                |
| Extension dev server (WXT) | http://localhost:3100                                                |
| API                        | http://127.0.0.1:3000 (`/healthz`)                                   |
| Postgres                   | localhost:54320 (user, password and database: `trackfill`)           |
| Redis                      | localhost:6379                                                       |
| RustFS (S3)                | http://localhost:9000, console http://localhost:9001/rustfs/console/ |
| Mailpit                    | SMTP localhost:1025, inbox http://localhost:8025                     |

## Variables

| Variable               | Used by     | Local value             | Notes                                        |
| ---------------------- | ----------- | ----------------------- | -------------------------------------------- |
| `NODE_ENV`             | api, worker | `development`           | `development`, `test` or `production`        |
| `LOG_LEVEL`            | api, worker | `info`                  | pino level                                   |
| `API_HOST`, `API_PORT` | api         | `127.0.0.1`, `3000`     |                                              |
| `WEB_ORIGIN`           | api         | `http://localhost:5173` | The only browser origin allowed by CORS (M1) |
| `DATABASE_URL`         | api         | local Postgres          | Required                                     |
| `REDIS_URL`            | api, worker | local Redis             | Required                                     |

Staging and production values: TODO (M8).
