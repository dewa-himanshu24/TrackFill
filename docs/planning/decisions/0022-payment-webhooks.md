# 0022. Payment webhooks: verified, recorded once, applied in order

Status: Accepted · Date: 2026-12-16

## Context

PROMPT.md §3.9: plan state changes only from verified webhooks (signature check, idempotency key stored, replay-safe); tests cover success, failure, duplicate delivery, bad signature and out-of-order events. Razorpay signs the raw body with HMAC-SHA256 (`X-Razorpay-Signature`), sends an event id (`x-razorpay-event-id`), retries non-2xx answers, and doesn't guarantee order.

## Decision

- **Endpoint** `POST /api/v1/webhooks/razorpay` (and `/fake` for the fake provider), outside session auth, reading the raw body.
- **Order of work**, in one transaction:
  1. Verify the signature with the webhook secret, compared in constant time. Bad or missing: 400, nothing stored, logged without the payload.
  2. Insert into `webhook_events` (`provider`, `event_id` unique, `type`, `payload` jsonb, `received_at`, `processed_at`). A duplicate: 200, nothing applied.
  3. Apply the event to its `subscriptions` row, found by provider id. The row takes the state the event carries (status, `current_period_end`, `cancel_at_period_end`) only if the event is newer than `last_event_at`; an older event is recorded and ignored.
  4. Set `processed_at`, commit, answer 200.
     Any error rolls back and answers 500, so Razorpay retries (safe because of step 2).
- **Events**: `subscription.authenticated`, `.activated`, `.charged` (start or renew; `authenticated` alone, before a first charge, grants nothing), `.pending`, `.halted` (payment trouble: Pro holds until the paid period ends), `.cancelled`, `.completed` (ends at period end), `payment_link.paid` (a pass starts, or extends a running pass); `payment.failed` is logged only. Unknown types are recorded and ignored. An event for an id we never created is recorded and logged as a warning.
- **Replay**: a runbook command re-applies a stored event by id; applying is idempotent by the ordering rule.
- **Metrics and logs**: `webhook_received`, `webhook_rejected`, `webhook_duplicate`, `webhook_failed`, with provider, type and event id; never payment details or the payload.

## Alternatives

- **Queue the event and apply it in the worker**: faster 200s, but more moving parts; applying is one short transaction.
- **Apply events in arrival order**: wrong when Razorpay delivers out of order.

## Consequences

- `webhook_events` keeps payloads (no card data; Razorpay sends none) for replay; retention is set in M7 (`docs/db/data-retention.md`).

## Notes from building it (M5)

- One endpoint, `/api/v1/webhooks/razorpay`, serves both drivers: the fake provider signs Razorpay-shaped events with its own secret, so there is no separate `/fake` endpoint.
- At the same timestamp, a pre-payment status (`created`, `authenticated`) does not overwrite a later one (Razorpay sends several events in the same second).
