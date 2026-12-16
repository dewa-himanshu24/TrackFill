# Architecture decision records

One file per decision: `NNNN-short-title.md` with Context, Decision, Alternatives and Consequences.
A decision is changed by adding a new ADR that supersedes the old one, not by editing history.

| ADR                                               | Title                                                                         | Status                 |
| ------------------------------------------------- | ----------------------------------------------------------------------------- | ---------------------- |
| [0001](0001-monorepo-pnpm-turbo.md)               | Monorepo with pnpm workspaces and Turborepo on Node 26                        | Accepted               |
| [0002](0002-auth-provider.md)                     | Better Auth for Google sign-in                                                | Accepted (built in M1) |
| [0003](0003-typescript-6.md)                      | Stay on TypeScript 6.0 until typescript-eslint supports 7                     | Accepted               |
| [0004](0004-native-typescript-execution.md)       | Run TypeScript directly with Node; packages ship source                       | Accepted               |
| [0005](0005-quality-gates.md)                     | Tools for the automated quality gates                                         | Accepted               |
| [0006](0006-rustfs-local-object-storage.md)       | RustFS instead of MinIO for local object storage                              | Accepted               |
| [0007](0007-users-table-is-auth-user.md)          | One `users` table shared with Better Auth                                     | Accepted               |
| [0008](0008-fractional-card-order.md)             | Fractional string keys for card order                                         | Accepted               |
| [0009](0009-repository-scoping-without-rls.md)    | User scoping in the repository layer, without RLS                             | Accepted               |
| [0010](0010-same-site-api-and-sessions.md)        | Same-site API with cookie sessions in Postgres                                | Accepted               |
| [0011](0011-extension-token-handoff.md)           | Extension token handoff with opaque, rotating tokens                          | Accepted               |
| [0012](0012-plain-text-job-descriptions.md)       | Job descriptions are stored as plain text                                     | Accepted               |
| [0013](0013-parser-pipeline-and-site-registry.md) | Parser pipeline and site registry                                             | Accepted               |
| [0014](0014-profile-field-encryption.md)          | Profile field encryption with AES-256-GCM and versioned keys                  | Accepted               |
| [0015](0015-resume-storage.md)                    | Résumé storage: private bucket, uploads through the API                       | Accepted               |
| [0016](0016-autofill.md)                          | Autofill: scored field matching, fill on click, per-site button               | Accepted               |
| [0017](0017-reminder-scheduling.md)               | Reminders: database row as truth, BullMQ delayed jobs wake the worker         | Accepted               |
| [0018](0018-email-delivery.md)                    | Email: one sender interface, Resend in production, Mailpit locally            | Accepted               |
| [0019](0019-extension-reminder-notifications.md)  | Chrome reminder notifications: the extension checks every 15 minutes          | Accepted               |
| [0020](0020-plan-state-and-limits.md)             | Plan state from subscription records; limits and downgrades                   | Accepted               |
| [0021](0021-billing-provider-and-checkout.md)     | Billing: provider interface, Razorpay hosted checkout, a fake for development | Accepted               |
| [0022](0022-payment-webhooks.md)                  | Payment webhooks: verified, recorded once, applied in order                   | Accepted               |
