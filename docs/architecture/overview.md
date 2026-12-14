# Architecture overview

System components and how data flows between them. Details for each part live in the linked docs as they are built.

```mermaid
flowchart LR
  subgraph Browser
    EXT[Chrome extension<br/>WXT, React, MV3]
    WEB[Web app<br/>React, Vite, TanStack]
  end
  subgraph Backend
    API[API<br/>Fastify, zod]
    WORKER[Worker<br/>BullMQ]
  end
  PG[(Postgres)]
  REDIS[(Redis)]
  S3[(Object storage<br/>R2 / RustFS locally)]
  EMAIL[Email<br/>Resend]
  PAY[Payments<br/>Razorpay]
  LLM[LLM provider]

  EXT -- "save job, tokens" --> API
  WEB -- "cookie session" --> API
  WEB -. "one-time code" .-> EXT
  API --> PG
  API --> REDIS
  API --> S3
  API -- "enqueue" --> REDIS
  REDIS -- "jobs" --> WORKER
  WORKER --> PG
  WORKER --> EMAIL
  PAY -- "webhooks" --> API
  API --> LLM
```

## Components

| Component | Code               | Role                                                                                   |
| --------- | ------------------ | -------------------------------------------------------------------------------------- |
| Extension | `apps/extension`   | Saves the job on screen, fills forms on click. Talks only to the API.                  |
| Web app   | `apps/web`         | Tracker, profile, reminders, stats, billing.                                           |
| API       | `apps/api`         | The only service with database access from requests. Routes → services → repositories. |
| Worker    | `apps/worker`      | Slow or scheduled work (reminders, emails), off the request path.                      |
| Shared    | `packages/shared`  | zod contracts, constants, plan limits. Imports nothing internal.                       |
| Parsers   | `packages/parsers` | Pure job-page parsers and autofill field matching (DOM in, data out).                  |
| Config    | `packages/config`  | Shared tsconfig and ESLint setup.                                                      |

Import rules between these are enforced by `pnpm check:boundaries` (see [ADR 0005](../planning/decisions/0005-quality-gates.md)).

## Data flow

TODO (M1, M2): request flow for saving a job and moving a card, once those exist.
