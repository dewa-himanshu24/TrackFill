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

Pages saved while signed in carry your own details, mostly in inline scripts: LinkedIn puts your name, profile URL and member id in its data; Wellfound and Instahyre include your email; Cutshort puts your name in tracking URLs. They also name other people (recruiters, hiring teams). Run the scrubber on every new page:

```bash
pnpm --filter @trackfill/parsers fixtures:scrub ../../fixtures/<site>/<case>.html \
  --replace "Your Name=Test User" --replace "you@gmail.com=test.user@example.com" \
  --replace "your-handle=test-user" --replace "Recruiter Name=Test Recruiter"
```

It rewrites the file in place (paths are relative to `packages/parsers`):

- Removes every `<script>` except `application/ld+json`, plus `<noscript>`, `<style>`, `<iframe>`, `<template>`, comments, `<link>` other than canonical, SVG drawings, image sources and hidden-input values. Parsers read the rendered markup and JSON-LD, so nothing they need goes.
- Replaces each `--replace "real=fake"` string, in any case and in URL-encoded form. Give it every spelling: full name, first and last name, handles, emails, member ids.

Then check by eye: search the file for your name, email, phone and handles, and read the page text for other people's names. `packages/parsers/src/fixtures-privacy.test.ts` fails if any fixture contains an email address (other than `example.com/.org/.net`) or an Indian mobile number, but it can't spot names. Keep the unscrubbed original outside the repository and delete it when the parser is done.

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
- `result` is exactly what `parseJobPage` must return. Write the short fields (title, company, location, salary, experience, URL), `missing` and `stages` by hand from what the page shows, so the snapshot checks the parser rather than repeating it. Descriptions are too long to type: take the parser's output, then read it against the page (start, end, bullets, no button text such as "Show more").
- `packages/parsers/src/fixtures.test.ts` runs every job page (`.html` not starting with `form-`) under `fixtures/` and compares.

## Application forms

Autofill is tested against forms saved the same way, as `fixtures/<site>/form-<case>.html` (`<site>` is the ATS or company: `greenhouse`, `lever`, `darwinbox`, `acme-careers`). Save the form **empty** if you can. If you saved it filled in, or signed in (Greenhouse then fills your name and locks your email), add `--clear-form` to the scrub: it empties every answer, including the chosen option of react-select dropdowns, which shows only as page text.

```bash
pnpm --filter @trackfill/parsers fixtures:scrub ../../fixtures/greenhouse/form-basic.html --clear-form \
  --replace "Your Name=Test User" --replace "you@gmail.com=test.user@example.com" ...
```

Next to it, `form-<case>.expected.json` says which profile field each control gets, keyed by the control's `id` (or `name`), and how many controls count as fillable:

```json
{
  "url": "https://job-boards.greenhouse.io/<board>/jobs/<id>",
  "country": "IN",
  "fillable": 11,
  "fields": { "first_name": "firstName", "phone": "phone" }
}
```

`packages/parsers/src/autofill/fixtures.test.ts` plans the fill with a complete made-up profile for that country and compares. Write `fields` from the form, not from the output: every question the profile can answer, and nothing else. Custom dropdowns (`role="combobox"`) and the site's search box are not counted.

## What is saved

| Fixture                 | Page                                                                                 | Notes                                                                                                                                                                                                                                                                |
| ----------------------- | ------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `naukri/job-basic`      | `/job-listings-…`, salary "Not Disclosed"                                            | JSON-LD gives most fields (with `"-"` placeholders); the header gives the rest                                                                                                                                                                                       |
| `instahyre/job-basic`   | `/job-<id>-…/`, a closed job                                                         | No apply button on a closed job, so none is watched for "Mark as applied"                                                                                                                                                                                            |
| `wellfound/job-basic`   | `/jobs/<id>-…`                                                                       | Sidebar `<dt>`/`<dd>` for location and experience                                                                                                                                                                                                                    |
| `linkedin/job-basic`    | `/jobs/view/<id>/`                                                                   | Generated class names: read by structure (company link, next paragraphs, "About the job")                                                                                                                                                                            |
| `cutshort/job-basic`    | The jobs list with one job expanded                                                  | The job's own `/job/…` link becomes the saved URL                                                                                                                                                                                                                    |
| `greenhouse/form-basic` | Greenhouse application form, saved signed in to MyGreenhouse and filled in (cleared) | Email locked when signed in; 11 react-select dropdowns (location, eligibility, sponsorship…) are left for the user. The page's state attribute (`data-page`) is removed by the scrubber; job id replaced with `1000000001`                                           |
| `keka/form-basic`       | Keka careers application form (Pramana), saved empty                                 | Experience split into a years box and a months select (0–11): 4.5 years fills 4 and 6. Salaries sit beside currency boxes, so they get full rupees; "Middle Name" and the currency boxes are left alone. The page has no job URL in it, so `url` is the careers site |
| `lever/form-basic`      | Lever apply page (`/apply`), saved empty                                             | Plain labelled inputs; "Current company" isn't in the profile. Location is a typeahead: the city is typed, not chosen                                                                                                                                                |
| `zoho/form-basic`       | Zoho Recruit career site application, saved signed out                               | Labels sit beside the input's wrapper, not linked to it (read by the row-label rule); "CTC \| Current" with a "₹" beside the box gets rupees; ids are empty, so `fields` is keyed by `name`. Mobile has its own +91 code picker                                      |

Wanted next for autofill (M3): a company's own career-page form (not hosted by an ATS). Wanted for parsers: a Naukri page with a salary, an open Instahyre job (for its apply button), and a Cutshort `/job/…` page (the in-page button appears only there, and its layout may differ from the list).
