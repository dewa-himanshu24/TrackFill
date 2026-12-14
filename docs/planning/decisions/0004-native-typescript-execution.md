# 0004. Run TypeScript directly with Node; packages ship source

Status: Accepted · Date: 2026-12-14

## Context

The API and worker need to run TypeScript in development and production, and they import workspace packages. Node 26 strips TypeScript types natively.

## Decision

- `apps/api` and `apps/worker` run `node src/main.ts` directly, in development (`--watch`) and production. There is no build step and no `tsx`.
- Internal packages (`packages/*`) export their TypeScript source (`"exports": { ".": "./src/index.ts" }`). Node, Vite, WXT and Vitest all consume it directly.
- To make that work, every tsconfig sets `erasableSyntaxOnly` (no enums, namespaces or parameter properties), `verbatimModuleSyntax` and `allowImportingTsExtensions`, and imports use `.ts` extensions.
- `tsc --noEmit` is the type check everywhere.

## Alternatives

- Compile with `tsc` to `dist/`: workspace packages then need their own build and watch steps.
- Run with `tsx`: an extra runtime dependency doing what Node now does natively.
- Bundle the server with esbuild: worth revisiting only if cold-start time matters.

## Consequences

- Type errors never block startup; CI's typecheck is the gate.
- No source maps are needed for server stack traces, because the code that runs is the source with types removed.
- Code must avoid TypeScript-only runtime syntax (enums): use `as const` objects and unions instead, which also fits §5.0.
