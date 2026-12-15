# apps/extension

WXT + React Manifest V3 extension. Entry points live in `entrypoints/`.

## Hard rules

- **Never inject anything into linkedin.com.** LinkedIn saves happen from the popup or side panel only, reading the single job posting on screen. Never read profiles, search results or messages.
- Read only the page the user is viewing, and only after a click. No crawling, auto-apply, auto-submit or automated messages.
- Autofill never clicks Submit; every filled field is highlighted.
- No remotely hosted code. Remote selector config is data only, validated with zod.
- Least privilege: permissions are added only when a milestone needs them, with a justification in `docs/architecture/extension.md`. Current permissions (M4): `storage`, `activeTab`, `scripting`, `sidePanel`, `alarms`, `notifications` (reminders, ADR 0019); hosts: the web origin and the `inPageUi` boards from the registry; optional hosts requested per site on a click (reading from the side panel, embedded forms, the per-site Fill button). The Fill button's content script is registered at runtime with empty `matches`; never give it manifest matches.
- The service worker is stateless; state goes in `chrome.storage`.
- Consent screen before any data is sent to the server.
- In-page UI uses Shadow DOM (`createShadowRootUi`).
- Content script budget: under 100 KB gzipped per site.

## Parsers and fixtures

Parsers live in `packages/parsers`, never here. They are written only against HTML fixtures saved by hand into `fixtures/<site>/` and scrubbed of personal data. If a fixture is missing, stop and ask for it.

## Builds

`pnpm build` (Chrome), `pnpm build:firefox`, `pnpm build:edge`; all must keep compiling.
