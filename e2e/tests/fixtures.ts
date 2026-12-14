import AxeBuilder from '@axe-core/playwright';
import { expect, type Page, test as base } from '@playwright/test';

/** WCAG 2.2 AA, the target in PROMPT.md §5.7. */
const WCAG_TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];

export async function expectAccessible(page: Page): Promise<void> {
  const results = await new AxeBuilder({ page }).withTags(WCAG_TAGS).analyze();
  const summary = results.violations.map((violation) => ({
    rule: violation.id,
    impact: violation.impact,
    targets: violation.nodes.map((node) => node.target.join(' ')),
  }));
  expect(summary).toEqual([]);
}

/** A page signed in as a fresh user (unique fake email), so tests never share a board. */
export const test = base.extend<{ signedIn: Page }>({
  signedIn: async ({ page }, use, testInfo) => {
    const email = `e2e-${String(testInfo.workerIndex)}-${String(Date.now())}@example.com`;
    const response = await page.request.post('/api/v1/test/sign-in', {
      data: { email, name: 'E2E User' },
    });
    expect(response.ok()).toBe(true);
    await use(page);
  },
});

export { expect };
