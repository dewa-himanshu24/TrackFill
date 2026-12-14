# Fixtures

Saved HTML pages for parser and autofill tests. See [docs/testing/fixtures.md](../docs/testing/fixtures.md).

- Layout: `fixtures/<site>/<case>.html` plus `fixtures/<site>/<case>.expected.json`.
- Pages are saved by hand ("Save page as → HTML only"); scripts never fetch them.
- Before committing, replace every piece of personal data (your name, email, phone, photo) with obvious fakes.
  `packages/parsers/src/fixtures-privacy.test.ts` fails if a fixture contains an email address or an Indian phone number.
