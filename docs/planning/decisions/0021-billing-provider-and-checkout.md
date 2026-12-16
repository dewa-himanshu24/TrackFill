# 0021. Billing: a provider interface, Razorpay hosted checkout, a fake for development

Status: Accepted · Date: 2026-12-16

## Context

PROMPT.md §2 and §3.9: Razorpay (India: UPI Autopay and cards) behind a `BillingProvider` interface so a merchant of record can be added for the US later; hosted checkout; a subscription for monthly, a one-time order for the pass. §0.1: Razorpay stays in test mode; no accounts or keys are created without approval; tests run offline. You have no Razorpay account yet (2026-12-16).

## Decision

- **`BillingProvider` interface** (API, `src/billing/`): `createSubscription(user, interval)`, `createPassPayment(user)`, `cancelSubscription(ref)` (at the end of the cycle), `listInvoices(user)`, and `parseWebhook(rawBody, headers)`, which verifies and returns normalized events. A second provider adds an implementation; nothing else changes.
- **Hosted pages, by redirect**: a subscription is created through Razorpay's Subscriptions API and the browser goes to its hosted `short_url` (covers UPI Autopay mandates); the pass is a Razorpay Payment Link (hosted). No Razorpay script runs on our pages, so the Content-Security-Policy is unchanged and card data never touches us.
- **Checkout endpoint** `POST /api/v1/billing/checkout` `{ option: 'monthly' | 'yearly' | 'pass' }` with an `Idempotency-Key`: refuses US users and passes during an active subscription; writes a `subscriptions` row (`created`, the provider id) so webhooks map to a user by that id, never by payload notes alone; returns the hosted URL. The return page only shows "Payment received, activating…" and polls `/me`; it never grants Pro.
- **Billing page** `/billing`: plan, renewal or end date, cancel (shown as "cancelling at <date>" once the webhook confirms), invoices fetched live from the provider, nothing stored; plans and prices for free users; US users see the price and "coming soon".
- **Drivers**: `BILLING_DRIVER=fake | razorpay` in `src/env.ts`. `razorpay` needs `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET`, `RAZORPAY_PLAN_MONTHLY`, `RAZORPAY_PLAN_YEARLY`; `rzp_live_` keys are refused outside production. The Razorpay adapter uses `fetch` (no SDK) and is unit-tested against recorded request and response shapes.
- **Fake provider** (local development, E2E, the default): its "hosted page" is a test-only API page that, on a click, sends a correctly signed webhook to our own endpoint, so the whole flow runs offline.

## Alternatives

- **Razorpay Checkout pop-up (`checkout.js`)**: smoother, but third-party script on our pages and a looser CSP.
- **The Razorpay Node SDK**: a dependency for a handful of HTTP calls.
- **Orders API for the pass**: needs the pop-up; Payment Links give a hosted page.

## Consequences

- A real test-mode click-through waits for your test keys and a tunnel for webhooks to reach your machine; until then the fake provider covers development and tests.
- Razorpay plan ids are created in Razorpay's dashboard (yours to do) and passed in as settings.

## Notes from building it (M5)

- The cancel flag (`cancel_at_period_end`) is stored from Razorpay's answer to the cancel call, so the page shows "Renewal cancelled" at once instead of waiting for a webhook.
- Razorpay's hosted subscription page has no return URL; the pass's Payment Link does. The return page polls `GET /api/v1/billing` rather than `/me`.
- The fake provider's rows are stored with provider `fake`, so test data can never be mistaken for Razorpay's.
- The fake page sets `Referrer-Policy: same-origin` so its form posts carry an `Origin` the CSRF check accepts.
