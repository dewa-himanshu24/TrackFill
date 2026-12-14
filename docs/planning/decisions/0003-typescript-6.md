# 0003. Stay on TypeScript 6.0 until typescript-eslint supports 7

Status: Accepted · Date: 2026-12-14

## Context

PROMPT.md asks for the latest stable libraries, and TypeScript 7.0 (the native compiler) is the latest release. PROMPT.md §5.0 also requires type-aware ESLint rules (`no-floating-promises`, `switch-exhaustiveness-check` and more). typescript-eslint 8.75, the latest, declares `typescript >=4.8.4 <6.1.0` as its peer range.

## Decision

Pin `typescript` to `~6.0.3` in every package. Dependabot ignores TypeScript major updates until this ADR is superseded.

## Alternatives

- TypeScript 7 for type-checking plus 6 for linting: two compilers whose results can disagree.
- Drop type-aware lint rules: breaks a requirement in §5.0.

## Consequences

- Slower type-checking than TypeScript 7 would give.
- Revisit when typescript-eslint supports 7.x; the upgrade should be a version bump plus fixes.
