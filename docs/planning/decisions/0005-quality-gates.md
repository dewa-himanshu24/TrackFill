# 0005. Tools for the automated quality gates

Status: Accepted · Date: 2026-12-14

## Context

PROMPT.md §0.1 and §5.0 require automated checks: import boundaries, unused code, secret scanning, Conventional Commits, a license policy and coverage thresholds.

## Decision

| Need                                | Tool                                                  | Where it runs                        |
| ----------------------------------- | ----------------------------------------------------- | ------------------------------------ |
| Import boundaries, no cycles        | dependency-cruiser (`.dependency-cruiser.cjs`)        | `pnpm check:boundaries`, CI          |
| Unused files, exports, dependencies | knip (`knip.json`)                                    | `pnpm check:unused`, CI              |
| Secrets                             | gitleaks                                              | lefthook pre-commit, CI              |
| Commit messages                     | commitlint (Conventional Commits)                     | lefthook commit-msg; PR titles in CI |
| Git hooks                           | lefthook (`lefthook.yml`)                             | installed by `pnpm install`          |
| Licenses                            | `scripts/check-licenses.ts` over `pnpm licenses list` | `pnpm check:licenses`, CI            |
| Vulnerabilities                     | `pnpm audit --audit-level high`, Dependabot           | CI, weekly                           |
| Coverage                            | Vitest v8 coverage thresholds per package             | `pnpm test:coverage`, CI             |

ESLint warnings: everything is an error except the `complexity` (10) and `max-lines-per-function` (60) size limits. Those stay warnings that CI reports but does not fail on, which resolves the conflict between §5.0 ("warnings that CI reports") and §5.1 ("zero warnings").

The license policy allows MIT, Apache-2.0, BSD-2/3-Clause, ISC, 0BSD, BlueOak-1.0.0, CC0-1.0 and Unlicense everywhere. Three more licenses are allowed for development tools only, because they never reach shipped code: MPL-2.0 (lightningcss, the CSS compiler Tailwind uses at build time), Python-2.0 (argparse, inside lint tooling) and CC-BY-4.0 (caniuse-lite browser data).

## Alternatives

- eslint-plugin-boundaries: also works, but dependency-cruiser checks cycles and cross-package rules in one place.
- husky + lint-staged: needs more packages for the same result; lefthook is one binary.
- license-checker: unmaintained forks, and it reads pnpm's layout poorly.

## Consequences

- Contributors need `gitleaks` installed locally (`brew install gitleaks`) or the pre-commit hook fails.
- The dev-only license exceptions were approved on 2026-12-14. Any new exception needs the same approval and an entry here.
