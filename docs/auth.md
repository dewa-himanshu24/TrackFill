# Authentication

Google sign-in, sessions, the test sign-in used by tests, and revocation. Decisions: [ADR 0002](planning/decisions/0002-auth-provider.md) (Better Auth), [ADR 0007](planning/decisions/0007-users-table-is-auth-user.md) (one `users` table), [ADR 0010](planning/decisions/0010-same-site-api-and-sessions.md) (same-site API and cookie sessions).

## How it fits together

- [Better Auth](https://www.better-auth.com) runs inside the API (`apps/api/src/auth/better-auth.ts`) with the Drizzle adapter, mounted at `/api/auth/*`. It owns the `users`, `sessions`, `accounts` and `verifications` tables.
- The rest of the API sees auth only through the `AuthPort` interface (`apps/api/src/auth/auth.ts`): "who is this request?" Routes under `/api/v1` (except the providers route and test sign-in) need a session; `routes/authenticate.ts` answers 401 problem+json otherwise.
- The browser talks to the API on the same site: Vite proxies `/api` in development, and production serves both under one domain (ADR 0010). Cookies are therefore first-party.

## Google sign-in

1. The sign-in page asks `GET /api/v1/auth/providers` which methods are on. Google is on only when both `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` are set; with neither, the button is disabled and says so. Setting only one fails at startup.
2. The button posts to `/api/auth/sign-in/social` with `provider: google` and the page to return to. Only same-site paths starting with `/` are accepted as the return page, so it can't be used as an open redirect.
3. Google redirects back to `/api/auth/callback/google`; Better Auth creates or links the user and sets the session cookie. A failed sign-in returns to `/sign-in?error=google`.
4. OAuth tokens stored in `accounts` are encrypted at rest (`encryptOAuthTokens`). We only request the default `openid email profile` scopes.

### Setting up a Google OAuth client (local)

1. In Google Cloud Console, create an OAuth client of type **Web application**.
2. Authorized JavaScript origin: `http://localhost:5173`.
3. Authorized redirect URI: `http://localhost:5173/api/auth/callback/google`.
4. Put the client id and secret in your `.env` as `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET`, then restart the API.

Staging and production each get their own OAuth client with their own origin (see [ops/environments.md](ops/environments.md)).

## Sessions

- One HTTP-only cookie, `better-auth.session_token`, `SameSite=Lax`, `Secure` in production. The session row lives in `sessions`; the cookie holds a signed token.
- A session lasts **7 days** and slides forward at most once a day of use (`session.expiresIn` and `updateAge` in `better-auth.ts`).
- `BETTER_AUTH_SECRET` signs cookies and encrypts tokens. It must be at least 32 characters; the local placeholder in `.env.example` is refused when `NODE_ENV=production`.
- CSRF: state-changing `/api` requests whose `Origin` is not `WEB_ORIGIN`, or that a browser marks `Sec-Fetch-Site: cross-site`, get 403. The API accepts only JSON bodies (no `text/plain`), so a plain cross-site form cannot reach it either. Together with `SameSite=Lax` this covers the cases in ADR 0010.

## Test sign-in

PROMPT.md §7.1: a test auth mode exists only when `NODE_ENV=test`.

- `TEST_AUTH=true` is rejected at startup unless `NODE_ENV=test`.
- When on, `POST /api/v1/test/sign-in` with `{ email?, name? }` signs in as the user with that email, creating them if needed, and sets the same session cookie as Google sign-in. It is hidden from the OpenAPI docs.
- Integration tests, end-to-end tests and the web app's "Sign in as the demo user" button use it. To try the app locally before Google is set up, run the API with `NODE_ENV=test TEST_AUTH=true` and seed the demo user (`pnpm --filter @trackfill/api db:seed`).

## Signing out and revocation

- "Sign out" calls `/api/auth/sign-out`, which deletes the session row and clears the cookie. The web app also clears its query cache.
- Deleting a session row revokes it immediately: the next request with that cookie gets 401.
- Deleting a user cascades to their sessions and accounts (and jobs).

## Extension token handoff

TODO (M2): written when the extension signs in.
