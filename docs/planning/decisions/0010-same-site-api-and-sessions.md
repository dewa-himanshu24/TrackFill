# 0010. Same-site API with cookie sessions in Postgres

Status: Accepted · Date: 2026-12-14

## Context

Sessions are HTTP-only, Secure, SameSite cookies (PROMPT.md §3.1). The web app (port 5173) and API (port 3000) are different origins in development.

## Decision

- The browser always talks to the API under the web app's own origin at `/api/*`: through the Vite dev proxy locally, and through the hosting layer's routing or a same-site subdomain in staging and production (decided in M8). Cookies are therefore first-party and `SameSite=Lax`.
- The API serves everything the browser calls under `/api`: Better Auth at `/api/auth/*` and the REST API at `/api/v1/*` (the brief's `/v1` version prefix, under `/api`). One proxy rule (`/api` → API, no rewrite) covers both, and the paths are the same with or without the proxy. Health checks (`/healthz`, `/readyz`) and the OpenAPI UI (`/docs`, not in production) stay at the root.
- Sessions are stored in Postgres (Better Auth's default), with no Redis session cache yet.
- CSRF: state-changing requests with cookie auth must carry `Content-Type: application/json` and an `Origin` that matches `WEB_ORIGIN`; Better Auth also checks origins on its own routes.
- `TEST_AUTH`: only when `NODE_ENV=test` (PROMPT.md §7.1), `POST /api/v1/test/sign-in` signs in the user with the given email, creating it if needed, through Better Auth's `testUtils` plugin. The route is never registered in other environments, and a test proves it. Locally, before a Google client exists, setting `NODE_ENV=test` and `TEST_AUTH=true` in `.env` lets you sign in as the seeded demo user.
- `GET /api/v1/auth/providers` (public) tells the web app which sign-in methods exist, so the sign-in page can say when Google isn't configured.

## Alternatives

- Cross-site API with `SameSite=None` cookies: weaker and blocked by more browsers.
- Bearer tokens in the web app: tokens readable by JavaScript.
- Redis-backed sessions: faster lookups, but adds a moving part before it's needed.

## Consequences

- Production hosting must put the API on the same site as the web app (M8).
- The extension uses its own token handoff (M2), not these cookies.
