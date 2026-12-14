# End-to-end tests

Playwright setup, test auth mode, traces, and (M2) loading the extension. The suite is the `@trackfill/e2e` workspace package in [`e2e/`](../../e2e/).

## Setup

```bash
pnpm test:e2e          # from the repo root; needs Docker
```

[`e2e/global-setup.ts`](../../e2e/global-setup.ts) starts its own stack, so it never touches your dev database or dev servers:

1. Postgres and Redis in Testcontainers, the same images as `compose.yaml`.
2. Migrations, through the same script as `pnpm db:migrate`.
3. The real API (`apps/api/src/main.ts`) on port 3101 with `NODE_ENV=test` and `TEST_AUTH=true`.
4. The Vite dev server for the web app on port 5180, proxying `/api` to that API.

It refuses to start if port 3101 or 5180 is already taken, so a leftover server can never answer for a fresh run, and it stops everything it started when the run ends. Set `E2E_VERBOSE=true` to see the API and Vite output.

Locally, tests run in the installed Google Chrome (`channel: 'chrome'`), so nothing is downloaded. CI installs Playwright's Chromium (`playwright install --with-deps chromium`) and runs the suite in its own job.

## What is covered (M1)

[`e2e/tests/tracker.spec.ts`](../../e2e/tests/tracker.spec.ts): demo sign-in; creating a job; moving it between columns **with the keyboard** and checking it stays there after a reload; saving the same posting twice (normalized URL) as a duplicate; editing details and notes; moving with the stage menu; deleting; list search and filters kept in the URL; signing out.

## Accessibility checks

`expectAccessible(page)` in [`e2e/tests/fixtures.ts`](../../e2e/tests/fixtures.ts) runs axe with the WCAG 2.0, 2.1 and 2.2 A/AA rule tags and fails on any violation, listing the rule and the elements. It runs on the sign-in page, the board (empty and with the add dialog and job drawer open) and the list view.

## Test auth mode

Tests sign in through `POST /api/v1/test/sign-in`, which exists only when the API runs with `NODE_ENV=test` and `TEST_AUTH=true` ([auth.md](../auth.md#test-sign-in)). The `signedIn` fixture signs in a fresh user with a unique fake email per test, so tests run in parallel without sharing a board. One test uses the sign-in page's "Sign in as the demo user" button instead, to cover the UI path.

## Traces on failure

Traces are kept for failing tests only (`trace: 'retain-on-failure'`) under `e2e/test-results/`. Open one with:

```bash
pnpm --filter @trackfill/e2e exec playwright show-trace e2e/test-results/<test>/trace.zip
```

Each failure also writes `error-context.md` with an accessibility snapshot of the page, which is usually enough to see what went wrong.

## Loading the extension

TODO (M2): written when the extension has a flow to test.
