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
| API                        | http://127.0.0.1:3000 (`/healthz`, `/readyz`, `/docs`)               |
| Postgres                   | localhost:54320 (user, password and database: `trackfill`)           |
| Redis                      | localhost:6379                                                       |
| RustFS (S3)                | http://localhost:9000, console http://localhost:9001/rustfs/console/ |
| Mailpit                    | SMTP localhost:1025, inbox http://localhost:8025                     |

## Variables

| Variable                                                                            | Used by                 | Local value                             | Notes                                                                                                                                                   |
| ----------------------------------------------------------------------------------- | ----------------------- | --------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `NODE_ENV`                                                                          | api, worker             | `development`                           | `development`, `test` or `production`                                                                                                                   |
| `LOG_LEVEL`                                                                         | api, worker             | `info`                                  | pino level                                                                                                                                              |
| `API_HOST`, `API_PORT`                                                              | api                     | `127.0.0.1`, `3000`                     |                                                                                                                                                         |
| `WEB_ORIGIN`                                                                        | api, worker             | `http://localhost:5173`                 | The web app's origin: Better Auth's base URL and the only origin allowed to make state-changing requests; the worker links to it in emails              |
| `DATABASE_URL`                                                                      | api, worker             | local Postgres                          | Required                                                                                                                                                |
| `REDIS_URL`                                                                         | api, worker             | local Redis                             | Required                                                                                                                                                |
| `BETTER_AUTH_SECRET`                                                                | api                     | placeholder in `.env.example`           | At least 32 characters; signs session cookies. The placeholder is refused in production                                                                 |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`                                          | api                     | empty                                   | Google OAuth client; set both or neither. See [auth.md](../auth.md)                                                                                     |
| `TEST_AUTH`                                                                         | api                     | `false`                                 | `true` enables test sign-in; refused unless `NODE_ENV=test`                                                                                             |
| `PROFILE_ENCRYPTION_KEYS`                                                           | api                     | unset (a fixed development key)         | Versioned AES-256-GCM keys, `1:<base64 32 bytes>,2:…`; the newest encrypts (ADR 0014). Required in production, and the development key is refused there |
| `S3_ENDPOINT`, `S3_REGION`, `S3_BUCKET`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY` | api                     | unset (RustFS from `compose.yaml`)      | Private résumé storage (ADR 0015). Bucket and keys are required in production; locally the bucket is created on first start                             |
| `STORAGE_DRIVER`                                                                    | api                     | `s3`                                    | `memory` keeps résumés in memory for integration tests; refused unless `NODE_ENV=test`                                                                  |
| `EMAIL_DRIVER`                                                                      | worker                  | `mailpit`                               | `mailpit` (local, inbox at http://localhost:8025) or `resend`; Mailpit is refused in production (ADR 0018)                                              |
| `EMAIL_ENABLED`                                                                     | worker                  | `true`                                  | Kill switch: `false` sends no email; reminders still fire and Chrome notifications still show                                                           |
| `EMAIL_FROM`                                                                        | worker                  | `TrackFill <reminders@trackfill.local>` | Sender of reminder emails; in production an address on a domain verified with Resend (M8)                                                               |
| `MAILPIT_URL`                                                                       | worker                  | `http://localhost:8025`                 | Mailpit's HTTP API                                                                                                                                      |
| `RESEND_API_KEY`                                                                    | worker                  | unset                                   | Required with `EMAIL_DRIVER=resend`. No key is created before deployment (M8), and only with approval                                                   |
| `BILLING_DRIVER`                                                                    | api                     | `fake`                                  | `fake` (a local checkout page that sends signed test webhooks) or `razorpay`; `fake` is refused in production (ADR 0021)                                |
| `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`                                            | api                     | unset                                   | Required with `BILLING_DRIVER=razorpay`. Test keys (`rzp_test_`) only; `rzp_live_` is refused outside production                                        |
| `RAZORPAY_WEBHOOK_SECRET`                                                           | api                     | unset                                   | Required with `BILLING_DRIVER=razorpay`; verifies `X-Razorpay-Signature` (ADR 0022)                                                                     |
| `RAZORPAY_PLAN_MONTHLY`, `RAZORPAY_PLAN_YEARLY`                                     | api                     | unset                                   | Required with `BILLING_DRIVER=razorpay`; plan ids from Razorpay's dashboard                                                                             |
| `ALLOW_REMOTE_DATABASE`                                                             | api (`db:migrate` only) | unset                                   | Lets migrations run against a non-local host; needs approval first                                                                                      |
| `WEB_PORT`, `API_PROXY_TARGET`                                                      | web (Vite)              | `5173`, `http://127.0.0.1:3000`         | Dev server port and where `/api` is proxied; used by the E2E stack                                                                                      |
| `VITE_EXTENSION_IDS`                                                                | web (build)             | unset (the dev id)                      | Comma-separated extension ids the Connect page may message; defaults to `DEV_EXTENSION_ID`                                                              |
| `WXT_WEB_ORIGIN`                                                                    | extension (build)       | `http://localhost:5173`                 | The web origin the extension talks to and accepts the connect message from                                                                              |
| `WXT_STORE_BUILD`                                                                   | extension (build)       | unset                                   | `true` leaves the dev signing key out of production builds for the Web Store                                                                            |
| `WXT_E2E_HOSTS`                                                                     | extension (E2E build)   | unset                                   | Extra origins the E2E build may read; also moves its output to `.output/e2e`. Never set for real builds                                                 |

Staging and production values: TODO (M8).
