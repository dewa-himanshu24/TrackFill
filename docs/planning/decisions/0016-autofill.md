# 0016. Autofill: scored field matching, fill on click, per-site button

Status: Accepted · Date: 2026-12-14

## Context

PROMPT.md §3.5 and §7.4: a "Fill" button fills application forms from the profile, matching fields by label, `name`, `id`, `placeholder`, `autocomplete`, `aria-label` and nearby text through per-country synonyms; it must work with framework-controlled inputs, selects, radios, checkboxes, dates and file inputs, run in all frames, highlight what it filled, report a count, and never submit. You chose (2026-12-14) to fill on click from the popup or side panel on any page, with a floating button only on sites you turn on.

## Decision

- **Matcher** (`packages/parsers/src/autofill/`): pure functions. Each form control's descriptors (label text, `autocomplete`, `name`, `id`, `placeholder`, `aria-label`, nearby text) are normalized and scored against a synonyms dictionary per profile field and country; `autocomplete` tokens score highest. The best field above a threshold wins; ties and anything below the threshold stay unfilled. The dictionary is data (`synonyms.ts`), with a test for every synonym.
- **Filler** (`apps/extension/lib/autofill/`): sets values through the native setter and dispatches `input` and `change` (so React and Angular see them); chooses select options and radios by matching option text; checks checkboxes only for yes/no profile answers; formats dates; attaches the résumé with `DataTransfer`. It **skips fields that already have a value**, never clicks buttons and never submits. Filled fields get an outline and a `data-trackfill-filled` attribute; the result is "Filled N of M fields", where M counts the visible fillable controls.
- **Running it**:
  - **On click**: "Fill this form" in the popup or side panel injects the filler into every frame of the active tab (`scripting.executeScript` with `allFrames`), using `activeTab`. Cross-origin frames (Greenhouse or Lever embedded in a career page) need their host's permission; the side panel asks for it once, per host, on a click.
  - **Per site**: "Always show Fill on this site" requests that origin (optional host permission) and registers a content script for it with `scripting.registerContentScripts` (`allFrames: true`). It shows a Shadow DOM "Fill" button when the page has a form with at least three fillable fields.
- **Profile data in the extension**: fetched from `GET /api/v1/profile` when filling, kept only in `chrome.storage.session` (memory, cleared when the browser closes), and passed to the filler in the extension's isolated world, never to page scripts.

## Alternatives

- **Floating button on every site**: needs access to all sites at install; rejected by you.
- **Site-specific adapters for Greenhouse and Lever**: listed under "Later" in PROMPT.md §8. The generic matcher is tested against their forms first; an adapter is added only if a form can't be filled generically.
- **Overwriting fields that have a value**: would destroy what the user typed or what the site pre-filled.
