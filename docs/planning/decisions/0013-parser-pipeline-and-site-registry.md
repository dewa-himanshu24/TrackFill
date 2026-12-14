# 0013. Parser pipeline and site registry

Status: Accepted · Date: 2026-12-14

## Context

PROMPT.md §3.3 and §7.3: sites are added through a registry, each entry declaring its domains, whether in-page UI is allowed, its parser and its fixtures. Parsers run JSON-LD `JobPosting` → site-specific → generic fallback and return a parsed job or a failure with missing fields.

## Decision

- Parsers are pure functions over a `Document` and the page URL, in `packages/parsers`. They run in the extension, in the page the user is viewing and only after a click; the API never fetches or parses pages.
- `parseJobPage(document, { url, selection })` runs the three stages and merges them field by field: the first stage that finds a field wins. The result says which source it is (registry id, `career-page` for JSON-LD on an unknown site, or `other`) and lists required fields that are still missing (`title`, `company`). A job with missing required fields is a `ParseFailure` that still carries the fields found, so the popup can pre-fill "Save this page".
- Each site lives in `packages/parsers/src/sites/<id>.ts` and exports a `SiteEntry`: `id`, `domains`, `inPageUi`, `isJobPage(url)`, `parse(document, url)` and `fixtures`. `sites/index.ts` lists them.
- The extension generates its host permissions and in-page content-script matches from the registry, so a new site touches only its entry, its fixtures and the registry list.
- A fixture harness parses every `fixtures/<site>/<case>.html` with jsdom and compares it to `<case>.expected.json`. A test fails if a registry entry names a fixture that doesn't exist.
- LinkedIn's entry has `inPageUi: false`. The extension has no content script and no host permission for linkedin.com: the popup or side panel reads the page once on click through `activeTab`.

## Alternatives

- **Server-side parsing**: needs the page HTML to be sent to the server and makes the server a page fetcher; rejected by the "only the page the user is viewing" rule.
- **Picking one parser's whole result**: loses fields that only another parser found.

## Consequences

- `JOB_SOURCES` in `packages/shared` and its database check constraint still list the site ids, so a new site also needs a one-line migration. This is a known exception to "nothing outside the registry entry".
