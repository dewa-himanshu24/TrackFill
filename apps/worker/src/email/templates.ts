/** Email templates: plain functions returning text and escaped HTML (ADR 0018). */
import type { EmailMessage } from './sender.ts';

const ESCAPES: Readonly<Record<string, string>> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
};

export function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/gu, (character) => ESCAPES[character] ?? character);
}

export interface ReminderEmailInput {
  readonly to: string;
  readonly name: string;
  readonly jobTitle: string;
  readonly company: string;
  readonly note: string | null;
  /** The local date the reminder was set for, YYYY-MM-DD. */
  readonly dueDate: string;
  readonly jobUrl: string;
  readonly settingsUrl: string;
}

function readableDate(dueDate: string): string {
  return new Intl.DateTimeFormat('en-IN', { dateStyle: 'long', timeZone: 'UTC' }).format(
    new Date(`${dueDate}T00:00:00Z`),
  );
}

function firstName(name: string): string {
  return name.trim().split(/\s+/u)[0] ?? '';
}

export function reminderEmail(input: ReminderEmailInput): EmailMessage {
  const role = `${input.jobTitle} at ${input.company}`;
  const greeting = firstName(input.name) === '' ? 'Hi,' : `Hi ${firstName(input.name)},`;
  const date = readableDate(input.dueDate);
  const text = [
    greeting,
    '',
    `You asked TrackFill to remind you today (${date}) to follow up on ${role}.`,
    ...(input.note === null ? [] : ['', `Your note: ${input.note}`]),
    '',
    `Open the job: ${input.jobUrl}`,
    '',
    `To stop reminder emails, turn off "Email me reminders" on your Profile page: ${input.settingsUrl}`,
  ].join('\n');

  const html = [
    `<p>${escapeHtml(greeting)}</p>`,
    `<p>You asked TrackFill to remind you today (${escapeHtml(date)}) to follow up on <strong>${escapeHtml(role)}</strong>.</p>`,
    input.note === null ? '' : `<p>Your note: ${escapeHtml(input.note)}</p>`,
    `<p><a href="${escapeHtml(input.jobUrl)}">Open the job in TrackFill</a></p>`,
    `<p style="color:#64748b;font-size:12px">To stop reminder emails, turn off "Email me reminders" on your <a href="${escapeHtml(input.settingsUrl)}">Profile page</a>.</p>`,
  ]
    .filter((line) => line !== '')
    .join('\n');

  return { to: input.to, subject: `Follow up: ${role}`, text, html };
}
