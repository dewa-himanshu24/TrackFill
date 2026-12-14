# 0011. Extension token handoff with opaque, rotating tokens

Status: Accepted · Date: 2026-12-14

## Context

The extension can't use the web app's cookies (ADR 0010): its requests come from a `chrome-extension://` origin. PROMPT.md §7.5 fixes the shape: the user signs in on the web app, which sends a one-time code to the extension through `externally_connectable`; the extension exchanges it at `/v1/extension/token` for a 15-minute access token and a rotating refresh token kept in `chrome.storage.local`. Logout and account deletion revoke all extension tokens.

## Decision

- **One-time code**: `POST /api/v1/extension/codes` (cookie session) returns a random 32-byte code valid for 60 seconds. Redis stores only its SHA-256 hash, and the exchange uses `GETDEL`, so a code works once.
- **Handoff**: the web app's `/connect-extension` page, after the user clicks "Connect", calls `chrome.runtime.sendMessage(extensionId, { type: 'trackfill/connect', code })`. Allowed extension ids come from `VITE_EXTENSION_IDS`. The extension accepts the message only from the configured web origin.
- **Tokens are opaque random strings, not JWTs.** Postgres stores their SHA-256 hashes in `extension_tokens` with a family id, kind (`access` or `refresh`), expiry, `used_at` and `revoked_at`. Every request looks its token up, so revocation takes effect immediately. That costs one indexed lookup per request, the same as a cookie session.
- **Lifetimes**: access tokens 15 minutes, refresh tokens 30 days.
- **Rotation and reuse detection**: a refresh marks the old refresh token used and issues a new pair in the same family. Presenting a used refresh token again means it leaked, so the whole family is revoked.
- **Revocation**: extension sign-out revokes its family (`POST /api/v1/extension/revoke`). Web sign-out revokes every extension token of the user. Account deletion (M7) will do the same.
- **Bearer requests and CSRF**: a request with `Authorization: Bearer` is authenticated only by that token, never by cookies. It is exempt from the cookie CSRF origin check, because a cross-site page can't make the browser attach a bearer token.
- **No CORS**: the extension calls the API under the web origin, which is in its host permissions; Chrome exempts such requests from CORS. No cross-origin browser access is opened.

## Alternatives

- **JWT access tokens**: no lookup per request, but revocation waits for expiry (up to 15 minutes), and the signing key adds rotation work.
- **Reusing Better Auth's bearer plugin**: ties extension tokens to web sessions and has no rotating refresh token.
- **Codes in Postgres**: needs a cleanup job; Redis expiry does it for free.

## Consequences

- The web app needs the extension's id at build time: a fixed development key in `wxt.config.ts` gives a stable local id, and the Chrome Web Store id is set for production (M8).
- Firefox has no `externally_connectable` for web pages; a Firefox handoff waits until Firefox is released ("Later").
