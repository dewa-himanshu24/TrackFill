# API endpoints

Short endpoint index. The full reference, with every schema, is the generated OpenAPI spec: run the API and open http://127.0.0.1:3000/docs (served outside production only). Conventions are in [conventions.md](conventions.md).

## Endpoint index

| Method | Path                      | Auth    | Purpose                                                                                     |
| ------ | ------------------------- | ------- | ------------------------------------------------------------------------------------------- |
| GET    | `/healthz`                | none    | Liveness: the process is up                                                                 |
| GET    | `/readyz`                 | none    | Readiness: Postgres and Redis answer within 2 s; 503 names what failed                      |
| GET    | `/api/v1/auth/providers`  | none    | Which sign-in methods are on: `{ google, testSignIn }`                                      |
| *      | `/api/auth/*`             | varies  | Better Auth: Google sign-in and callback, sign-out, session ([auth.md](../auth.md))         |
| POST   | `/api/v1/test/sign-in`    | none    | Test sign-in; exists only with `NODE_ENV=test` and `TEST_AUTH=true`                         |
| GET    | `/api/v1/me`              | session | The signed-in user: name, email, country, timezone, plan                                    |
| GET    | `/api/v1/jobs`            | session | List jobs: filters `stage`, `source`, `q`, `createdFrom`, `createdTo`; `sort`; cursor pages |
| POST   | `/api/v1/jobs`            | session | Save a job; 201 created, or 200 with `duplicate: true` for a posting already saved          |
| GET    | `/api/v1/jobs/:id`        | session | One job                                                                                     |
| PATCH  | `/api/v1/jobs/:id`        | session | Edit details or notes (not the stage)                                                       |
| POST   | `/api/v1/jobs/:id/move`   | session | Change stage and/or order: `{ stage, afterId }`; the server computes the order key          |
| DELETE | `/api/v1/jobs/:id`        | session | Delete the job and its timeline; 204                                                        |
| GET    | `/api/v1/jobs/:id/events` | session | The job's timeline, newest first                                                            |

Every `session` endpoint answers 404 for a job that isn't the caller's own.

### Moving a card

`POST /api/v1/jobs/:id/move` takes the target `stage` and `afterId`, the card it should follow in that column (`null` for the top). The server finds the neighbours, computes a fractional order key between them ([ADR 0008](../planning/decisions/0008-fractional-card-order.md)), applies the stage rules (`appliedAt`, `archivedAt`), records a `stage-changed` event when the stage changed, and returns the updated job. An `afterId` that is not in the target column is a 400.
