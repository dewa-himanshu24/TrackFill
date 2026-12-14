# API conventions

Versioning, errors, pagination, rate limits and idempotency. Request and response shapes are zod schemas in `packages/shared`, used by the API (validation and OpenAPI) and by the web app (response validation), so both sides share one definition.

## Paths and versioning

- Product endpoints live under `/api/v1/*`. Better Auth owns `/api/auth/*`. Probes (`/healthz`, `/readyz`) and the docs (`/docs`) sit at the root.
- A breaking change (removing or renaming a field, changing its meaning, tightening validation) goes in `/api/v2`, with `/api/v1` kept until the previous extension release is gone. Adding optional fields or new endpoints is not breaking.
- JSON only. Request bodies must be `application/json` (other content types get 415). Field names are `camelCase`; dates are ISO 8601 strings in UTC; ids are UUIDv7.

## Errors (RFC 9457)

Every error is `application/problem+json`, shaped by `problemSchema`:

```json
{
  "type": "https://trackfill.app/problems/validation",
  "title": "Invalid request",
  "status": 400,
  "detail": "title: Required",
  "errors": [{ "path": "body.title", "message": "Required" }],
  "requestId": "0190…"
}
```

| Status | `type` suffix     | When                                                                          |
| ------ | ----------------- | ----------------------------------------------------------------------------- |
| 400    | `validation`      | Body, query, params or headers fail their schema; `errors` lists each field   |
| 401    | `unauthenticated` | No valid session                                                              |
| 403    | `forbidden`       | Cross-site request blocked (CSRF check)                                       |
| 404    | `not-found`       | No such resource **for this user** (another user's job is also 404)           |
| 409    | `conflict`        | Idempotency key still in progress; a racing duplicate save                    |
| 429    | `rate-limited`    | Too many requests                                                             |
| 500    | `internal`        | Anything unexpected; the detail is generic and the stack trace is only logged |

Services throw typed errors (`apps/api/src/errors.ts`); `plugins/error-handler.ts` maps them. Stack traces and SQL never reach the client.

## Pagination

Lists use keyset (cursor) pagination: `?limit=50&cursor=…`. `limit` is 1 to 500 (default 50). The response is `{ items, nextCursor }`; `nextCursor` is null on the last page. Cursors are opaque (base64url JSON of the sort keys) and only valid with the same sort and filters. Keyset pagination stays fast and doesn't skip or repeat rows when jobs are added between pages.

`GET /api/v1/jobs` sorts with `sort=updated-desc` (default), `created-desc`, `company-asc` or `board` (stage, then order key, as the kanban shows it).

## Rate limits

300 requests per minute per client IP across the API, counted in Redis so every API instance shares the count (`plugins/security.ts`). `/healthz` and `/readyz` are exempt. Over the limit returns 429 with `retry-after`. If Redis is down, requests are served without limiting rather than failing; `/readyz` reports Redis as down. Per-user quotas for paid features (AI, M6) are separate.

## Idempotency keys

`POST /api/v1/jobs` accepts an `Idempotency-Key` header (8–200 characters; the web app sends a UUID per submit). The key is scoped to the user and kept for 24 hours in Redis:

- First request: the job is created (201) and the key remembers its id.
- Retry with the same key: returns the same job (200) without creating another.
- Retry while the first is still running: 409, try again shortly.

Duplicate detection is separate and needs no key: saving a posting whose normalized URL the user already saved returns the existing job with `duplicate: true` and status 200.

Moves and edits are naturally idempotent (they set state rather than add to it), so they take no key.

## Request ids

Every response carries `x-request-id`. The API uses the caller's `x-request-id` if present, otherwise generates a UUID. It is in every log line for that request and in every problem body as `requestId`, so a user's error report leads straight to the logs.

## Security headers and CSRF

Helmet sets the standard security headers. State-changing `/api` requests from another origin are refused (see [auth.md](../auth.md#sessions)).
