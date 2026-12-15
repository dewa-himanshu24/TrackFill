# Extension architecture

MV3 pieces, permissions, parsers, autofill and LinkedIn rules. The extension is `apps/extension` (WXT + React); parsers live in `packages/parsers`.

## Components

| Piece                                              | What it does                                                                                                                                                                                                                                                           |
| -------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Service worker (`entrypoints/background.ts`)       | Holds no state. Owns the tokens (refreshes happen only here), makes every API call for the in-page button, receives the connect code from the web app, flushes the offline queue every 5 minutes, and checks for fired reminders every 15 minutes and on browser start |
| Popup (`entrypoints/popup/`)                       | Consent, connect, then **reads the active tab when opened** (opening it is the click) and shows an editable form, the duplicate warning or the saved job                                                                                                               |
| Side panel (`entrypoints/sidepanel/`)              | The same screens, but reads only when "Read this page" is clicked, since it stays open across tabs                                                                                                                                                                     |
| Page reader (`entrypoints/extract.ts`)             | An unlisted script injected with `scripting.executeScript` into the tab being read. It runs `parseJobPage` in the page's isolated world and returns the result; it leaves nothing behind                                                                               |
| Autofill (`entrypoints/autofill.ts`)               | An unlisted script injected into every reachable frame on "Fill this form"; defines the filler in the isolated world, which the service worker then calls with the profile                                                                                             |
| Fill button (`entrypoints/fill-button.content.ts`) | Registered at runtime, only on sites the user turned it on for; Shadow DOM "Fill with TrackFill" button on pages with an application form                                                                                                                              |
| In-page button (`entrypoints/boards.content.ts`)   | Shadow DOM "Save to TrackFill" button on boards whose registry entry has `inPageUi: true`; reads the page only when clicked, then asks the service worker to save it                                                                                                   |
| Shared code (`lib/`, `components/`)                | Token manager, API client, offline queue, typed messages (`lib/protocol.ts`), React screens                                                                                                                                                                            |

Popup and side panel pages get API access through the service worker too (`access-token` message), so two refreshes of the same token never race; a reused refresh token would revoke the whole sign-in ([ADR 0011](../planning/decisions/0011-extension-token-handoff.md)).

Messages between pages, content scripts and the service worker are zod-validated on both sides (`requestSchema` and the reply schemas in `lib/protocol.ts`). The service worker ignores messages from any other extension, and accepts the external connect message only from the web origin.

## Permissions and why

