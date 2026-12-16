import type { Page } from '@playwright/test';

import { expect, expectAccessible, test } from './fixtures.ts';

/** Buys monthly Pro through the API and the fake provider, as a click on Pay would. */
async function buyPro(page: Page): Promise<string> {
  const started = await page.request.post('/api/v1/billing/checkout', {
    data: { option: 'monthly' },
  });
  expect(started.status()).toBe(201);
  const { url } = (await started.json()) as { url: string };
  const path = new URL(url).pathname;
  const paid = await page.request.post(`${path}/pay`, { maxRedirects: 0 });
  expect(paid.status()).toBe(303);
  return path.split('/').at(-1) ?? '';
}

async function saveJobs(page: Page, count: number) {
  for (let index = 0; index < count; index += 1) {
    const response = await page.request.post('/api/v1/jobs', {
      data: { title: `Role ${String(index).padStart(2, '0')}`, company: 'Acme' },
    });
    expect(response.status()).toBe(201);
  }
}

test('upgrades to Pro through checkout and the payment webhook', async ({ signedIn: page }) => {
  await page.goto('/billing');
  await expect(page.getByRole('heading', { name: 'Current plan: Free' })).toBeVisible();
  await expect(page.getByText('0 of 30 active jobs')).toBeVisible();
  await expectAccessible(page);

  await page.getByRole('button', { name: 'Choose Monthly' }).click();
  await expect(page.getByRole('heading', { name: 'Fake checkout' })).toBeVisible();
  await page.getByRole('button', { name: 'Pay', exact: true }).click();

  await expect(page).toHaveURL(/\/billing\?checkout=done$/u);
  await expect(page.getByText('Pro is active. Thank you!')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Current plan: Pro' })).toBeVisible();
  await expect(page.getByText(/^Renews on/u)).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Invoices' })).toBeVisible();
  await expectAccessible(page);

  await page.getByRole('button', { name: 'Cancel renewal' }).click();
  await page
    .getByRole('alertdialog', { name: 'Cancel renewal' })
    .getByRole('button', { name: 'Cancel renewal' })
    .click();
  await expect(page.getByText(/^Renewal cancelled\. Pro until/u)).toBeVisible();
});

test('keeps the 30 most recent jobs editable after Pro ends', async ({ signedIn: page }) => {
  const ref = await buyPro(page);
  await saveJobs(page, 31);
  const ended = await page.request.post(`/api/v1/test/billing/subscriptions/${ref}/end`);
  expect(ended.status()).toBe(204);

  await page.goto('/board');
  await expect(
    page.getByText('1 job is read-only on the free plan.', { exact: false }),
  ).toBeVisible();
  const saved = page.getByRole('region', { name: /^Saved/u });
  // The first job saved is the least recently updated, so it is the read-only one.
  await expect(saved.getByRole('button', { name: 'Move Role 00' })).toHaveCount(0);
  await expect(saved.getByRole('button', { name: 'Move Role 01' })).toBeVisible();
  await expectAccessible(page);

  await saved.getByRole('link', { name: 'Role 00' }).click();
  const drawer = page.getByRole('dialog', { name: 'Role 00' });
  await expect(drawer.getByText(/Read-only on the free plan/u)).toBeVisible();
  await expect(drawer.getByLabel('Job title')).toBeDisabled();
  // Locked fields must look locked, not just refuse input.
  await expect(drawer.getByLabel('Job title')).toHaveCSS('cursor', 'not-allowed');
  await expectAccessible(page);
  await drawer.getByLabel('Stage').selectOption('archived');
  await drawer.getByRole('button', { name: 'Close' }).click();

  await expect(page.getByText(/the free plan's limit/u)).toBeVisible();
  await page.getByRole('button', { name: 'Add job' }).first().click();
  const dialog = page.getByRole('dialog', { name: 'Add a job' });
  await dialog.getByLabel('Job title').fill('One more');
  await dialog.getByLabel('Company').fill('Acme');
  await dialog.getByRole('button', { name: 'Add job' }).click();
  await expect(dialog.getByText(/keeps up to 30 active jobs/u)).toBeVisible();
});
