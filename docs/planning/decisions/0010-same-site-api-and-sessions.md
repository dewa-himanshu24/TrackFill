# 0010. Same-site API with cookie sessions in Postgres

Status: Accepted · Date: 2026-12-14

## Context

Sessions are HTTP-only, Secure, SameSite cookies (PROMPT.md §3.1). The web app (port 5173) and API (port 3000) are different origins in development.

## Decision

- The browser always talks to the API under the web app's own origin at `/api/*`: through the Vite dev proxy locally, and through the hosting layer's routing or a same-site subdomain in staging and production (decided in M8). Cookies are therefore first-party and `SameSite=Lax`.
- Better Auth is mounted at `/api/auth/*`; our REST API is at `/api/v1/*` in the browser and `/v1/*` behind the proxy.
- Sessions are stored in Postgres (Better Auth's default), with no Redis session cache yet.
- CSRF: state-changing requests with cookie auth must carry `Content-Type: application/json` and an `Origin` that matches `WEB_ORIGIN`; Better Auth also checks origins on its own routes.
- `TEST_AUTH`: only when `NODE_ENV=test`, a `POST /v1/test/sign-in` route creates a user and session for E2E and integration tests. The route is never registered in other environments, and a test proves it.

## Alternatives

- Cross-site API with `SameSite=None` cookies: weaker and blocked by more browsers.
- Bearer tokens in the web app: tokens readable by JavaScript.
- Redis-backed sessions: faster lookups, but adds a moving part before it's needed.

## Consequences

- Production hosting must put the API on the same site as the web app (M8).
- The extension uses its own token handoff (M2), not these cookies.
