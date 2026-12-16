# Webhooks

Payment events, signature checks and replay (ADR 0022). Code: `apps/api/src/routes/webhooks.ts`, `src/billing/razorpay-webhook.ts`, `src/services/billing-webhooks.ts`.

## Endpoint

`POST /api/v1/webhooks/razorpay`, outside session authentication: the signature is what authenticates it. The body is kept as raw bytes, because the signature covers exactly what Razorpay sent. Both billing drivers use this endpoint; the fake provider sends Razorpay-shaped events signed with its own test secret.

| Answer                     | When                                                                                                                                   |
| -------------------------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| 200 `{ "received": true }` | Applied, a duplicate, older than the last applied event, an unknown type, or for a subscription we never created (logged as a warning) |
| 400                        | Bad or missing signature, missing event id, or not a Razorpay event. Nothing is stored                                                 |
| 500                        | Anything else; the transaction rolls back and Razorpay retries                                                                         |

## Events handled

| Event                                              | Effect                                              |
| -------------------------------------------------- | --------------------------------------------------- |
| `subscription.authenticated`                       | Status only; grants nothing                         |
| `subscription.activated`, `subscription.charged`   | Pro until the subscription's `current_end`          |
| `subscription.pending`, `subscription.halted`      | Status only; Pro holds until the paid period ends   |
| `subscription.cancelled`, `subscription.completed` | Pro ends at `ended_at`                              |
| `payment_link.paid`                                | A three-month pass starts, or extends a running one |
| `payment.failed` and any other type                | Recorded, not applied                               |

## Signature verification

`X-Razorpay-Signature` must be the hex HMAC-SHA256 of the raw body with `RAZORPAY_WEBHOOK_SECRET`, compared in constant time. A rejected delivery is logged as `webhook_rejected` with the reason only, never the payload.

## Idempotency and ordering

In one transaction:

1. Insert into `webhook_events` (`provider`, `event_id` from `x-razorpay-event-id`, unique together). If it was already there, answer 200 and stop (`webhook_duplicate`).
2. Find the `subscriptions` row by the provider's id. Apply the event only if its `created_at` is not older than the row's `last_event_at`; otherwise it stays recorded and is ignored. At the same second, a pre-payment status (`created`, `authenticated`) never replaces a later one.
3. Set `processed_at` and commit (`webhook_received`).

A paid pass extends once: applying `payment_link.paid` to a row that already has a paid period changes nothing.

## Replaying a webhook

Every verified event is stored with its payload, so it can be applied again after a fix:

```bash
pnpm --filter @trackfill/api webhooks:replay <event-id>
```

It uses the configured `DATABASE_URL` and `BILLING_DRIVER`, and is safe to repeat because of the ordering rule above. Against any database except local Docker, run it only with approval (PROMPT.md §0.1). See also [ops/runbook.md](../ops/runbook.md).
