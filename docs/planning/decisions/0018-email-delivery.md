# 0018. Email: one sender interface, Resend in production, Mailpit locally

Status: Accepted · Date: 2026-12-15

## Context

PROMPT.md §2 picks Resend, behind an interface so SES can replace it. §0.1 forbids live email keys without approval and requires a per-user quota and a global kill switch on any paid API. §0.1 also requires tests to run offline. Mailpit already runs in `compose.yaml`.

## Decision

- **`EmailSender` interface** in the worker: `send({ to, subject, text, html }, idempotencyKey)`. Implementations:
  - **Resend** (production): HTTP `POST /emails` with `fetch`, the idempotency key in Resend's `Idempotency-Key` header. No SDK.
  - **Mailpit** (local development): its HTTP send API on port 8025, so every email can be read at `http://localhost:8025`.
  - **Fake** (tests): records messages.
  - Chosen by `EMAIL_DRIVER` (`resend` | `mailpit`) in `src/env.ts`; `RESEND_API_KEY` is required only for `resend`. No Resend account or key is created in M4.
- **Templates** are plain typed functions returning `{ subject, text, html }`, with every value HTML-escaped. A reminder email holds the job title and company, the note, a link to the job in the web app, and how to turn reminder emails off. Nothing from the profile.
- **Kill switch and quota**:
  - `EMAIL_ENABLED=false` stops all sending.
  - At most 20 reminder emails per user per day (counted from `reminders.email_sent_at`).
  - A user setting, "Email me reminders" (`users.reminder_emails`, on by default), on the Profile page.
  - When any of these blocks an email, the reminder still fires and the Chrome notification still shows; the skip is logged with its reason and counted.
- **Retries**: up to 6 attempts with exponential backoff and 20 % jitter (30 seconds, then 1, 2, 4 and 8 minutes). A rejected message (4xx other than 429) is not retried.
- **An undeliverable email never stops the reminder**: when the provider rejects the message, or is still failing on the last attempt, the reminder is marked `sent` with no `email_sent_at`, logged with its id (never the address) as `reminder_email_failed`, and the Chrome notification still shows. `failed` is kept for errors outside email (the database unreachable on the last attempt). Changed while building (2026-12-15): the first draft marked these reminders `failed`, which would also have hidden the Chrome notification.
- **Privacy**: email addresses are never logged; `REDACTED_LOG_PATHS` gains the message fields. Resend is added to the subprocessor list in `docs/privacy.md`.

## Alternatives

- **Resend SDK**: one more dependency for a single HTTP call.
- **SMTP with Nodemailer for local mail**: Mailpit's HTTP API needs no dependency.
- **React Email templates**: a template library and build step for one short email; revisit if emails multiply.
