# Architecture decision records

One file per decision: `NNNN-short-title.md` with Context, Decision, Alternatives and Consequences.
A decision is changed by adding a new ADR that supersedes the old one, not by editing history.

| ADR                                         | Title                                                     | Status                   |
| ------------------------------------------- | --------------------------------------------------------- | ------------------------ |
| [0001](0001-monorepo-pnpm-turbo.md)         | Monorepo with pnpm workspaces and Turborepo on Node 26    | Accepted                 |
| [0002](0002-auth-provider.md)               | Better Auth for Google sign-in                            | Accepted (built in M1)   |
| [0003](0003-typescript-6.md)                | Stay on TypeScript 6.0 until typescript-eslint supports 7 | Accepted                 |
| [0004](0004-native-typescript-execution.md) | Run TypeScript directly with Node; packages ship source   | Accepted                 |
| [0005](0005-quality-gates.md)               | Tools for the automated quality gates                     | Accepted                 |
| [0006](0006-rustfs-local-object-storage.md) | RustFS instead of MinIO for local object storage          | Proposed (needs your OK) |
