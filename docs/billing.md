# Billing

Payment flow, plan state, downgrades and refunds. Decisions: ADR 0020 (plan state and limits), ADR 0021 (provider and checkout), ADR 0022 (webhooks). Limits and prices: [product/plans-pricing.md](product/plans-pricing.md).

## Payment flow

1. On `/billing` the user picks an option. The web app calls `POST /api/v1/billing/checkout` with an `Idempotency-Key`.
2. The API checks the rules (country, no pass over a subscription, no second subscription while Pro), asks the provider for a hosted page, and stores a `subscriptions` row with status `created` and the provider's id. That row grants nothing; it maps later webhooks to the user.
3. The browser goes to the provider's hosted page: a Razorpay subscription's `short_url`, or a Payment Link for the pass. No payment script runs on our pages and card details never reach us.
4. Razorpay sends signed webhooks; the API verifies and applies them ([api/webhooks.md](api/webhooks.md)). Only this step grants or ends Pro.
5. The user comes back to `/billing?checkout=done`, which says "Activating Pro…" and polls `GET /api/v1/billing` every 2 seconds until the plan is Pro, then refreshes jobs (read-only flags change). A declined payment returns to `?checkout=failed`.

The pass's Payment Link returns to `/billing?checkout=done` by itself. Razorpay's hosted subscription page has no return URL; the user comes back from its success screen or the app's own tab.

### Drivers

`BILLING_DRIVER` picks the provider (`src/billing/`):

- `fake` (default, refused in production): checkout opens a page on our own API (`/api/v1/test/billing/checkout/:ref`, proxied by the web app) with Pay and Decline buttons. They produce Razorpay-shaped events signed with a fixed test secret and run them through the same webhook code. `POST /api/v1/test/billing/subscriptions/:ref/end` ends a subscription for downgrade tests. Used for local development, unit, integration and E2E tests.
- `razorpay`: the REST API over `fetch`, with test keys outside production (`rzp_live_` is refused). Needs `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET` and the plan ids `RAZORPAY_PLAN_MONTHLY`, `RAZORPAY_PLAN_YEARLY` ([ops/environments.md](ops/environments.md)).

### Trying Razorpay test mode

1. In Razorpay's dashboard (test mode), create two plans: ₹249 monthly and ₹1,499 yearly. Copy their ids.
2. Create test API keys, and a webhook pointing at `https://<tunnel>/api/v1/webhooks/razorpay` with a secret, for the events `subscription.*`, `payment_link.paid` and `payment.failed`. Webhooks need a public URL, so run a tunnel to the API port.
3. Put the keys, secret and plan ids in `.env` with `BILLING_DRIVER=razorpay`, restart the API, and buy with Razorpay's test card or test UPI id.

## Plan state

There is no stored plan. A user is Pro while any `subscriptions` row has `current_period_end` in the future (ADR 0020); `users.plan` is no longer read. `current_period_end` is set only once money was taken.

| Event                                                           | Status                    | Paid period                                                 |
| --------------------------------------------------------------- | ------------------------- | ----------------------------------------------------------- |
| Checkout                                                        | `created`                 | none                                                        |
| `subscription.authenticated` (mandate set up)                   | `authenticated`           | unchanged (none)                                            |
| `subscription.activated`, `subscription.charged`                | `active`                  | until the event's `current_end`                             |
| `subscription.pending`, `subscription.halted` (renewal trouble) | `pending` / `halted`      | unchanged: Pro holds until it ends                          |
| `subscription.cancelled`, `subscription.completed`              | `cancelled` / `completed` | ends at the event's `ended_at` (or the paid end, if sooner) |
| `payment_link.paid` (pass)                                      | `paid`                    | three months from now, or from the end of a running pass    |

Cancelling from the Billing page asks Razorpay to cancel at the end of the cycle and stores `cancel_at_period_end` from Razorpay's answer, so the page can show "Renewal cancelled, Pro until …" straight away. Razorpay sends `subscription.cancelled` when the cycle ends.

## Downgrades

When the paid period ends, nothing changes in the database: the next request simply finds no running period. The free limit then applies as described in [product/plans-pricing.md](product/plans-pricing.md#downgrade-behaviour): the 30 most recently updated active jobs stay editable and the rest are read-only until the user archives jobs or upgrades. Every job response carries `readOnly`, so the board, list, drawer and extension all agree.

## Refunds

Refunds are issued by hand from Razorpay's dashboard; the app has no refund button and ignores refund events (they are recorded, not applied). To take Pro away after refunding a subscription, cancel the subscription immediately in the dashboard: Razorpay sends `subscription.cancelled` and Pro ends. A refunded pass keeps Pro until its end date; ending one early needs a database change, which against production needs approval.
