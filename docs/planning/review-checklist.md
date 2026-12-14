# Review checklist

Go through this before finishing each milestone and each PR (PROMPT.md §5.0). In the milestone summary, list every item you knowingly broke and why.

## Design

- [ ] Routes only parse input and shape output; business rules are in services; database access is in repositories.
- [ ] Parsers are pure functions; UI components render and data fetching lives in hooks.
- [ ] Dependency direction holds: apps import packages, never the reverse; `packages/shared` imports nothing internal; extension and API share only `packages/shared`. (`pnpm check:boundaries`)
- [ ] Anything external (billing, email, AI, storage, clock) is behind an interface with a real and a fake implementation.
- [ ] Simplest thing that meets the acceptance criteria; no speculative abstractions or config.
- [ ] One source of truth for each rule (plan limits, zod schemas, field synonyms).
- [ ] Composition over inheritance; no class hierarchies except typed errors.

## Correctness and safety

- [ ] Invalid states are unrepresentable (discriminated unions, branded ids and money).
- [ ] Every boundary validates with zod: API input, webhooks, extension messages, env vars, remote config.
- [ ] Misconfiguration fails fast at startup; runtime failures show a clear error state.
- [ ] Anything retryable is idempotent (webhooks, reminders, job saves, payments).
- [ ] Least privilege: extension permissions, database user, tokens, bucket, CI secrets.
- [ ] Authorization denies by default; every query is scoped by `user_id` in the repository layer.
- [ ] No mutation of arguments, no shared mutable module state.
- [ ] No side effects at import time; named constants instead of magic strings.

## Operability

- [ ] Config only from env; processes stateless; logs to stdout.
- [ ] A failure can be diagnosed from logs alone (request id, context), with no PII in logs.
- [ ] Migrations are additive first; API changes don't break the current and previous extension version.

## Code style

- [ ] Clear names; comments explain why.
- [ ] Small functions and focused files; size-limit warnings justified with a comment.
- [ ] No dead code, unused exports or commented-out code. (`pnpm check:unused`)
- [ ] No swallowed errors; every `catch` handles or rethrows.

## Guardrails (PROMPT.md §0.1)

- [ ] No `.only` / `.skip`, no lowered thresholds, no loosened lint or TypeScript settings.
- [ ] Each `eslint-disable` / `@ts-expect-error` has a reason and is listed in the summary.
- [ ] Tests run offline; no real job sites, payment, email or AI calls.
- [ ] No secrets or personal data in code, fixtures, logs or tests. (`pnpm check:secrets`, fixture privacy test)
- [ ] Every `TODO` carries a reason.
- [ ] Paid API calls have a per-user quota and a kill switch.
