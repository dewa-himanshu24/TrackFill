# Plans and pricing

Free vs Pro limits and prices per country. The source of truth is `packages/shared/src/plans.ts`; the API enforces it and the web app displays it, so neither hard-codes a number (ADR 0020).

## Plans and limits

|                            | Free | Pro       |
| -------------------------- | ---- | --------- |
| Active jobs (not archived) | 30   | Unlimited |
| AI drafts a month (M6)     | 5    | 200       |
| Match scores a month (M6)  | 3    | Unlimited |
| Stats (M7)                 | No   | Yes       |
| Saved answers (M6)         | No   | Yes       |

Archived jobs never count. In M5 only the active-job limit is enforced; the AI and stats limits arrive with those features.

## Prices (India)

| Option       | Price  | Billing                            |
| ------------ | ------ | ---------------------------------- |
| Monthly      | ₹249   | Renews every month until cancelled |
| 3-month pass | ₹599   | Paid once; no renewal              |
| Yearly       | ₹1,499 | Renews every year until cancelled  |

Paid through Razorpay's hosted pages (cards, UPI, UPI Autopay for renewals). A pass can't be bought during a renewing subscription, and a subscription can't be bought while already Pro. Buying another pass during a pass adds three months after the current one ends.

## Prices (US)

$9 a month is shown with "Coming soon"; checkout isn't offered until a merchant of record is chosen (PROMPT.md §8, "Later"). The API refuses US checkouts.

## Downgrade behaviour

When the paid period ends (cancelled, a renewal that never succeeds, or a pass that runs out), the user is on Free again. Nothing is deleted:

- The 30 most recently updated active jobs stay editable.
- Other active jobs become read-only: they can be viewed, archived or deleted, but not edited, moved between active stages or given a reminder. A lock shows on the card and the drawer explains why.
- Archiving a job frees a place; once the user has 30 or fewer active jobs, every job is editable again.
- Saving a new job (web or extension), or moving one out of the archive, is refused at 30 active jobs with a message linking to Billing.
