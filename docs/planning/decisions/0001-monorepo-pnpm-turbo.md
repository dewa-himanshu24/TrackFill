# 0001. Monorepo with pnpm workspaces and Turborepo on Node 26

Status: Accepted · Date: 2026-12-14

## Context

TrackFill has four apps (extension, web, API, worker) that share zod contracts, parsers and tooling config. PROMPT.md §2 names pnpm workspaces and Turborepo, and "Node.js LTS".

## Decision

- One repository with pnpm workspaces (`apps/*`, `packages/*`) and Turborepo for task orchestration and caching.
- Node 26 (the current LTS line, "Lithium"), pinned in `.nvmrc` and `engines`.
- pnpm 12, pinned in `packageManager`. Its defaults are kept: dependency install scripts are blocked unless listed under `allowBuilds` in `pnpm-workspace.yaml`, and freshly published versions are held back for a short period. Because of that hold, a few packages are one patch behind the newest release (see `docs/architecture/tech-stack.md`).
- Extra permissions requested by packages ("skills" from TanStack Router) are denied.

## Alternatives

- npm or Yarn workspaces: weaker strictness than pnpm's isolated `node_modules` and no build-script allowlist by default.
- Nx: more powerful but heavier than this project needs.
- Node 24 (maintenance LTS): older; no reason to start a new product on it.

## Consequences

- Every package declares its own dependencies; phantom dependencies fail fast.
- New dependencies that need install scripts must be added to `allowBuilds` deliberately.
