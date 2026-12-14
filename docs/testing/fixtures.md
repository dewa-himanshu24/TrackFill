# Fixtures

How to save pages, name them, and write expected.json. Fixtures are the only source the site parsers in `packages/parsers` are written against; scripts and tests never fetch job sites.

## Saving a page

1. Open the job posting in Chrome, signed in or not, as you normally would.
2. Wait for it to finish loading (boards like Naukri and Wellfound render with JavaScript).
3. Save it with DevTools so you get the rendered page rather than the original HTML: Elements panel → right-click `<html>` → **Copy → Copy outerHTML**, then paste into `fixtures/<site>/<case>.html`. "Save page as → Webpage, HTML only" also works for server-rendered pages.
4. Note the address bar URL; it goes in `expected.json`.
5. Scrub it (below) before it goes anywhere near a commit.

## Naming

- `fixtures/<site>/<case>.html`, where `<site>` is the registry id (`linkedin`, `naukri`, `instahyre`, `wellfound`, `cutshort`).
- `<case>` says what is special about the page: `job-basic`, `job-no-salary`, `job-remote`, `job-expired`.
- Add the case name to the site's `fixtures` list in `packages/parsers/src/sites/<site>.ts`. A test fails if a listed fixture or its `expected.json` is missing.

## Scrubbing personal data

Pages saved while signed in show your own details (LinkedIn and Naukri put your name and photo in the header). Before committing, replace every one with an obvious fake:

- Names → `Test User`; emails → `test.user@example.com`; phone numbers → remove them or use `+91 00000 00000`.
- Profile photos and avatars → remove the `src` (or point it at nothing); delete inline base64 images.
- Remove tracking ids, CSRF tokens and anything else in `<script>` that identifies you; keep `application/ld+json` blocks, which the parser reads.

`packages/parsers/src/fixtures-privacy.test.ts` fails if any fixture contains an email address (other than `example.com/.org/.net`) or an Indian mobile number. It can't spot names or photos, so check those by eye.

## expected.json

Next to each page, `<case>.expected.json`:

```json
{
  "url": "https://www.naukri.com/job-listings-...",
  "result": {
    "ok": true,
    "source": "naukri",
    "fields": { "title": "...", "company": "...", "url": "..." },
    "missing": [],
    "stages": ["json-ld", "site"]
  }
}
```

- `url` is the address the page was saved from; the test passes it to `parseJobPage`.
- `result` is exactly what `parseJobPage` must return. Write it by hand from what the page shows (not by pasting the parser's output), so the snapshot checks the parser rather than repeating it.
- `packages/parsers/src/fixtures.test.ts` runs every `.html` under `fixtures/` and compares.

## Missing fixtures (M2)

None are saved yet. The site parsers for Naukri, Instahyre, Wellfound and Cutshort are stubs until `fixtures/<site>/job-basic.html` exists for each (plus `fixtures/naukri/job-no-salary.html` and `fixtures/linkedin/job-basic.html`). Until then those sites rely on JSON-LD and the generic fallback.
