# API endpoints

Short endpoint index. The full reference, with every schema, is the generated OpenAPI spec: run the API and open http://127.0.0.1:3000/docs (served outside production only). Conventions are in [conventions.md](conventions.md).

## Endpoint index

| Method | Path                              | Auth              | Purpose                                                                                                                                                            |
| ------ | --------------------------------- | ----------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| GET    | `/healthz`                        | none              | Liveness: the process is up                                                                                                                                        |
| GET    | `/readyz`                         | none              | Readiness: Postgres and Redis answer within 2 s; 503 names what failed                                                                                             |
| GET    | `/api/v1/auth/providers`          | none              | Which sign-in methods are on: `{ google, testSignIn }`                                                                                                             |
| *      | `/api/auth/*`                     | varies            | Better Auth: Google sign-in and callback, sign-out, session ([auth.md](../auth.md))                                                                                |
| POST   | `/api/v1/test/sign-in`            | none              | Test sign-in; exists only with `NODE_ENV=test` and `TEST_AUTH=true`                                                                                                |
| GET    | `/api/v1/me`                      | session or bearer | The signed-in user: name, email, country, timezone (and whether it was ever set), reminder email setting, plan                                                     |
| PATCH  | `/api/v1/me`                      | session or bearer | `{ timezone?, timezoneSource?: 'browser' \| 'user', reminderEmails? }`. A `browser` zone applies only if none was set yet; a new zone moves pending reminders      |
| PUT    | `/api/v1/jobs/:id/reminder`       | session or bearer | Set or replace the job's reminder: `{ dueDate: 'YYYY-MM-DD', note? }`, sent at 9:00 in the user's zone. 400 if that time has passed; 409 while it is being sent    |
| DELETE | `/api/v1/jobs/:id/reminder`       | session or bearer | Cancel the job's pending reminder; 204                                                                                                                             |
| GET    | `/api/v1/reminders/notifications` | session or bearer | Reminders sent in the last 7 days and not yet shown as a Chrome notification (ADR 0019)                                                                            |
| POST   | `/api/v1/reminders/:id/notified`  | session or bearer | Record that the notification was shown; 204, 404 for someone else's reminder                                                                                       |
| GET    | `/api/v1/jobs`                    | session           | List jobs: filters `stage`, `source`, `q`, `createdFrom`, `createdTo`; `sort`; cursor pages                                                                        |
| POST   | `/api/v1/jobs`                    | session           | Save a job; 201 created, or 200 with `duplicate: true` for a posting already saved                                                                                 |
| GET    | `/api/v1/jobs/:id`                | session           | One job                                                                                                                                                            |
| PATCH  | `/api/v1/jobs/:id`                | session           | Edit details or notes (not the stage)                                                                                                                              |
| POST   | `/api/v1/jobs/:id/move`           | session           | Change stage and/or order: `{ stage, afterId }`; the server computes the order key                                                                                 |
| DELETE | `/api/v1/jobs/:id`                | session           | Delete the job and its timeline; 204                                                                                                                               |
| GET    | `/api/v1/jobs/:id/events`         | session           | The job's timeline, newest first                                                                                                                                   |
| GET    | `/api/v1/jobs/lookup`             | session or bearer | Before saving: `{ match: { kind: 'url' \| 'similar', job } \| null }` for `url`, or `company` + `title`                                                            |
| POST   | `/api/v1/extension/codes`         | session only      | A one-time connect code, valid 60 s; 10 a minute                                                                                                                   |
| POST   | `/api/v1/extension/token`         | none              | Exchange a code (`grantType: 'code'`) or refresh token (`'refresh'`) for new tokens; 30 a minute                                                                   |
| POST   | `/api/v1/extension/revoke`        | none              | Extension sign-out: revokes the refresh token's whole sign-in; 204                                                                                                 |
| GET    | `/api/v1/profile`                 | session or bearer | The autofill profile, decrypted for its owner; `cache-control: no-store`                                                                                           |
| PUT    | `/api/v1/profile`                 | session or bearer | Replace the profile (all fields); also sets the account's country                                                                                                  |
| PUT    | `/api/v1/profile/resume`          | session or bearer | Upload or replace the résumé: raw `application/pdf` body, at most 5 MB, must start with `%PDF-`; original name in `x-file-name` (URI-encoded). Returns the profile |
| GET    | `/api/v1/profile/resume`          | session or bearer | `{ url, expiresAt }`: a signed download link valid for 5 minutes (web app)                                                                                         |
| GET    | `/api/v1/profile/resume/file`     | session or bearer | The PDF itself, for the extension, which can't reach storage                                                                                                       |
| DELETE | `/api/v1/profile/resume`          | session or bearer | Delete the résumé; 204                                                                                                                                             |

Every `session` endpoint answers 404 for a job that isn't the caller's own. All `/api/v1/jobs*`, `/api/v1/reminders*` and `/api/v1/me` endpoints also accept the extension's `Authorization: Bearer` access token; a bearer request is authenticated by the token alone, never by cookies ([auth.md](../auth.md#extension-token-handoff)).

### Duplicate lookup

`GET /api/v1/jobs/lookup` answers `kind: 'url'` when a job with the same normalized URL is saved, else `kind: 'similar'` for a job at the same company (case, punctuation and suffixes like "Pvt Ltd" ignored) whose title shares at least 80% of its words, else `null`. The extension shows the first as "Already saved" and the second as a warning with "Save anyway".

### Moving a card

`POST /api/v1/jobs/:id/move` takes the target `stage` and `afterId`, the card it should follow in that column (`null` for the top). The server finds the neighbours, computes a fractional order key between them ([ADR 0008](../planning/decisions/0008-fractional-card-order.md)), applies the stage rules (`appliedAt`, `archivedAt`), records a `stage-changed` event when the stage changed, and returns the updated job. An `afterId` that is not in the target column is a 400.
