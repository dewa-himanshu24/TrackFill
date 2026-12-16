import { and, count, eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { jobEvents, jobs } from '@trackfill/db';
import { type Api, signIn, signInPro, type SignedInUser, startApi } from './harness.ts';

let api: Api;

beforeAll(async () => {
  api = await startApi();
});

afterAll(async () => {
  await api.close();
});

interface JobBody {
  id: string;
  title: string;
  stage: string;
  position: string;
}

async function createJob(user: SignedInUser, payload: Record<string, unknown>) {
  const response = await api.app.inject({
    method: 'POST',
    url: '/api/v1/jobs',
    headers: user.headers,
    payload: { title: 'Engineer', company: 'Acme', ...payload },
  });
  return response;
}

async function newJob(user: SignedInUser, payload: Record<string, unknown> = {}): Promise<JobBody> {
  const response = await createJob(user, payload);
  if (response.statusCode !== 201) throw new Error(response.body);
  return response.json<{ job: JobBody }>().job;
}

async function move(user: SignedInUser, id: string, stage: string, afterId: string | null) {
  return api.app.inject({
    method: 'POST',
    url: `/api/v1/jobs/${id}/move`,
    headers: user.headers,
    payload: { stage, afterId },
  });
}

interface Page {
  items: JobBody[];
  nextCursor: string | null;
}

async function fetchPage(user: SignedInUser, sort: string, cursor: string | null): Promise<Page> {
  const after = cursor === null ? '' : `&cursor=${cursor}`;
  const response = await api.app.inject({
    method: 'GET',
    url: `/api/v1/jobs?sort=${sort}&limit=25${after}`,
    headers: user.headers,
  });
  return response.json<Page>();
}

async function board(user: SignedInUser, stage: string): Promise<string[]> {
  const response = await api.app.inject({
    method: 'GET',
    url: `/api/v1/jobs?stage=${stage}&sort=board&limit=500`,
    headers: user.headers,
  });
  return response.json<{ items: JobBody[] }>().items.map((job) => job.title);
}

describe('board', () => {
  it('keeps a moved card where it was put after a reload', async () => {
    const user = await signIn(api);
    const a = await newJob(user, { title: 'A' });
    const b = await newJob(user, { title: 'B' });
    await newJob(user, { title: 'C' });

    expect((await move(user, a.id, 'saved', b.id)).statusCode).toBe(200);
    expect(await board(user, 'saved')).toEqual(['C', 'B', 'A']);
    expect((await move(user, b.id, 'applied', null)).statusCode).toBe(200);
    expect(await board(user, 'saved')).toEqual(['C', 'A']);
    expect(await board(user, 'applied')).toEqual(['B']);
  });

  it('writes a job_events row for every stage change and none for a reorder', async () => {
    const user = await signIn(api);
    const job = await newJob(user);
    const other = await newJob(user);
    for (const stage of ['applied', 'interview', 'offer', 'rejected', 'archived', 'saved']) {
      await move(user, job.id, stage, null);
    }
    await move(user, job.id, 'saved', other.id);

    const [row] = await api.database.db
      .select({ total: count() })
      .from(jobEvents)
      .where(and(eq(jobEvents.jobId, job.id), eq(jobEvents.type, 'stage-changed')));
    expect(row?.total).toBe(6);
  });

  it('keeps a valid, unique order under concurrent moves', async () => {
    const user = await signIn(api);
    const cards: JobBody[] = [];
    for (let i = 0; i < 10; i += 1) cards.push(await newJob(user, { title: `Card ${String(i)}` }));
    const anchor = cards[0];
    if (anchor === undefined) throw new Error('no cards');

    const results = await Promise.all(
      cards.slice(1).map((card) => move(user, card.id, 'applied', null)),
    );
    expect(results.every((result) => result.statusCode === 200)).toBe(true);

    const rows = await api.database.db
      .select({ position: jobs.position })
      .from(jobs)
      .where(and(eq(jobs.userId, user.userId), eq(jobs.stage, 'applied')));
    expect(new Set(rows.map((row) => row.position)).size).toBe(9);
  });

  it('enforces the archived invariant in the database', async () => {
    const user = await signIn(api);
    const job = await newJob(user);
    await expect(
      api.database.db.update(jobs).set({ stage: 'archived' }).where(eq(jobs.id, job.id)),
    ).rejects.toThrow();
  });
});

describe('saving jobs', () => {
  it('returns the existing job for the same URL written differently', async () => {
    const user = await signIn(api);
    const first = await createJob(user, { url: 'https://example.com/jobs/7?utm_source=feed' });
    const again = await createJob(user, { url: 'https://WWW.example.com/jobs/7/' });

    expect(first.statusCode).toBe(201);
    expect(again.statusCode).toBe(200);
    expect(again.json()).toMatchObject({
      duplicate: true,
      job: { id: first.json<{ job: JobBody }>().job.id },
    });
  });

  it('replays a request with the same Idempotency-Key', async () => {
    const user = await signIn(api);
    const headers = { ...user.headers, 'idempotency-key': crypto.randomUUID() };
    const send = () =>
      api.app.inject({
        method: 'POST',
        url: '/api/v1/jobs',
        headers,
        payload: { title: 'Retried', company: 'Acme' },
      });

    const first = await send();
    const retry = await send();
    expect(retry.json<{ job: JobBody }>().job.id).toBe(first.json<{ job: JobBody }>().job.id);
    expect(await board(user, 'saved')).toEqual(['Retried']);
  });

  it('edits details, records the timeline and refuses a URL another job has', async () => {
    const user = await signIn(api);
    const job = await newJob(user, { url: 'https://example.com/a' });
    const other = await newJob(user, { url: 'https://example.com/b' });

    const edit = await api.app.inject({
      method: 'PATCH',
      url: `/api/v1/jobs/${job.id}`,
      headers: user.headers,
      payload: { title: 'Staff Engineer', notes: 'Strong match' },
    });
    expect(edit.json()).toMatchObject({ title: 'Staff Engineer', notes: 'Strong match' });

    const clash = await api.app.inject({
      method: 'PATCH',
      url: `/api/v1/jobs/${other.id}`,
      headers: user.headers,
      payload: { url: 'https://example.com/a' },
    });
    expect(clash.statusCode).toBe(409);

    const events = await api.app.inject({
      method: 'GET',
      url: `/api/v1/jobs/${job.id}/events`,
      headers: user.headers,
    });
    expect(events.json()).toMatchObject({
      items: [{ type: 'edited', payload: { fields: ['title'] } }, { type: 'created' }],
    });
  });

  it('deletes a job and its timeline', async () => {
    const user = await signIn(api);
    const job = await newJob(user);
    const response = await api.app.inject({
      method: 'DELETE',
      url: `/api/v1/jobs/${job.id}`,
      headers: user.headers,
    });
    expect(response.statusCode).toBe(204);
    const [row] = await api.database.db
      .select({ total: count() })
      .from(jobEvents)
      .where(eq(jobEvents.jobId, job.id));
    expect(row?.total).toBe(0);
  });
});

describe('list', () => {
  it('searches title and company, treating % and _ literally', async () => {
    const user = await signIn(api);
    await newJob(user, { title: 'Growth 100% Remote', company: 'Acme' });
    await newJob(user, { title: 'Backend', company: 'Zeta_Labs' });
    await newJob(user, { title: 'Frontend', company: 'Other' });

    const search = async (q: string) => {
      const response = await api.app.inject({
        method: 'GET',
        url: `/api/v1/jobs?q=${encodeURIComponent(q)}`,
        headers: user.headers,
      });
      return response
        .json<{ items: JobBody[] }>()
        .items.map((job) => job.title)
        .sort();
    };
    expect(await search('100%')).toEqual(['Growth 100% Remote']);
    expect(await search('zeta_')).toEqual(['Backend']);
    expect(await search('%')).toEqual(['Growth 100% Remote']);
    expect(await search('end')).toEqual(['Backend', 'Frontend']);
  });

  it('filters by stage and source and pages through 120 jobs without gaps', async () => {
    // More than the free plan's 30 active jobs (ADR 0020).
    const user = await signInPro(api);
    for (let i = 0; i < 120; i += 1) {
      await newJob(user, {
        title: `Job ${String(i)}`,
        source: i % 2 === 0 ? 'naukri' : 'manual',
        stage: i % 3 === 0 ? 'applied' : 'saved',
      });
    }

    for (const sort of ['updated-desc', 'created-desc', 'company-asc', 'board']) {
      const seen: string[] = [];
      let cursor: string | null = null;
      do {
        const page = await fetchPage(user, sort, cursor);
        seen.push(...page.items.map((job) => job.id));
        cursor = page.nextCursor;
      } while (cursor !== null);
      expect(new Set(seen).size).toBe(120);
    }

    const filtered = await api.app.inject({
      method: 'GET',
      url: '/api/v1/jobs?stage=applied&source=naukri&limit=500',
      headers: user.headers,
    });
    expect(filtered.json<{ items: JobBody[] }>().items).toHaveLength(20);
  });
});
