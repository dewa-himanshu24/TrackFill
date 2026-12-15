import { expect, expectAccessible, test } from './fixtures.ts';

test('signs in with the demo user and lands on the board', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Sign in to TrackFill' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Continue with Google' })).toBeDisabled();
  await expectAccessible(page);

  await page.getByRole('button', { name: 'Sign in as the demo user' }).click();

  await expect(page.getByRole('heading', { name: 'Board' })).toBeVisible();
  await expect(page).toHaveURL(/\/board$/u);
});

test('creates a job, moves it with the keyboard, and the move survives a reload', async ({
  signedIn: page,
}) => {
  await page.goto('/board');
  await expect(page.getByText('No jobs yet. Add one to start your board.')).toBeVisible();
  await expectAccessible(page);

  await page.getByRole('button', { name: 'Add job' }).first().click();
  const dialog = page.getByRole('dialog', { name: 'Add a job' });
  await dialog.getByLabel('Job title').fill('Platform Engineer');
  await dialog.getByLabel('Company').fill('Acme Labs');
  await dialog.getByLabel('Posting URL').fill('https://jobs.example.com/platform?utm_source=x');
  await expectAccessible(page);
  await dialog.getByRole('button', { name: 'Add job' }).click();

  const drawer = page.getByRole('dialog', { name: 'Platform Engineer' });
  await expect(drawer.getByText('Saved in Saved')).toBeVisible();
  await expectAccessible(page);
  await drawer.getByRole('button', { name: 'Close' }).click();

  const saved = page.getByRole('region', { name: /^Saved/u });
  const applied = page.getByRole('region', { name: /^Applied/u });
  await expect(saved.getByRole('link', { name: 'Platform Engineer' })).toBeVisible();

  // Keyboard drag: pick up with Space, move one column right, drop with Space. Each step waits
  // for the screen-reader announcement, as a keyboard user would, before pressing the next key.
  const announcement = page.getByRole('status').filter({ hasText: 'Platform Engineer' });
  await saved.getByRole('button', { name: 'Move Platform Engineer' }).focus();
  await page.keyboard.press('Space');
  await expect(announcement).toHaveText('Picked up Platform Engineer from Saved.');
  await page.keyboard.press('ArrowRight');
  await expect(announcement).toHaveText('Platform Engineer is over Applied.');
  await page.keyboard.press('Space');
  await expect(announcement).toHaveText('Dropped Platform Engineer on Applied.');

  await expect(applied.getByRole('link', { name: 'Platform Engineer' })).toBeVisible();
  await page.reload();
  await expect(applied.getByRole('link', { name: 'Platform Engineer' })).toBeVisible();
  await expect(saved.getByRole('link', { name: 'Platform Engineer' })).toHaveCount(0);

  await applied.getByRole('link', { name: 'Platform Engineer' }).click();
  await expect(drawer.getByText('Moved from Saved to Applied')).toBeVisible();
});

test('treats the same posting saved twice as a duplicate', async ({ signedIn: page }) => {
  await page.goto('/board');
  for (const url of ['https://jobs.example.com/1?utm_source=a', 'https://www.jobs.example.com/1']) {
    await page.getByRole('button', { name: 'Add job' }).first().click();
    const dialog = page.getByRole('dialog', { name: 'Add a job' });
    await dialog.getByLabel('Job title').fill('Same Job');
    await dialog.getByLabel('Company').fill('Acme');
    await dialog.getByLabel('Posting URL').fill(url);
    await dialog.getByRole('button', { name: 'Add job' }).click();
    await page
      .getByRole('dialog', { name: 'Same Job' })
      .getByRole('button', { name: 'Close' })
      .click();
  }
  await expect(
    page.getByText('You already saved this posting. Showing the saved job.'),
  ).toBeVisible();
  await expect(page.getByRole('link', { name: 'Same Job' })).toHaveCount(1);
});

