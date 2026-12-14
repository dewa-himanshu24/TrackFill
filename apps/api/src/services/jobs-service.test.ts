import type { JobStage } from '@trackfill/shared';
import { describe, expect, it, vi } from 'vitest';

import { ConflictError, NotFoundError, ValidationError } from '../errors.ts';
import { createHarness, sequentialIds, userId } from '../testing/fakes.ts';
import { createJobsService, hashJobUrl } from './jobs-service.ts';

const alice = userId(1);
const bob = userId(2);
const posting = {
  title: 'Backend Engineer',
  company: 'Acme',
  source: 'manual',
  stage: 'saved',
} as const;

async function boardOrder(harness: ReturnType<typeof createHarness>, stage: JobStage = 'saved') {
  const page = await harness.jobs.list(alice, { stage, sort: 'board', limit: 500 });
  return page.items.map((job) => job.title);
}

describe('create', () => {
  it('saves a job at the top of its column and records a created event', async () => {
    const harness = createHarness();
    const first = await harness.jobs.create(alice, { ...posting, title: 'First' });
    harness.clock.advance(1000);
    const second = await harness.jobs.create(alice, { ...posting, title: 'Second' });

    expect(first.duplicate).toBe(false);
    expect(second.job.position < first.job.position).toBe(true);
    expect(await boardOrder(harness)).toEqual(['Second', 'First']);
    expect(await harness.jobs.timeline(alice, first.job.id)).toMatchObject([
      { type: 'created', payload: { stage: 'saved', source: 'manual' } },
    ]);
  });

  it('sets appliedAt when a job is created as applied', async () => {
    const harness = createHarness();
    const { job } = await harness.jobs.create(alice, { ...posting, stage: 'applied' });
    expect(job.appliedAt).toBe('2026-12-14T10:00:00.000Z');
  });

  it('returns the existing job when the same URL is saved again', async () => {
    const harness = createHarness();
    const url = 'https://example.com/jobs/1?utm_source=x';
    const first = await harness.jobs.create(alice, { ...posting, url });
    const again = await harness.jobs.create(alice, {
      ...posting,
      title: 'Other title',
      url: 'https://www.example.com/jobs/1',
    });

    expect(again).toEqual({ job: first.job, duplicate: true });
    expect(harness.store.jobs.size).toBe(1);
  });

  it('lets two users save the same URL', async () => {
    const harness = createHarness();
    const url = 'https://example.com/jobs/1';
    await harness.jobs.create(alice, { ...posting, url });
    expect((await harness.jobs.create(bob, { ...posting, url })).duplicate).toBe(false);
  });

  it('replays the first result for a repeated idempotency key', async () => {
    const harness = createHarness();
    const first = await harness.jobs.create(alice, posting, 'key-12345');
    const retry = await harness.jobs.create(alice, { ...posting, title: 'Changed' }, 'key-12345');

    expect(retry.job.id).toBe(first.job.id);
    expect(harness.store.jobs.size).toBe(1);
  });

  it('rejects a repeated key while the first request is still running', async () => {
    const harness = createHarness();
    await harness.idempotency.reserve(`create-job:${alice}:key-12345`);
    await expect(harness.jobs.create(alice, posting, 'key-12345')).rejects.toThrow(ConflictError);
  });

  it('frees the idempotency key when the create fails', async () => {
    const harness = createHarness();
    const failing = createJobsService({
      unitOfWork: () => Promise.reject(new Error('database down')),
      idempotency: harness.idempotency,
      events: harness.events,
      clock: harness.clock,
      generateId: sequentialIds(),
    });
    await expect(failing.create(alice, posting, 'key-12345')).rejects.toThrow('database down');
    expect(harness.idempotency.entries.size).toBe(0);
  });
});

