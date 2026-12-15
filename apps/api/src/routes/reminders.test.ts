import type { FastifyInstance } from 'fastify';
import { afterEach, describe, expect, it } from 'vitest';

import { buildApp } from '../app.ts';
import { createHarness, fakeAppDependencies, userId } from '../testing/fakes.ts';

const ORIGIN = 'http://localhost:5173';
const alice = userId(1);
const signedIn = { cookie: `test-user=${alice}`, origin: ORIGIN };
let server: FastifyInstance | undefined;

async function start() {
  const harness = createHarness();
  harness.reminders.timeZones.set(alice, 'Asia/Kolkata');
  const { job } = await harness.jobs.create(alice, {
    source: 'manual',
    title: 'Backend Engineer',
    company: 'Acme',
    stage: 'applied',
  });
  server = await buildApp(
    fakeAppDependencies({ jobs: harness.jobs, reminders: harness.reminderService }),
  );
  return { server, harness, jobId: job.id };
}

afterEach(async () => {
  await server?.close();
  server = undefined;
});

describe('reminder routes', () => {
  it('needs a signed-in user', async () => {
    const { server, jobId } = await start();
    const response = await server.inject({
      method: 'PUT',
      url: `/api/v1/jobs/${jobId}/reminder`,
      payload: { dueDate: '2026-12-20' },
    });
    expect(response.statusCode).toBe(401);
  });

  it('sets a reminder, shows it on the job and cancels it', async () => {
    const { server, jobId } = await start();
    const set = await server.inject({
      method: 'PUT',
      url: `/api/v1/jobs/${jobId}/reminder`,
      headers: signedIn,
      payload: { dueDate: '2026-12-20', note: 'Email the recruiter' },
    });
    expect(set.statusCode).toBe(200);
    expect(set.json()).toMatchObject({ dueAt: '2026-12-20T03:30:00.000Z', status: 'pending' });

    const job = await server.inject({ url: `/api/v1/jobs/${jobId}`, headers: signedIn });
    expect(job.json()).toMatchObject({ reminder: { note: 'Email the recruiter' } });

    const cleared = await server.inject({
      method: 'DELETE',
      url: `/api/v1/jobs/${jobId}/reminder`,
      headers: signedIn,
    });
    expect(cleared.statusCode).toBe(204);
    const after = await server.inject({ url: `/api/v1/jobs/${jobId}`, headers: signedIn });
    expect(after.json()).toMatchObject({ reminder: null });
  });

  it('explains a bad date as a validation problem', async () => {
    const { server, jobId } = await start();
    const malformed = await server.inject({
      method: 'PUT',
      url: `/api/v1/jobs/${jobId}/reminder`,
      headers: signedIn,
      payload: { dueDate: '20/12/2026' },
    });
    expect(malformed.statusCode).toBe(400);
    const past = await server.inject({
      method: 'PUT',
      url: `/api/v1/jobs/${jobId}/reminder`,
      headers: signedIn,
      payload: { dueDate: '2026-12-01' },
    });
    expect(past.statusCode).toBe(400);
    expect(past.json()).toMatchObject({ errors: [{ path: 'body.dueDate' }] });
  });

  it('lists notifications and records one as shown', async () => {
    const { server, harness, jobId } = await start();
    const reminder = await harness.reminderService.set(alice, jobId, { dueDate: '2026-12-20' });
    harness.reminders.update(reminder.id, { status: 'sent', sentAt: harness.clock.now() });

    const list = await server.inject({
      url: '/api/v1/reminders/notifications',
      headers: signedIn,
    });
    expect(list.json()).toMatchObject({
      items: [{ id: reminder.id, jobTitle: 'Backend Engineer' }],
    });

    const marked = await server.inject({
      method: 'POST',
      url: `/api/v1/reminders/${reminder.id}/notified`,
      headers: signedIn,
    });
    expect(marked.statusCode).toBe(204);
    const missing = await server.inject({
      method: 'POST',
      url: '/api/v1/reminders/0193f1a0-0000-7000-8000-0000000000ff/notified',
      headers: signedIn,
    });
    expect(missing.statusCode).toBe(404);
  });
});
