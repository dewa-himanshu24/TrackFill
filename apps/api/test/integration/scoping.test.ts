/**
 * The scoping suite (ADR 0009): user B must never read or change user A's data through any
 * endpoint. Every new user-owned endpoint gets a case here.
 */
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { reminders } from '@trackfill/db';

import { type Api, connectExtension, signIn, type SignedInUser, startApi } from './harness.ts';

let api: Api;
let alice: SignedInUser;
let bob: SignedInUser;
let alicesJobId: string;
const url = 'https://example.com/jobs/scoping';

beforeAll(async () => {
  api = await startApi();
  alice = await signIn(api, 'Alice');
  bob = await signIn(api, 'Bob');
  const created = await api.app.inject({
    method: 'POST',
    url: '/api/v1/jobs',
    headers: alice.headers,
    payload: { title: 'Secret role', company: 'Acme', url, notes: 'Private notes' },
  });
  alicesJobId = created.json<{ job: { id: string } }>().job.id;
});

afterAll(async () => {
  await api.close();
});

describe("another user's job", () => {
  const attempts = () =>
    [
      { method: 'GET', url: `/api/v1/jobs/${alicesJobId}` },
      { method: 'PATCH', url: `/api/v1/jobs/${alicesJobId}`, payload: { title: 'Mine now' } },
      {
        method: 'POST',
        url: `/api/v1/jobs/${alicesJobId}/move`,
        payload: { stage: 'offer', afterId: null },
      },
      { method: 'GET', url: `/api/v1/jobs/${alicesJobId}/events` },
      {
        method: 'PUT',
        url: `/api/v1/jobs/${alicesJobId}/reminder`,
        payload: { dueDate: '2099-01-01' },
      },
      { method: 'DELETE', url: `/api/v1/jobs/${alicesJobId}/reminder` },
      { method: 'DELETE', url: `/api/v1/jobs/${alicesJobId}` },
    ] as const;

  it('is not found through any endpoint', async () => {
    for (const attempt of attempts()) {
      const response = await api.app.inject({ ...attempt, headers: bob.headers });
      expect(response.statusCode, `${attempt.method} ${attempt.url}`).toBe(404);
      expect(response.body).not.toContain('Secret role');
    }
  });

  it('is unchanged after those attempts', async () => {
    const response = await api.app.inject({
      method: 'GET',
      url: `/api/v1/jobs/${alicesJobId}`,
      headers: alice.headers,
    });
    expect(response.json()).toMatchObject({ title: 'Secret role', stage: 'saved' });
  });

  it('never appears in lists or searches', async () => {
    for (const query of ['', '?q=Secret', '?stage=saved', '?sort=board', '?source=manual']) {
      const response = await api.app.inject({
        method: 'GET',
        url: `/api/v1/jobs${query}`,
        headers: bob.headers,
      });
      expect(response.json<{ items: unknown[] }>().items).toEqual([]);
    }
  });

  it('cannot be used as a move anchor', async () => {
    const own = await api.app.inject({
      method: 'POST',
      url: '/api/v1/jobs',
      headers: bob.headers,
      payload: { title: 'Bob role', company: 'Beta' },
    });
    const response = await api.app.inject({
      method: 'POST',
      url: `/api/v1/jobs/${own.json<{ job: { id: string } }>().job.id}/move`,
      headers: bob.headers,
      payload: { stage: 'saved', afterId: alicesJobId },
    });
    expect(response.statusCode).toBe(400);
  });

  it('does not count as a duplicate when another user saves the same URL', async () => {
    const response = await api.app.inject({
      method: 'POST',
      url: '/api/v1/jobs',
      headers: bob.headers,
      payload: { title: 'Same posting', company: 'Acme', url },
    });
    expect(response.statusCode).toBe(201);
    expect(response.json<{ job: { id: string } }>().job.id).not.toBe(alicesJobId);
  });

  it('is not reachable by guessing an idempotency key', async () => {
    const key = crypto.randomUUID();
    const first = await api.app.inject({
      method: 'POST',
      url: '/api/v1/jobs',
      headers: { ...alice.headers, 'idempotency-key': key },
      payload: { title: 'Keyed', company: 'Acme' },
    });
    const replay = await api.app.inject({
      method: 'POST',
      url: '/api/v1/jobs',
      headers: { ...bob.headers, 'idempotency-key': key },
      payload: { title: 'Keyed by Bob', company: 'Beta' },
    });
    expect(replay.statusCode).toBe(201);
    expect(replay.json<{ job: { id: string } }>().job.id).not.toBe(
      first.json<{ job: { id: string } }>().job.id,
    );
  });
});

describe("another user's job, from the extension", () => {
  it('is not found with their extension token either', async () => {
    const bobsExtension = await connectExtension(api, bob);
    for (const url of [`/api/v1/jobs/${alicesJobId}`, `/api/v1/jobs/${alicesJobId}/events`]) {
      const response = await api.app.inject({ method: 'GET', url, headers: bobsExtension.headers });
      expect(response.statusCode, url).toBe(404);
    }
    const list = await api.app.inject({
      method: 'GET',
      url: '/api/v1/jobs?q=Secret',
      headers: bobsExtension.headers,
    });
    expect(list.json<{ items: unknown[] }>().items).toEqual([]);
  });

  it('never shows up in duplicate lookups', async () => {
    for (const query of [`url=${encodeURIComponent(url)}`, 'company=Acme&title=Secret%20role']) {
      const response = await api.app.inject({
        method: 'GET',
        url: `/api/v1/jobs/lookup?${query}`,
        headers: bob.headers,
      });
      expect(response.body, query).not.toContain('Secret role');
    }
  });
});