describe('move', () => {
  it('changes stage, sets appliedAt, records the change and publishes an event', async () => {
    const harness = createHarness();
    const published = vi.fn();
    harness.events.subscribe('job.stageChanged', published);
    const { job } = await harness.jobs.create(alice, posting);
    harness.clock.advance(60_000);

    const moved = await harness.jobs.move(alice, job.id, { stage: 'applied', afterId: null });
    await harness.events.settle();

    expect(moved.stage).toBe('applied');
    expect(moved.appliedAt).toBe('2026-12-14T10:01:00.000Z');
    expect(published).toHaveBeenCalledWith(
      expect.objectContaining({
        type: 'job.stageChanged',
        jobId: job.id,
        from: 'saved',
        to: 'applied',
      }),
    );
    expect(await harness.jobs.timeline(alice, job.id)).toMatchObject([
      { type: 'stage-changed', payload: { from: 'saved', to: 'applied' } },
      { type: 'created' },
    ]);
  });

  it('reorders within a column without a timeline entry or event', async () => {
    const harness = createHarness();
    const published = vi.fn();
    harness.events.subscribe('job.stageChanged', published);
    const a = await harness.jobs.create(alice, { ...posting, title: 'A' });
    const b = await harness.jobs.create(alice, { ...posting, title: 'B' });
    const c = await harness.jobs.create(alice, { ...posting, title: 'C' });
    expect(await boardOrder(harness)).toEqual(['C', 'B', 'A']);

    await harness.jobs.move(alice, c.job.id, { stage: 'saved', afterId: a.job.id });
    expect(await boardOrder(harness)).toEqual(['B', 'A', 'C']);
    await harness.jobs.move(alice, a.job.id, { stage: 'saved', afterId: null });
    expect(await boardOrder(harness)).toEqual(['A', 'B', 'C']);
    await harness.jobs.move(alice, c.job.id, { stage: 'saved', afterId: a.job.id });
    expect(await boardOrder(harness)).toEqual(['A', 'C', 'B']);

    await harness.events.settle();
    expect(published).not.toHaveBeenCalled();
    expect(await harness.jobs.timeline(alice, b.job.id)).toHaveLength(1);
  });

  it('places a moved card after the named card in another column', async () => {
    const harness = createHarness();
    const x = await harness.jobs.create(alice, { ...posting, title: 'X', stage: 'applied' });
    const y = await harness.jobs.create(alice, { ...posting, title: 'Y', stage: 'applied' });
    const z = await harness.jobs.create(alice, { ...posting, title: 'Z' });

    await harness.jobs.move(alice, z.job.id, { stage: 'applied', afterId: y.job.id });
    expect(await boardOrder(harness, 'applied')).toEqual(['Y', 'Z', 'X']);
    expect(x.job.stage).toBe('applied');
  });

  it('archives and unarchives', async () => {
    const harness = createHarness();
    const { job } = await harness.jobs.create(alice, posting);
    const archived = await harness.jobs.move(alice, job.id, { stage: 'archived', afterId: null });
    expect(archived.archivedAt).not.toBeNull();
    const restored = await harness.jobs.move(alice, job.id, { stage: 'saved', afterId: null });
    expect(restored.archivedAt).toBeNull();
  });

  it('rejects an afterId that is the job itself, missing, or in another stage', async () => {
    const harness = createHarness();
    const a = await harness.jobs.create(alice, posting);
    const b = await harness.jobs.create(alice, { ...posting, stage: 'offer' });
    const bobs = await harness.jobs.create(bob, posting);

    for (const afterId of [a.job.id, b.job.id, bobs.job.id]) {
      await expect(harness.jobs.move(alice, a.job.id, { stage: 'saved', afterId })).rejects.toThrow(
        ValidationError,
      );
    }
  });

  it("cannot move another user's job", async () => {
    const harness = createHarness();
    const { job } = await harness.jobs.create(alice, posting);
    await expect(harness.jobs.move(bob, job.id, { stage: 'offer', afterId: null })).rejects.toThrow(
      NotFoundError,
    );
  });
});

describe('update', () => {
  it('edits details and records which timeline fields changed', async () => {
    const harness = createHarness();
    const { job } = await harness.jobs.create(alice, posting);
    harness.clock.advance(1000);

    const updated = await harness.jobs.update(alice, job.id, {
      title: 'Senior Backend Engineer',
      company: 'Acme',
      notes: 'Referral from Priya',
    });

    expect(updated).toMatchObject({
      title: 'Senior Backend Engineer',
      notes: 'Referral from Priya',
    });
    expect(updated.updatedAt).toBe('2026-12-14T10:00:01.000Z');
    expect(await harness.jobs.timeline(alice, job.id)).toMatchObject([
      { type: 'edited', payload: { fields: ['title'] } },
      { type: 'created' },
    ]);
  });

  it('keeps notes-only edits off the timeline', async () => {
    const harness = createHarness();
    const { job } = await harness.jobs.create(alice, posting);
    await harness.jobs.update(alice, job.id, { notes: 'Call back Monday' });
    expect(await harness.jobs.timeline(alice, job.id)).toHaveLength(1);
  });

  it('updates the URL hash and refuses a URL another job already has', async () => {
    const harness = createHarness();
    const first = await harness.jobs.create(alice, { ...posting, url: 'https://example.com/1' });
    const second = await harness.jobs.create(alice, posting);

    await expect(
      harness.jobs.update(alice, second.job.id, { url: 'https://example.com/1' }),
    ).rejects.toThrow(ConflictError);
    await harness.jobs.update(alice, second.job.id, { url: 'https://example.com/2' });
    expect(harness.store.jobs.get(second.job.id)?.urlHash).toBe(
      hashJobUrl('https://example.com/2'),
    );
    await harness.jobs.update(alice, first.job.id, { url: null });
    expect(harness.store.jobs.get(first.job.id)?.urlHash).toBeNull();
  });

  it("cannot edit another user's job", async () => {
    const harness = createHarness();
    const { job } = await harness.jobs.create(alice, posting);
    await expect(harness.jobs.update(bob, job.id, { title: 'Hijacked' })).rejects.toThrow(
      NotFoundError,
    );
  });
});

