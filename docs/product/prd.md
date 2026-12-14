# Product requirements

Requirements, user stories and acceptance criteria. The source is [PROMPT.md](../../PROMPT.md) §1 and §3; if this file and PROMPT.md disagree, PROMPT.md wins and this file gets fixed.

## Product

TrackFill is an India-first, US-ready job search companion:

- a Chrome extension that saves the job posting you are viewing with one click, and fills repetitive application fields when you click "Fill";
- a web app with a kanban tracker, profile, reminders, stats and billing;
- a free plan and a Pro plan.

Target user: tech professionals with 1–8 years of experience applying to 20–100 jobs per search.
Launch market: India (LinkedIn jobs, Naukri, Instahyre, Wellfound, Cutshort, company career pages and Indian ATS portals). Second market: US (Greenhouse, Lever, then Workday).

## Hard product rules

- The extension reads only the page the user is viewing, and only when the user clicks. No crawling, auto-apply, auto-submit or automated messages.
- On linkedin.com nothing is injected into the page; saving happens from the popup or side panel and reads only the job posting on screen.
- Autofill never clicks Submit and highlights every field it filled.
- AI output is an editable draft labelled as AI-generated, inserted only on a click.
- User data is never sold, shared for ads, or exposed to recruiters. Saved jobs are private to the user who saved them.

## Features

Each feature lists the user story and the acceptance criteria (AC) that decide when it is done.

### Accounts (M1, M7)

As a job seeker, I sign in with Google, and I can export or delete all my data.
AC: a new user signs in and sees an empty tracker; export returns valid JSON with all their entities; after deletion no row with their `user_id` remains.

### Profile (M3)

As a job seeker, I keep one profile, with fields for my country, that autofill uses.
AC: switching country shows the right fields; CTC, salary and demographic answers are encrypted at rest and never appear in logs.

### Save a job (M2)

As a job seeker, I save the posting I'm reading in one click and see it on my board.
AC: parser tests pass for every fixture; saving from each supported site creates exactly one job; a duplicate save shows the existing job instead.

### Tracker (M1)

As a job seeker, I move applications across stages on a board or find them in a list.
AC: moving a card persists after reload; every stage change writes a `job_events` row; the board stays responsive with 500 jobs.

### Autofill (M3)

As a job seeker, I click "Fill" on an application form and review what was filled before submitting myself.
AC: autofill fills the expected fields on form fixtures with the expected values; unknown fields stay untouched; Submit is never clicked.

### Reminders (M4)

As a job seeker, I set a follow-up date and get an email (and a Chrome notification) at 9:00 my time.
AC: an integration test proves a reminder fires once, at the right time, and not after cancellation.

### AI features (M6)

As a Pro user, I get a cover-letter draft, answers to custom questions, and a résumé match score.
AC: quota enforcement is tested at the limit; the LLM client is mocked in tests; a fake provider exists for local development.

### Stats (M7)

As a Pro user, I see applications per week, response rate by source, median time per stage and my funnel.
AC: numbers are computed in SQL and covered by tests with seeded data.

### Plans and billing (M5)

As a user, I upgrade to Pro, see my plan and renewal date, and cancel.
AC: webhook tests cover success, failure, duplicate delivery, bad signature and out-of-order events.

## Out of scope

Auto-apply, bulk apply, scraping search results, LinkedIn page injection, Gmail inbox reading, recruiter-facing features, ads.
