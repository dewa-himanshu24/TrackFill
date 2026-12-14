import {
  type BrowserContext,
  chromium,
  type Page,
  test as base,
  type Worker,
} from '@playwright/test';

import { EXTENSION_DIR, PAGES_URL, WEB_URL } from '../stack.ts';
import { expect } from './fixtures.ts';

/**
 * The extension in Playwright's own Chromium (branded Chrome ignores --load-extension). Each test
 * gets a fresh profile, so consent, tokens and the offline queue start empty.
 */
const test = base.extend<{ context: BrowserContext; worker: Worker; extensionId: string }>({
  // eslint-disable-next-line no-empty-pattern -- Playwright requires a destructured first argument.
  context: async ({}, use) => {
    const context = await chromium.launchPersistentContext('', {
      channel: 'chromium',
      baseURL: WEB_URL,
      args: [`--disable-extensions-except=${EXTENSION_DIR}`, `--load-extension=${EXTENSION_DIR}`],
    });
    await use(context);
    await context.close();
  },
  worker: async ({ context }, use) => {
    await use(context.serviceWorkers()[0] ?? (await context.waitForEvent('serviceworker')));
  },
  extensionId: async ({ worker }, use) => {
    await use(new URL(worker.url()).host);
  },
});

interface TabsApi {
  query(filter: { url: string }): Promise<{ id?: number }[]>;
  update(tabId: number, change: { active: boolean }): Promise<unknown>;
}

/** Brings a tab to the front, as the user switching to it would. */
async function focusTab(worker: Worker, url: string): Promise<void> {
  await worker.evaluate(async (target) => {
    // The service worker's own `chrome` global; this package has no extension typings.
    const { tabs } = (globalThis as unknown as { chrome: { tabs: TabsApi } }).chrome;
    const [tab] = await tabs.query({ url: target });
    if (tab?.id === undefined) throw new Error(`No tab for ${target}`);
    await tabs.update(tab.id, { active: true });
  }, url);
}

/** Signs in a fresh user in the browser, so the web app's session cookie is set. */
async function signIn(context: BrowserContext, title: string): Promise<void> {
  const email = `e2e-ext-${title.replaceAll(/\W/gu, '')}-${String(Date.now())}@example.com`;
  const response = await context.request.post('/api/v1/test/sign-in', {
    data: { email, name: 'E2E User' },
  });
  expect(response.ok()).toBe(true);
}

/** Opens the side panel page in its own tab (the toolbar panel itself can't be driven). */
async function openPanel(context: BrowserContext, extensionId: string): Promise<Page> {
  const panel = await context.newPage();
  await panel.goto(`chrome-extension://${extensionId}/sidepanel.html`);
  return panel;
}

test('connects through the web app, saves a job from a page, and spots the duplicate', async ({
  context,
  worker,
  extensionId,
}, testInfo) => {
  await signIn(context, testInfo.title);
  const panel = await openPanel(context, extensionId);

  // Nothing can be sent before consent; connecting before it is refused.
  await expect(panel.getByRole('heading', { name: 'Before you start' })).toBeVisible();
  const web = await context.newPage();
  await web.goto('/connect-extension');
  await web.getByRole('button', { name: 'Connect extension' }).click();
  await expect(web.getByRole('alert')).toContainText('accept the data notice first');

  await panel.getByRole('button', { name: 'I agree' }).click();
  await expect(panel.getByRole('heading', { name: 'Connect your account' })).toBeVisible();
  await web.getByRole('button', { name: 'Connect extension' }).click();
  await expect(web.getByRole('status')).toContainText('Connected');
  await expect(panel.getByRole('heading', { name: 'Save this job' })).toBeVisible();

  // The panel reads the tab the user is on, only when they click.
  const posting = await context.newPage();
  const postingUrl = `${PAGES_URL}/job-posting.html`;
  await posting.goto(postingUrl);
  await focusTab(worker, postingUrl);
  await panel.getByRole('button', { name: 'Read this page' }).click();
  await expect(panel.getByLabel(/Job title/u)).toHaveValue('Site Reliability Engineer');
  await expect(panel.getByLabel(/Company/u)).toHaveValue('Example Robotics');
  await expect(panel.getByLabel('Salary')).toHaveValue('INR 25,00,000–35,00,000 a year');
  await panel.getByRole('button', { name: 'Save job' }).click();
  await expect(panel.getByText('Saved to your board.')).toBeVisible();

  // Reading the same posting again shows the saved job instead of a second save.
  await panel.reload();
  await focusTab(worker, postingUrl);
  await panel.getByRole('button', { name: 'Read this page' }).click();
  await expect(panel.getByText('Already saved – Saved today')).toBeVisible();
  await expect(panel.getByRole('button', { name: 'Save job' })).toHaveCount(0);

  await web.goto('/board');
  const saved = web.getByRole('region', { name: /^Saved/u });
  await expect(saved.getByRole('link', { name: 'Site Reliability Engineer' })).toHaveCount(1);
});

test('signing out on the web disconnects the extension', async ({
  context,
  worker,
  extensionId,
}, testInfo) => {
  await signIn(context, testInfo.title);
  const panel = await openPanel(context, extensionId);
  await panel.getByRole('button', { name: 'I agree' }).click();
  const web = await context.newPage();
  await web.goto('/connect-extension');
  await web.getByRole('button', { name: 'Connect extension' }).click();
  await expect(panel.getByRole('heading', { name: 'Save this job' })).toBeVisible();

  const response = await context.request.post('/api/auth/sign-out', {
    headers: { origin: WEB_URL },
  });
  expect(response.ok()).toBe(true);
  // The next request with the revoked token fails, and the panel asks to connect again.
  const postingUrl = `${PAGES_URL}/job-posting.html`;
  await (await context.newPage()).goto(postingUrl);
  await focusTab(worker, postingUrl);
  await panel.getByRole('button', { name: 'Read this page' }).click();
  await expect(panel.getByRole('heading', { name: 'Connect your account' })).toBeVisible();
});