describe("another user's profile and résumé", () => {
  it('is never returned to them, and their saves touch only their own', async () => {
    const pdf = Buffer.concat([Buffer.from('%PDF-1.7\n'), Buffer.from('alice-resume')]);
    await api.app.inject({
      method: 'PUT',
      url: '/api/v1/profile/resume',
      headers: { ...alice.headers, 'content-type': 'application/pdf' },
      payload: pdf,
    });
    await api.app.inject({
      method: 'PUT',
      url: '/api/v1/profile',
      headers: alice.headers,
      payload: {
        country: 'IN',
        fullName: 'Alice Private',
        email: null,
        phone: null,
        city: null,
        linkedinUrl: null,
        githubUrl: null,
        portfolioUrl: null,
        yearsOfExperience: null,
        skills: [],
        india: { currentCtc: null, expectedCtc: null, noticePeriodDays: null, preferredCities: [] },
        us: {
          desiredSalary: null,
          workAuthorization: null,
          needsSponsorship: null,
          willingToRelocate: null,
          selfId: {},
        },
      },
    });

    const profile = await api.app.inject({
      method: 'GET',
      url: '/api/v1/profile',
      headers: bob.headers,
    });
    expect(profile.body).not.toContain('Alice Private');
    expect(profile.json()).toMatchObject({ fullName: null, resume: null });
    for (const url of ['/api/v1/profile/resume', '/api/v1/profile/resume/file']) {
      const response = await api.app.inject({ method: 'GET', url, headers: bob.headers });
      expect(response.statusCode, url).toBe(404);
      expect(response.body).not.toContain('alice-resume');
    }
    await api.app.inject({ method: 'DELETE', url: '/api/v1/profile/resume', headers: bob.headers });
    const own = await api.app.inject({
      method: 'GET',
      url: '/api/v1/profile/resume/file',
      headers: alice.headers,
    });
    expect(own.rawPayload.equals(pdf)).toBe(true);
  });
});

describe("another user's reminder", () => {
  it('is never listed, marked or cancelled by them', async () => {
    const job = await api.app.inject({
      method: 'POST',
      url: '/api/v1/jobs',
      headers: alice.headers,
      payload: { title: 'Reminder role', company: 'Acme' },
    });
    const jobId = job.json<{ job: { id: string } }>().job.id;
    const set = await api.app.inject({
      method: 'PUT',
      url: `/api/v1/jobs/${jobId}/reminder`,
      headers: alice.headers,
      payload: { dueDate: '2099-01-01', note: 'Private note' },
    });
    const reminderId = set.json<{ id: string }>().id;
    // As if the worker had sent it, so it is due for a Chrome notification.
    await api.database.db
      .update(reminders)
      .set({ status: 'sent', sentAt: new Date() })
      .where(eq(reminders.id, reminderId));

    const bobsExtension = await connectExtension(api, bob);
    const list = await api.app.inject({
      url: '/api/v1/reminders/notifications',
      headers: bobsExtension.headers,
    });
    expect(list.json<{ items: unknown[] }>().items).toEqual([]);
    const marked = await api.app.inject({
      method: 'POST',
      url: `/api/v1/reminders/${reminderId}/notified`,
      headers: bobsExtension.headers,
    });
    expect(marked.statusCode).toBe(404);

    const alicesExtension = await connectExtension(api, alice);
    const alicesList = await api.app.inject({
      url: '/api/v1/reminders/notifications',
      headers: alicesExtension.headers,
    });
    expect(alicesList.json<{ items: { id: string; note: string }[] }>().items).toEqual([
      expect.objectContaining({ id: reminderId, note: 'Private note' }),
    ]);
  });
});

describe("another user's billing", () => {
  it("never shows or cancels Alice's subscription", async () => {
    const started = await api.app.inject({
      method: 'POST',
      url: '/api/v1/billing/checkout',
      headers: alice.headers,
      payload: { option: 'monthly' },
    });
    const path = new URL(started.json<{ url: string }>().url).pathname;
    await api.app.inject({
      method: 'POST',
      url: `${path}/pay`,
      headers: {
        origin: alice.headers['origin'] ?? '',
        'content-type': 'application/x-www-form-urlencoded',
      },
      payload: '',
    });

    const summary = await api.app.inject({
      method: 'GET',
      url: '/api/v1/billing',
      headers: bob.headers,
    });
    expect(summary.json()).toMatchObject({ plan: 'free', subscription: null });
    const invoices = await api.app.inject({
      method: 'GET',
      url: '/api/v1/billing/invoices',
      headers: bob.headers,
    });
    expect(invoices.json()).toEqual({ items: [] });
    const cancel = await api.app.inject({
      method: 'POST',
      url: '/api/v1/billing/cancel',
      headers: bob.headers,
    });
    expect(cancel.statusCode).toBe(409);

    const alices = await api.app.inject({
      method: 'GET',
      url: '/api/v1/billing',
      headers: alice.headers,
    });
    expect(alices.json()).toMatchObject({
      plan: 'pro',
      subscription: { cancelAtPeriodEnd: false },
    });
  });
});