test('edits, moves with the stage menu, and deletes a job', async ({ signedIn: page }) => {
  await page.goto('/board');
  await page.getByRole('button', { name: 'Add job' }).first().click();
  const dialog = page.getByRole('dialog', { name: 'Add a job' });
  await dialog.getByLabel('Job title').fill('Data Engineer');
  await dialog.getByLabel('Company').fill('Globex');
  await dialog.getByRole('button', { name: 'Add job' }).click();

  const drawer = page.getByRole('dialog', { name: 'Data Engineer' });
  await drawer.getByLabel('Notes').fill('Recruiter call on Monday');
  await drawer.getByRole('button', { name: 'Save changes' }).click();
  await expect(drawer.getByRole('status').getByText('Saved')).toBeVisible();

  await drawer.getByLabel('Stage').selectOption('interview');
  await expect(
    page.getByRole('region', { name: /^Interview/u }).getByRole('link', { name: 'Data Engineer' }),
  ).toBeVisible();

  await page.reload();
  await expect(drawer.getByLabel('Notes')).toHaveValue('Recruiter call on Monday');
  await drawer.getByRole('button', { name: 'Delete job' }).click();
  await page.getByRole('button', { name: 'Delete', exact: true }).click();

  await expect(page.getByText('No jobs yet. Add one to start your board.')).toBeVisible();
});

test('lists, searches and filters jobs', async ({ signedIn: page }) => {
  await page.goto('/board');
  for (const [title, company] of [
    ['Backend Engineer', 'Initech'],
    ['Product Designer', 'Hooli'],
  ] as const) {
    await page.getByRole('button', { name: 'Add job' }).first().click();
    const dialog = page.getByRole('dialog', { name: 'Add a job' });
    await dialog.getByLabel('Job title').fill(title);
    await dialog.getByLabel('Company').fill(company);
    await dialog.getByRole('button', { name: 'Add job' }).click();
    await page.getByRole('dialog', { name: title }).getByRole('button', { name: 'Close' }).click();
  }

  await page.getByRole('link', { name: 'List' }).click();
  await expect(page.getByRole('heading', { name: 'All jobs' })).toBeVisible();
  await expect(page.getByRole('row')).toHaveCount(3);
  await expectAccessible(page);

  await page.getByLabel('Search title or company').fill('hooli');
  await expect(page.getByRole('row')).toHaveCount(2);
  await expect(page.getByRole('cell', { name: 'Hooli' })).toBeVisible();
  await expect(page).toHaveURL(/q=hooli/u);

  await page.getByLabel('Stage').selectOption('offer');
  await expect(page.getByText('No jobs match these filters.')).toBeVisible();
  await page.getByRole('button', { name: 'Clear filters' }).click();
  await expect(page.getByRole('row')).toHaveCount(3);
});

test('signs out', async ({ signedIn: page }) => {
  await page.goto('/board');
  await page.getByRole('button', { name: 'Sign out' }).click();
  await expect(page.getByRole('heading', { name: 'Sign in to TrackFill' })).toBeVisible();
  await page.goto('/board');
  await expect(page).toHaveURL(/\/sign-in/u);
});

test('sets a reminder on a job, keeps it after a reload, and removes it', async ({
  signedIn: page,
}) => {
  await page.goto('/board');
  await page.getByRole('button', { name: 'Add job' }).first().click();
  const dialog = page.getByRole('dialog', { name: 'Add a job' });
  await dialog.getByLabel('Job title').fill('Follow-up Role');
  await dialog.getByLabel('Company').fill('Acme');
  await dialog.getByRole('button', { name: 'Add job' }).click();

  const drawer = page.getByRole('dialog', { name: 'Follow-up Role' });
  await drawer.getByLabel('Remind me on').fill('2099-01-15');
  await drawer.getByLabel('Note (optional)').fill('Email the recruiter');
  await drawer.getByRole('button', { name: 'Set reminder' }).click();
  await expect(drawer.getByText(/^Set for 9:00 on /u)).toBeVisible();
  await expectAccessible(page);

  await page.reload();
  await expect(drawer.getByText('Email the recruiter')).toBeVisible();
  await drawer.getByRole('button', { name: 'Close' }).click();
  await expect(page.getByText(/^Reminder /u)).toBeVisible();

  await page.getByRole('link', { name: 'Follow-up Role' }).click();
  await drawer.getByRole('button', { name: 'Remove reminder' }).click();
  await expect(drawer.getByText(/^Set for 9:00/u)).toHaveCount(0);
  await drawer.getByRole('button', { name: 'Close' }).click();
  await expect(page.getByText(/^Reminder /u)).toHaveCount(0);
});
