# Milestones

Purpose: task breakdown and status for each milestone in [PROMPT.md](../../PROMPT.md) §8.

Status legend: ✅ done · 🔄 in progress · ⏳ not started

## M0 – Foundation 🔄 (in review)

Branch: `m0-foundation`

### Plan

Decisions (each has an ADR in [decisions/](decisions/)):

- pnpm workspaces + Turborepo; Node 26 LTS pinned in `.nvmrc` and `engines`.
- TypeScript 6.0 (not 7.x): typescript-eslint, which the type-aware lint rules depend on, does not support 7.x yet.
- API and worker run TypeScript directly with Node's built-in type stripping (no build or `tsx` step). That means erasable syntax only and `.ts` import extensions.
- Internal packages ship TypeScript source (no build step); apps compile or strip them.
- Import boundaries with dependency-cruiser, unused code with knip, git hooks with lefthook (gitleaks + commitlint).
- License check through `pnpm licenses list`, with a strict allowlist for production dependencies.

Tasks:

- [x] Root tooling: workspace, Turborepo, Prettier, `.nvmrc`, `.gitignore`, `.editorconfig`
- [x] `packages/config`: shared tsconfig, ESLint flat config (strict-type-checked + rules from §5.0)
- [x] `packages/shared`: env parsing helper, `Result` type, log redaction list; tests
- [x] `packages/parsers`: text normalization helper; test
- [x] `apps/api`: Fastify app with env validation, pino logger with redaction, `/healthz`; tests
- [x] `apps/worker`: process with env validation, logger and graceful shutdown; test
- [x] `apps/web`: Vite + React + TanStack Router + Query + Tailwind shell; test
- [x] `apps/extension`: WXT + React popup shell; test
- [x] Docker Compose: Postgres, Redis, MinIO, Mailpit; `.env.example`
- [x] Checks: dependency-cruiser, knip, gitleaks hook, commitlint, license check, coverage thresholds
- [x] CI workflow, PR title check, Dependabot
- [x] `.claude/settings.json` guardrails; GitHub settings doc
- [x] Documentation skeleton (§7.7), root and per-app `CLAUDE.md`, README, CONTRIBUTING, CHANGELOG, ADRs

Risks:

- Docker isn't installed on the dev machine yet, so `docker compose` and Testcontainers can't be checked locally in M0.
- The branch isn't pushed (local only for now), so CI is checked by running the same commands locally, not on GitHub.

## M1 – Auth, data and tracker ⏳

## M2 – Extension: save jobs ⏳

Scope notes, settled from PROMPT.md on 2026-12-14:

- **"Mark as applied" is in M2.** It is part of §3.3 (Save a job), which M2 builds. A "Mark as applied" button in the popup and side panel works on every site, including LinkedIn (popup only). On boards whose registry entry allows in-page UI (Naukri, Instahyre, Wellfound, Cutshort), a one-click prompt appears after the user clicks that board's own apply button. The stage changes only when the user clicks the prompt, never automatically.
- **Indian ATS portals (Darwinbox, Keka, Zoho Recruit):** saving a job from them uses the generic paths (JSON-LD `JobPosting`, then the "Save this page" fallback). They get no site-specific parser in M2.

## M3 – Profile and autofill ⏳

Scope notes, settled from PROMPT.md on 2026-12-14:

- **Indian ATS portals are covered by the generic autofill in M3.** §1 names them as launch targets, and §3.3 says autofill matters most on company career pages and ATS forms. §3.5 describes one generic matcher (labels, attributes, per-country synonyms, all frames), and "Later" lists site-specific adapters only for US ATSs (Greenhouse, Lever, Workday). So M3 tests the generic matcher against Darwinbox, Keka and Zoho Recruit form fixtures and adds no portal-specific code. If a portal can't be filled generically, that becomes an open question for you, not a silent adapter.
- Fixtures needed from you for M3: one saved application form each from Darwinbox, Keka and Zoho Recruit (`fixtures/<portal>/form-basic.html`).

## M4 – Reminders and email ⏳

## M5 – Plans, billing and limits ⏳

## M6 – AI features ⏳

## M7 – Stats, polish and hardening ⏳

## M8 – Launch readiness ⏳

## Later

Ideas outside the current milestone go here, not into code.

- `packages/ui` (shared React components) is optional in the brief. It isn't created until the web app and extension actually share a component.
