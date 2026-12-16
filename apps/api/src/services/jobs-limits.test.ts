/** Free-plan limits on jobs (ADR 0020), through the jobs service with in-memory fakes. */
import { describe, expect, it } from 'vitest';

import { JobReadOnlyError, PlanLimitError } from '../errors.ts';
import { createHarness, userId } from '../testing/fakes.ts';

const alice = userId(1);
const posting = { company: 'Acme', source: 'manual', stage: 'saved' } as const;

/** Saves `count` jobs one second apart; the last saved is the most recently updated. */
async function saveJobs(harness: ReturnType<typeof createHarness>, count: number) {
  const ids: string[] = [];
  for (let index = 0; index < count; index += 1) {
    const { job } = await harness.jobs.create(alice, { ...posting, title: `Job ${String(index)}` });
    ids.push(job.id);
    harness.clock.advance(1000);
  }
  return ids;
}

describe('free plan limits', () => {
  it('saves 30 active jobs, refuses the 31st, and still saves archived ones', async () => {
    const harness = createHarness();
    await saveJobs(harness, 30);
    await expect(harness.jobs.create(alice, { ...posting, title: 'One more' })).rejects.toThrow(
      PlanLimitError,
    );
    const archived = await harness.jobs.create(alice, {
      ...posting,
      title: 'Old',
      stage: 'archived',
    });
    expect(archived.job.readOnly).toBe(false);
  });

  it('has no limit while Pro', async () => {
    const harness = createHarness();
    harness.store.proUntil.set(alice, new Date('2027-01-01T00:00:00Z'));
    await saveJobs(harness, 31);
    const page = await harness.jobs.list(alice, { sort: 'board', limit: 100 });
    expect(page.items).toHaveLength(31);
    expect(page.items.some((job) => job.readOnly)).toBe(false);
  });

  it('after Pro ends, keeps the 30 most recently updated editable and the rest read-only', async () => {
    const harness = createHarness();
    harness.store.proUntil.set(alice, new Date('2026-12-14T10:01:00Z'));
    const ids = await saveJobs(harness, 32);
    harness.clock.advance(60_000);

    const page = await harness.jobs.list(alice, { sort: 'updated-desc', limit: 100 });
    const readOnly = page.items.filter((job) => job.readOnly).map((job) => job.id);
    // The two saved first are the least recently updated.
    expect(readOnly.sort()).toEqual([ids[0], ids[1]].sort());

    const oldest = ids[0] ?? '';
    await expect(harness.jobs.update(alice, oldest, { notes: 'x' })).rejects.toThrow(
      JobReadOnlyError,
    );
    await expect(
      harness.jobs.move(alice, oldest, { stage: 'applied', afterId: null }),
    ).rejects.toThrow(JobReadOnlyError);

    // Archiving is always allowed, but the user is still at 31 active: still over the limit.
    await harness.jobs.move(alice, oldest, { stage: 'archived', afterId: null });
    await expect(
      harness.jobs.move(alice, oldest, { stage: 'saved', afterId: null }),
    ).rejects.toThrow(PlanLimitError);

    // At 30 active, the remaining read-only job becomes editable.
    await harness.jobs.move(alice, ids[2] ?? '', { stage: 'archived', afterId: null });
    expect((await harness.jobs.get(alice, ids[1] ?? '')).readOnly).toBe(false);
    await harness.jobs.update(alice, ids[1] ?? '', { notes: 'editable again' });
  });

  it('can delete a read-only job', async () => {
    const harness = createHarness();
    harness.store.proUntil.set(alice, new Date('2026-12-14T10:01:00Z'));
    const ids = await saveJobs(harness, 31);
    harness.clock.advance(60_000);
    await harness.jobs.remove(alice, ids[0] ?? '');
    const page = await harness.jobs.list(alice, { sort: 'board', limit: 100 });
    expect(page.items.every((job) => !job.readOnly)).toBe(true);
  });
});
