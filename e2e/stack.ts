/** Ports for the end-to-end stack; chosen to avoid the dev servers (3000, 5173). */
export const API_PORT = 3101;
export const WEB_PORT = 5180;
export const WEB_URL = `http://localhost:${String(WEB_PORT)}`;
/** Serves `e2e/pages/` as stand-in job postings; the E2E extension build may read it. */
export const PAGES_PORT = 5181;
export const PAGES_URL = `http://localhost:${String(PAGES_PORT)}`;
/** The extension built by global-setup.ts for the E2E tests (WXT's E2E output folder). */
export const EXTENSION_DIR = new URL('../apps/extension/.output/e2e/chrome-mv3', import.meta.url)
  .pathname;
