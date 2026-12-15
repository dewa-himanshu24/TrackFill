# 0019. Chrome reminder notifications: the extension checks every 15 minutes

Status: Accepted · Date: 2026-12-15

## Context

PROMPT.md §3.6 asks for a Chrome notification when a reminder is due, if the extension is installed; §5.4 allows the `notifications` and `alarms` permissions and requires a stateless service worker. The server cannot reach the extension without a push service. You chose (2026-12-15) to have the extension check rather than push through Firebase.

## Decision

- The extension gains the `notifications` permission.
- A `chrome.alarms` alarm every 15 minutes, plus a check on `runtime.onStartup`, calls `GET /api/v1/reminders/notifications`: reminders that fired in the last 7 days and have no `notified_at`.
- Each is shown with `chrome.notifications.create`, using the reminder id as the notification id, so showing one twice replaces it. Then `POST /api/v1/reminders/:id/notified`.
- Clicking a notification opens the job in the web app.
- It runs only while the extension is signed in; nothing is stored beyond the existing token.

## Alternatives

- **Push via Firebase Cloud Messaging**: instant, but needs a Firebase project and keys, and more to test.
- **Notifications from the web app (Web Push)**: only works with a service worker and permission in the web app, not the extension the brief names.

## Notes from building it

- The notification id is `reminder:<reminder id>:<job id>`, so a click opens the job without stored state (the service worker stays stateless).
