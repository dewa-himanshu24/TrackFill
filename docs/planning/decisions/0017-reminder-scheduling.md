# 0017. Reminders: the database row is the truth, BullMQ delayed jobs wake the worker

Status: Accepted · Date: 2026-12-15

## Context

PROMPT.md §3.6: set a follow-up date on a job and get an email (and a Chrome notification if the extension is installed) on that date at 9:00 in the user's time zone. Reminders are BullMQ delayed jobs, idempotent (never sent twice), and cancelled when the job is deleted or the date changes. Acceptance: an integration test proves a reminder fires once, at the right time, and not after cancellation.

Until now every account has been stored with `timezone = 'Asia/Kolkata'` and nothing could change it.

You chose (2026-12-15):

- one pending reminder per job, a date plus an optional note;
- the time zone detected from the browser and editable on the Profile page.

## Decision

- **`reminders` table** (PROMPT.md §4, extended):
  - `id`, `job_id`, `user_id`, `due_date` (the local date chosen), `time_zone`, `due_at` (UTC), `note` (at most 200 characters), `status`, `sent_at`, `email_sent_at`, `notified_at`, `queue_job_id`, `created_at`, `updated_at`.
  - A partial unique index allows one `pending` reminder per job. Deleting a job deletes its reminders (foreign key cascade).
- **9:00 local** is computed with the built-in `Temporal` API (Node 26): `PlainDate.toZonedDateTime({ timeZone, plainTime: '09:00' })`. Daylight-saving changes are handled by the zone rules.
- **Status is a state machine**: `pending → sending → sent | failed`, `pending → cancelled`, and `sending → pending` (recovered by the sweep). Other transitions are rejected.
- **The row decides; the delayed job only wakes the worker.**
  - The API saves the row, then queues a delayed job whose id is the reminder id plus its `due_at`. A new date gives a new job id, so an old job can never fire the new reminder.
  - Changing the date or cancelling updates the row first, then removes the old delayed job. If the removal fails, the stale job finds nothing to do.
  - The worker claims a reminder with one conditional update: `status = 'sending'` where it is still `pending` and `due_at` matches. Only one claim can win, however many workers or retries run.
  - After sending it marks the row `sent` and writes a `job_events` row (`reminder.sent`) for the job's timeline.
- **Sweep**: a repeatable job every 5 minutes queues any `pending` reminder that is overdue and has no job (covers a lost Redis, or a crash between saving the row and queuing), and returns rows stuck in `sending` for more than 15 minutes to `pending`.
- **Time zone**:
  - After sign-in, the web app saves the browser's zone (`Intl.DateTimeFormat().resolvedOptions().timeZone`) once, if the user has never set one (`users.timezone_set_at` is null).
  - The Profile page shows the zone with a picker. Changing it moves pending reminders to 9:00 in the new zone.
  - The API validates zones against `Intl.supportedValuesOf('timeZone')`.
- **Boundaries**: the API queues through a `ReminderScheduler` interface (BullMQ and fake implementations); services never import BullMQ. Queue and job names are constants in `packages/shared`.
- **API**: `PUT` and `DELETE /api/v1/jobs/:id/reminder`; job responses include the reminder; `GET /api/v1/reminders/notifications` and `POST /api/v1/reminders/:id/notified` for the extension (ADR 0019).

## Alternatives

- **Delayed jobs only, no row check**: matches the brief's wording, but a lost Redis or a failed removal means a missed or wrong reminder with nothing to catch it.
- **Poll the database every minute, no delayed jobs**: robust, but PROMPT.md names BullMQ delayed jobs.
- **Several reminders per job, each with a time**: beyond the brief's 9:00 rule; rejected by you.
- **A date library (Luxon, date-fns-tz)**: not needed now that `Temporal` ships with Node.

## Notes from building it

- The Drizzle schema and client moved from `apps/api` to `packages/db`, so the worker uses the same tables without importing the API (apps never import apps). Migrations stay in `apps/api/drizzle`.
- BullMQ job ids can't contain `:`, so they are `<id>-<due time in ms>`.
