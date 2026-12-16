# 0020. Plan state from subscription records; limits and downgrades

Status: Accepted · Date: 2026-12-16

## Context

PROMPT.md §3.9 defines Free and Pro, three ways to pay (monthly, a 3-month pass, yearly), and a downgrade rule: nothing is deleted, and jobs over the free limit become read-only until archived. Plan state may change only from verified webhooks. `users.plan` (`free` | `pro` | `pass`) has existed since M1 but nothing writes it. A pass expires on a date, with no webhook when it does.

Your choices (2026-12-16): yearly auto-renews like monthly; after a downgrade the 30 most recently updated active jobs stay editable; US users see the US price marked "coming soon".

## Decision

- **`packages/shared/src/plans.ts` is the single source of truth** for limits and prices:
  - Free: 30 active jobs, 5 AI drafts a month, 3 match scores a month.
  - Pro: unlimited jobs, 200 AI drafts a month (fair use), unlimited match scores, stats, saved answers.
  - India: ₹249 a month (subscription), ₹599 for a 3-month pass (one-time), ₹1,499 a year (subscription). US: $9 a month, a placeholder shown as "coming soon".
  - Money is integer minor units (paise, cents) with a currency code. AI and stats limits are defined here in M5 and enforced in M6 and M7.
- **Pro is derived, not stored.** A `subscriptions` table holds one row per subscription or pass: user, provider, provider id, kind (`subscription` | `pass`), interval (`month` | `year`, null for a pass), status, `current_period_end`, `cancel_at_period_end`, the time of the last event applied, and timestamps. A user is Pro when they have a subscription that is `active` (or `halted`, `pending` or `cancelled`) with `current_period_end` still ahead, or a pass whose `current_period_end` is ahead. One indexed query (`user_id, current_period_end`) answers it. A pass expires on its own, with no job to run.
- **`users.plan` stops being read.** `/me` reports `plan: 'free' | 'pro'` from the derived value. Dropping the column is a later, separate migration (migrations stay additive first).
- **Only webhooks write `subscriptions`**, except the `created` row the checkout endpoint writes before redirecting (it grants nothing). See ADRs 0021 and 0022.
- **Passes**: a pass can't be bought while a subscription is active. A pass bought while another pass is running starts when that one ends.
- **Active jobs** are jobs not in `archived`.
- **Limits** (enforced in API services, so the web app and the extension get the same answer):
  - Saving a new job, or moving an archived job back to an active stage, when a free user already has 30 active jobs answers 403 `plan-limit` (problem+json with the limit). The count runs inside the per-user advisory lock board writes already take.
  - **Read-only jobs**: for a free user, active jobs outside the 30 most recently updated (ties by id) are read-only. Editing, moving between active stages and setting a reminder answer 403 `job-read-only`. Archiving and deleting are always allowed; existing reminders still fire.
  - Because a read-only job can't be changed, it can't climb into the 30; at the moment Pro ends, the editable jobs are exactly the 30 most recently updated. Nothing is stored or run at downgrade.
  - Job responses carry `readOnly`, computed by the server.

## Alternatives

- **`users.plan` as the stored answer, with an expiry job**: cheaper reads, but two sources of truth and another scheduled job that must run for passes and lapsed subscriptions to end.
- **Snapshot the editable 30 when Pro ends**: needs an event at expiry (passes have none) and stored state; the ranking rule gives the same result without either.
- **Oldest 30, or everything read-only**: rejected by you in favour of the most recently updated.

## Consequences

- Every request that checks a limit runs one extra small query; jobs reads for free users rank active jobs (bounded by the user's job count).
- Older extension versions show their generic error for `plan-limit`; nothing breaks.
- Saved answers (M6) and stats (M7) read the same derived plan.

## Notes from building it (M5)

- `/me` reports `plan: 'free' | 'pro'`; the shared `PLANS` list still includes `pass` for the old column, which is no longer read.
