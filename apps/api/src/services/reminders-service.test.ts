import { type JobId, jobIdSchema } from '@trackfill/shared';
import { describe, expect, it } from 'vitest';

import { createHarness, userId } from '../testing/fakes.ts';

const alice = userId(1);
const bob = userId(2);

// The fake clock starts at 2026-12-14T10:00Z (15:30 in Kolkata).
async function setup() {
  const harness = createHarness();
  harness.reminders.timeZones.set(alice, 'Asia/Kolkata');
  harness.reminders.timeZones.set(bob, 'America/New_York');
  const { job } = await harness.jobs.create(alice, {
    source: 'manual',
    title: 'Backend Engineer',
    company: 'Acme',
    stage: 'applied',
  });
  return { ...harness, jobId: job.id };
}

describe('reminders service', () => {
  it('sets a reminder at 9:00 in the user time zone and queues it', async () => {
    const { reminderService, reminders, jobId } = await setup();
    const reminder = await reminderService.set(alice, jobId, {
      dueDate: '2026-12-20',
      note: 'Email the recruiter',
    });
    expect(reminder).toMatchObject({
      jobId,
      dueDate: '2026-12-20',
      timeZone: 'Asia/Kolkata',
      dueAt: '2026-12-20T03:30:00.000Z',
      note: 'Email the recruiter',
      status: 'pending',
    });
    expect(reminders.scheduler.calls).toEqual([
      { kind: 'schedule', id: reminder.id, dueAt: '2026-12-20T03:30:00.000Z' },
    ]);
  });

  it('shows the reminder on the job', async () => {
    const { reminderService, jobs, jobId } = await setup();
    const reminder = await reminderService.set(alice, jobId, { dueDate: '2026-12-20' });
    expect((await jobs.get(alice, jobId)).reminder).toEqual(reminder);
  });

  it('replaces the pending reminder when the date changes', async () => {
    const { reminderService, reminders, jobs, jobId } = await setup();
    const first = await reminderService.set(alice, jobId, { dueDate: '2026-12-20' });
    const second = await reminderService.set(alice, jobId, { dueDate: '2026-12-22' });
    expect(reminders.rows.get(first.id)?.status).toBe('cancelled');
    expect(reminders.scheduler.calls.slice(1)).toEqual([
      { kind: 'unschedule', id: first.id, dueAt: '2026-12-20T03:30:00.000Z' },
      { kind: 'schedule', id: second.id, dueAt: '2026-12-22T03:30:00.000Z' },
    ]);
    expect((await jobs.get(alice, jobId)).reminder?.id).toBe(second.id);
  });

  it('accepts today while 9:00 is still ahead, and refuses a time that has passed', async () => {
    const { reminderService, clock, jobId } = await setup();
    await expect(reminderService.set(alice, jobId, { dueDate: '2026-12-14' })).rejects.toThrow(
      'already passed',
    );
    clock.advance(-8 * 3600 * 1000); // 02:00Z, 07:30 in Kolkata
    await expect(
      reminderService.set(alice, jobId, { dueDate: '2026-12-14' }),
    ).resolves.toMatchObject({ dueAt: '2026-12-14T03:30:00.000Z' });
  });

  it("refuses another user's job and an unknown job", async () => {
    const { reminderService, jobId } = await setup();
    await expect(reminderService.set(bob, jobId, { dueDate: '2026-12-20' })).rejects.toThrow(
      'Job not found',
    );
    const unknown: JobId = jobIdSchema.parse('0193f1a0-0000-7000-8000-0000000000ff');
    await expect(reminderService.clear(alice, unknown)).rejects.toThrow('Job not found');
  });

  it('refuses to replace a reminder that is being sent', async () => {
    const { reminderService, reminders, jobId } = await setup();
    const reminder = await reminderService.set(alice, jobId, { dueDate: '2026-12-20' });
    reminders.update(reminder.id, { status: 'sending' });
    await expect(reminderService.set(alice, jobId, { dueDate: '2026-12-21' })).rejects.toThrow(
      'being sent',
    );
  });

  it('keeps the reminder when queuing fails; the sweep queues it later', async () => {
    const { reminderService, reminders, jobId } = await setup();
    reminders.scheduler.failing = true;
    const reminder = await reminderService.set(alice, jobId, { dueDate: '2026-12-20' });
    expect(reminders.rows.get(reminder.id)?.status).toBe('pending');
  });

  it('cancels a reminder, and clearing twice is fine', async () => {
    const { reminderService, reminders, jobs, jobId } = await setup();
    const reminder = await reminderService.set(alice, jobId, { dueDate: '2026-12-20' });
    await reminderService.clear(alice, jobId);
    await reminderService.clear(alice, jobId);
    expect(reminders.rows.get(reminder.id)?.status).toBe('cancelled');
    expect(reminders.scheduler.calls.at(-1)).toEqual({
      kind: 'unschedule',
      id: reminder.id,
      dueAt: '2026-12-20T03:30:00.000Z',
    });
    expect((await jobs.get(alice, jobId)).reminder).toBeNull();
  });

  it('moves pending reminders to 9:00 in a new time zone', async () => {
    const { reminderService, reminders, jobId } = await setup();
    const reminder = await reminderService.set(alice, jobId, { dueDate: '2026-12-20' });
    await reminderService.changeTimeZone(alice, 'America/New_York');
    expect(reminders.rows.get(reminder.id)).toMatchObject({
      timeZone: 'America/New_York',
      dueAt: new Date('2026-12-20T14:00:00.000Z'),
    });
    expect(reminders.scheduler.calls.slice(-2)).toEqual([
      { kind: 'unschedule', id: reminder.id, dueAt: '2026-12-20T03:30:00.000Z' },
      { kind: 'schedule', id: reminder.id, dueAt: '2026-12-20T14:00:00.000Z' },
    ]);
  });

  it('lists sent reminders the extension has not shown, and marks them shown', async () => {
    const { reminderService, reminders, clock, jobId } = await setup();
    const reminder = await reminderService.set(alice, jobId, { dueDate: '2026-12-20' });
    reminders.update(reminder.id, { status: 'sent', sentAt: new Date('2026-12-20T03:30:00Z') });
    clock.advance(6 * 24 * 3600 * 1000);
    expect(await reminderService.notifications(alice)).toEqual({
      items: [
        {
          id: reminder.id,
          jobId,
          jobTitle: 'Backend Engineer',
          company: 'Acme',
          note: null,
          dueAt: '2026-12-20T03:30:00.000Z',
        },
      ],
    });
    expect(await reminderService.notifications(bob)).toEqual({ items: [] });
    await reminderService.markNotified(alice, reminder.id);
    expect(await reminderService.notifications(alice)).toEqual({ items: [] });
    await expect(reminderService.markNotified(bob, reminder.id)).rejects.toThrow(
      'Reminder not found',
    );
  });

  it('stops offering a notification after 7 days', async () => {
    const { reminderService, reminders, clock, jobId } = await setup();
    const reminder = await reminderService.set(alice, jobId, { dueDate: '2026-12-20' });
    reminders.update(reminder.id, { status: 'sent', sentAt: new Date('2026-12-20T03:30:00Z') });
    clock.advance(14 * 24 * 3600 * 1000);
    expect(await reminderService.notifications(alice)).toEqual({ items: [] });
  });
});