| Permission                                   | Why                                                                                                                                                                                                                                                    |
| -------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `storage`                                    | Consent, tokens and the offline queue (`chrome.storage.local`); the service worker keeps nothing in memory                                                                                                                                             |
| `activeTab`                                  | Read the tab the user is on when they open the popup, without a host permission for every site (this is how LinkedIn and career pages are read)                                                                                                        |
| `scripting`                                  | Inject `extract.js` into that tab, once, on the user's click; inject `autofill.js` into its frames on "Fill this form"; register the Fill button for the sites the user picked                                                                         |
| `sidePanel`                                  | The side panel                                                                                                                                                                                                                                         |
| `alarms`                                     | Retry queued saves every 5 minutes; check for fired reminders every 15 minutes                                                                                                                                                                         |
| `notifications` (M4)                         | Show a fired reminder as a Chrome notification ([ADR 0019](../planning/decisions/0019-extension-reminder-notifications.md)). Only reminders the user set; clicking opens the job on the board. Nothing is read from pages                              |
| Host: the web origin                         | API calls (the API is same-origin with the web app, [ADR 0010](../planning/decisions/0010-same-site-api-and-sessions.md)); no CORS needed                                                                                                              |
| Host: Naukri, Instahyre, Wellfound, Cutshort | The in-page Save button. Generated from the site registry (`inPageUi: true`), so a site is added in one place. LinkedIn is not in the list                                                                                                             |
| Optional host: `https://*/*`, `http://*/*`   | Requested for one origin at a time, only on a click: "Allow on this site" in the side panel (activeTab doesn't cover a panel that stays open across tabs), "Allow on <host>" for a form embedded from another site, and "Show a Fill button on <host>" |
| `externally_connectable`: the web origin     | The Connect extension page hands over its one-time code                                                                                                                                                                                                |

Builds: `WXT_WEB_ORIGIN` sets the web origin at build time. The `key` in `wxt.config.ts` fixes the unpacked extension id to `DEV_EXTENSION_ID` so the web app can message it; store builds (`WXT_STORE_BUILD=true`) leave it out. `WXT_E2E_HOSTS` adds host permissions for the E2E pages server only.

## Site registry and parsers

`packages/parsers` ([ADR 0013](../planning/decisions/0013-parser-pipeline-and-site-registry.md)):

- `SITES` in `src/sites/index.ts` is the registry: id, domains, `inPageUi`, `isJobPage(url)`, `parse(document)`, `canonicalUrl`, `applyButtonSelector` and its fixtures. `findSite(url)` picks the entry; `hostPatterns` builds the manifest matches from it.
- `parseJobPage(document, { url, selection })` runs JSON-LD `JobPosting` → the site's parser → the generic fallback (Open Graph, `<h1>`, title, selected text) and merges field by field: the first stage that found a field wins. The result says which stages contributed and which fields are missing; title and company are required.
- Descriptions are plain text ([ADR 0012](../planning/decisions/0012-plain-text-job-descriptions.md)); HTML is turned into text in an inert document, never inserted.
- Each site parser is written against a saved page ([fixtures.md](../testing/fixtures.md)). Boards ship generated class names, so parsers match their stable part (`[class*="jd-header-title__"]`, helpers in `src/sites/dom.ts`) or, on LinkedIn and Cutshort where nothing is stable, read by structure from a link they can find (the company link, the job link). Placeholders such as "Not Disclosed" and "-" count as missing.
- On a page that lists several jobs (Cutshort's jobs list), the site parser returns the posting's own link, which becomes the saved URL so it matches the job page.
- `isJobPage` decides where the in-page button appears: Naukri `/job-listings-…`, Instahyre `/job-<id>-…`, Wellfound `/jobs/<id>…`, Cutshort `/job/…`. The popup and side panel read any page.

## Autofill

[ADR 0016](../planning/decisions/0016-autofill.md). Two halves:

- **Matcher** (`packages/parsers/src/autofill/`, pure): `describeControl` collects each control's texts (label: `for`, wrapping, or the one label in the control's row, as Zoho Recruit lays out; fieldset legend or radio group question, `aria-label`, placeholder, `name`/`id`, nearby text); `normalizeLabel` lowercases and drops noise words ("required", "please enter"…), splitting camelCase only in `name`/`id`. `matchControl` scores those texts against `SYNONYMS` for the profile's country (an `autocomplete` token scores 100; label 1×, placeholder 0.85×, attribute 0.8×, nearby text 0.65×) and keeps the best field at 60 or more; a tie, or a question about someone else ("referrer's email", "emergency contact", "country code"), is left alone. `planFill` turns a document into fill items (radios grouped by `name`), skipping hidden, disabled, read-only and already-answered controls, custom dropdown search boxes (`role="combobox"`, such as react-select) and the site's own search box; `fillValue` formats the answer for the question (CTC in lakhs unless the question asks for an amount: INR, ₹, "per annum" or "salary"; experience split into years and months when the form has a months box; notice in days or months, first/last name split, self-ID "decline" wording).
- **Filler** (`apps/extension/lib/autofill/`): `filler.ts` runs in the page's isolated world. It sets values through the prototype's `value` setter and fires `input` and `change`, picks options by wording or numeric range, clicks the matching radio, ticks a checkbox only for a yes, attaches the résumé with `DataTransfer`, and outlines each field it filled (`data-trackfill-filled`). It never clicks a button and never submits.

Flow: "Fill this form" (popup or side panel) → `fill-form` message → the service worker fetches the profile and résumé (`fill-tab.ts`), injects `autofill.js` into every frame it may reach and calls it with the data (`chrome-ports.ts`), then adds up the frames' reports: "Filled N of M fields". Frames on another origin it can't reach yet come back as `blocked`; the card offers "Allow on <host>" (one optional host permission, on that click) and fills again. LinkedIn pages and frames are refused in both the service worker and the injected script.

Per-site button: the "Show a Fill button on <host>" checkbox asks for that origin and adds it to the one runtime-registered content script, `fill-button.content.ts` (`registration: 'runtime'`, empty `matches`, so the manifest gains no host). On those pages it watches for 15 seconds for a form to render and shows the Shadow DOM button once there are three matching empty fields; its click sends `fill-form` for its own tab. The registered script is the only record of the sites; `permissions.onRemoved` drops a site whose permission the user removed.

Bundles (gzipped, `pnpm build`): `autofill.js` 32 KB, `content-scripts/fill-button.js` 36 KB, under the 100 KB budget.

## LinkedIn rules

- No content script, no host permission and no in-page UI on linkedin.com: its registry entry has `inPageUi: false`, so it is absent from the manifest matches.
- A LinkedIn job is saved only from the popup or side panel, through `activeTab`, reading the single posting on screen after the user's click. The saved URL is the canonical `/jobs/view/<id>/` (also from `currentJobId` on search pages), so the same posting is recognized as a duplicate.
- Profiles, search results and messages are never read.

## Offline queue

When a save can't reach the API (network error or 5xx), it goes into `local:queue` with a generated id that is also its `Idempotency-Key`, and the user sees "saved offline". The queue is flushed every 5 minutes by an alarm and on "Sync now" in the footer. A retried save never creates a second job; a save the API rejects (4xx) is dropped; other failures stay queued with an attempt count.

## Duplicates

Before saving, the extension calls `GET /api/v1/jobs/lookup`:

- Same normalized URL: shows the saved job and its status ("Already saved – Applied 3 days ago") instead of a form.
- Same company and a title at least 80% similar (word Jaccard): warns and offers **Save anyway**.

The API's own `url_hash` check still applies when saving.

## Consent

The first screen explains what is sent and when. Until the user clicks "I agree", nothing is sent: the token manager and the API client both check consent before every request, and the web app's connect attempt is refused with a message telling the user to accept first. The accepted version is stored (`CONSENT_VERSION`); raising it shows the screen again.

## Reminder notifications

The service worker asks `GET /api/v1/reminders/notifications` every 15 minutes (a `chrome.alarms` timer) and when the browser starts. Each reminder that fired in the last 7 days and was not shown yet appears as a notification whose id carries the reminder and job ids, so a click opens the job without stored state. After showing it, the worker calls `POST /api/v1/reminders/:id/notified`, so another browser doesn't show it again; if that call fails, the notification shows again at the next check. Nothing happens before the extension is connected and the data notice accepted ([ADR 0019](../planning/decisions/0019-extension-reminder-notifications.md)).