describe('get, remove and timeline', () => {
  it("are scoped to the job's owner", async () => {
    const harness = createHarness();
    const { job } = await harness.jobs.create(alice, posting);

    await expect(harness.jobs.get(bob, job.id)).rejects.toThrow(NotFoundError);
    await expect(harness.jobs.timeline(bob, job.id)).rejects.toThrow(NotFoundError);
    await expect(harness.jobs.remove(bob, job.id)).rejects.toThrow(NotFoundError);
    expect((await harness.jobs.get(alice, job.id)).id).toBe(job.id);

    await harness.jobs.remove(alice, job.id);
    await expect(harness.jobs.get(alice, job.id)).rejects.toThrow(NotFoundError);
  });
});

describe('list', () => {
  it('pages through results with a cursor', async () => {
    const harness = createHarness();
    for (const title of ['A', 'B', 'C', 'D', 'E']) {
      await harness.jobs.create(alice, { ...posting, title });
      harness.clock.advance(1000);
    }

    const titles: string[] = [];
    let cursor: string | undefined;
    do {
      const page = await harness.jobs.list(alice, {
        sort: 'created-desc',
        limit: 2,
        ...(cursor === undefined ? {} : { cursor }),
      });
      titles.push(...page.items.map((job) => job.title));
      cursor = page.nextCursor ?? undefined;
    } while (cursor !== undefined);

    expect(titles).toEqual(['E', 'D', 'C', 'B', 'A']);
  });

  it('filters by date range in UTC days', async () => {
    const harness = createHarness();
    await harness.jobs.create(alice, { ...posting, title: 'Today' });
    harness.clock.advance(24 * 60 * 60 * 1000);
    await harness.jobs.create(alice, { ...posting, title: 'Tomorrow' });

    const page = await harness.jobs.list(alice, {
      sort: 'created-desc',
      limit: 50,
      createdFrom: '2026-12-14',
      createdTo: '2026-12-14',
    });
    expect(page.items.map((job) => job.title)).toEqual(['Today']);
  });

  it('rejects a malformed cursor or one made for another sort', async () => {
    const harness = createHarness();
    await harness.jobs.create(alice, posting);
    await harness.jobs.create(alice, posting);
    const page = await harness.jobs.list(alice, { sort: 'created-desc', limit: 1 });

    await expect(
      harness.jobs.list(alice, { sort: 'created-desc', limit: 1, cursor: 'garbage' }),
    ).rejects.toThrow(ValidationError);
    await expect(
      harness.jobs.list(alice, { sort: 'board', limit: 1, cursor: page.nextCursor ?? '' }),
    ).rejects.toThrow(ValidationError);
  });

  it('supports every sort', async () => {
    const harness = createHarness();
    await harness.jobs.create(alice, { ...posting, company: 'beta' });
    harness.clock.advance(1000);
    await harness.jobs.create(alice, { ...posting, company: 'Alpha' });

    for (const sort of ['updated-desc', 'created-desc', 'company-asc', 'board'] as const) {
      const first = await harness.jobs.list(alice, { sort, limit: 1 });
      const rest = await harness.jobs.list(alice, {
        sort,
        limit: 1,
        cursor: first.nextCursor ?? '',
      });
      expect(first.items).toHaveLength(1);
      expect(rest.items).toHaveLength(1);
      expect(rest.items[0]?.id).not.toBe(first.items[0]?.id);
      expect(rest.nextCursor).toBeNull();
    }
  });
});

describe('lookup', () => {
  it('finds the job saved at the same URL, written differently', async () => {
    const harness = createHarness();
    const { job } = await harness.jobs.create(alice, {
      ...posting,
      url: 'https://jobs.example.com/42?utm_source=feed',
    });
    expect(await harness.jobs.lookup(alice, { url: 'https://JOBS.example.com/42/' })).toEqual({
      match: { kind: 'url', job },
    });
    expect(await harness.jobs.lookup(bob, { url: 'https://jobs.example.com/42' })).toEqual({
      match: null,
    });
  });

  it('finds a similar job at the same company when the URL is new', async () => {
    const harness = createHarness();
    const { job } = await harness.jobs.create(alice, {
      ...posting,
      company: 'Acme Labs Pvt Ltd',
      title: 'Sr. Backend Engineer',
    });
    const similar = { company: 'Acme Labs', title: 'Senior Backend Engineer' };
    expect(
      await harness.jobs.lookup(alice, { url: 'https://other.example.com/1', ...similar }),
    ).toEqual({ match: { kind: 'similar', job } });
    expect(await harness.jobs.lookup(bob, similar)).toEqual({ match: null });
    expect(
      await harness.jobs.lookup(alice, { company: 'Acme Labs', title: 'Frontend Engineer' }),
    ).toEqual({ match: null });
  });

  it('finds nothing without a URL match or a usable company', async () => {
    const harness = createHarness();
    await harness.jobs.create(alice, posting);
    expect(await harness.jobs.lookup(alice, { url: 'https://x.example.com/' })).toEqual({
      match: null,
    });
    expect(
      await harness.jobs.lookup(alice, { company: 'Pvt Ltd', title: 'Backend Engineer' }),
    ).toEqual({
      match: null,
    });
  });
});
