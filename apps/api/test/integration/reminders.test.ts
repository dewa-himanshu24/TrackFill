import { reminderJobId, QUEUES } from '@trackfill/shared';
import { Queue } from 'bullmq';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { inject } from 'vitest';

import { reminders } from '@trackfill/db';
import { type Api, signIn, type SignedInUser, startApi } from './harness.ts';

let api: Api;
let queue: Queue;

beforeAll(async () => {
  api = await startApi();
  queue = new Queue(QUEUES.reminders, { connection: { url: inject('redisUrl') } });
});

afterAll(async () => {
  await queue.close();
  await api.close();
});

interface ReminderBody {
  id: string;
  dueDate: string;
  dueAt: string;
  timeZone: string;
  note: string | null;
  status: string;
}

async function newJob(user: SignedInUser): Promise<string> {
  const response = await api.app.inject({
    method: 'POST',
    url: '/api/v1/jobs',
    headers: user.headers,
    payload: { title: 'Engineer', company: 'Acme' },
  });
  return response.json<{ job: { id: string } }>().job.id;
}

const setReminder = (user: SignedInUser, jobId: string, dueDate: string, note?: string) =>
  api.app.inject({
    method: 'PUT',
    url: `/api/v1/jobs/${jobId}/reminder`,
    headers: user.headers,
    payload: { dueDate, note },
  });

const queued = async (reminder: ReminderBody) =>
  queue.getJob(reminderJobId(reminder.id, new Date(reminder.dueAt)));

describe('reminders', () => {
  it('schedules a reminder at 9:00 in the user time zone and shows it on the job', async () => {
    const user = await signIn(api);
    const jobId = await newJob(user);
    const response = await setReminder(user, jobId, '2099-03-10', 'Email the recruiter');
    expect(response.statusCode).toBe(200);
    const reminder = response.json<ReminderBody>();
    // Asia/Kolkata is UTC+5:30, so 9:00 there is 03:30 UTC.
    expect(reminder).toMatchObject({
      dueDate: '2099-03-10',
      dueAt: '2099-03-10T03:30:00.000Z',
      timeZone: 'Asia/Kolkata',
      status: 'pending',
    });
    const job = await queued(reminder);
    expect(job?.data).toEqual({ reminderId: reminder.id });
    expect(await job?.isDelayed()).toBe(true);

    const detail = await api.app.inject({ url: `/api/v1/jobs/${jobId}`, headers: user.headers });
    expect(detail.json<{ reminder: ReminderBody }>().reminder.id).toBe(reminder.id);
  });

  it('moves the queued wake-up when the date changes, and drops it when cancelled', async () => {
    const user = await signIn(api);
    const jobId = await newJob(user);
    const first = (await setReminder(user, jobId, '2099-04-01')).json<ReminderBody>();
    const second = (await setReminder(user, jobId, '2099-04-02')).json<ReminderBody>();
    expect(second.id).not.toBe(first.id);
    expect(await queued(first)).toBeUndefined();
    expect(await queued(second)).toBeDefined();

    const [old] = await api.database.db.select().from(reminders).where(eq(reminders.id, first.id));
    expect(old?.status).toBe('cancelled');

    const cancel = await api.app.inject({
      method: 'DELETE',
      url: `/api/v1/jobs/${jobId}/reminder`,
      headers: user.headers,
    });
    expect(cancel.statusCode).toBe(204);
    expect(await queued(second)).toBeUndefined();
    const [row] = await api.database.db.select().from(reminders).where(eq(reminders.id, second.id));
    expect(row?.status).toBe('cancelled');
  });

  it('refuses a date whose 9:00 has passed', async () => {
    const user = await signIn(api);
    const jobId = await newJob(user);
    const response = await setReminder(user, jobId, '2020-01-01');
    expect(response.statusCode).toBe(400);
  });

  it('deletes the reminder with its job', async () => {
    const user = await signIn(api);
    const jobId = await newJob(user);
    const reminder = (await setReminder(user, jobId, '2099-05-01')).json<ReminderBody>();
    await api.app.inject({ method: 'DELETE', url: `/api/v1/jobs/${jobId}`, headers: user.headers });
    const rows = await api.database.db
      .select()
      .from(reminders)
      .where(eq(reminders.id, reminder.id));
    expect(rows).toEqual([]);
  });

  it('moves pending reminders when the user changes time zone', async () => {
    const user = await signIn(api);
    const jobId = await newJob(user);
    const before = (await setReminder(user, jobId, '2099-06-01')).json<ReminderBody>();
    const me = await api.app.inject({
      method: 'PATCH',
      url: '/api/v1/me',
      headers: user.headers,
      payload: { timezone: 'America/New_York' },
    });
    expect(me.json<{ timezone: string }>().timezone).toBe('America/New_York');
    const detail = await api.app.inject({ url: `/api/v1/jobs/${jobId}`, headers: user.headers });
    const after = detail.json<{ reminder: ReminderBody }>().reminder;
    // 9:00 in New York in June (EDT, UTC-4) is 13:00 UTC.
    expect(after).toMatchObject({ dueDate: '2099-06-01', dueAt: '2099-06-01T13:00:00.000Z' });
    expect(await queued(before)).toBeUndefined();
    expect(await queued(after)).toBeDefined();
  });
});
