# TrackFill

A job search companion for tech professionals: a Chrome extension that saves the job posting you're viewing into a tracker with one click and fills repetitive application fields when you click "Fill", plus a web app with a kanban tracker, reminders, stats and billing. India first, US ready.

Status: Milestone 0 (foundation). See [docs/product/roadmap.md](docs/product/roadmap.md).

## Quick start

Requirements: Node 26 (`nvm install` reads `.nvmrc`), pnpm 12, Docker, and `gitleaks` for the pre-commit hook.

```bash
pnpm install
cp .env.example .env
pnpm dev
```

- Web app: http://localhost:5173
- API: http://127.0.0.1:3000/healthz
- Extension: `pnpm --filter @trackfill/extension dev` opens a browser with it loaded, or `pnpm build` and load `apps/extension/.output/chrome-mv3` as an unpacked extension.

`pnpm check` runs everything CI runs.

## Repository

| Path               | What                                         |
| ------------------ | -------------------------------------------- |
| `apps/api`         | Fastify API                                  |
| `apps/worker`      | Background worker                            |
| `apps/web`         | React web app                                |
| `apps/extension`   | WXT Chrome extension                         |
| `packages/shared`  | zod contracts and constants                  |
| `packages/parsers` | Job-page parsers and autofill field matching |
| `packages/config`  | Shared tsconfig and ESLint                   |
| `docs/`            | Documentation                                |

See [CONTRIBUTING.md](CONTRIBUTING.md) for the workflow and [docs/](docs/) for architecture, decisions and operations.
