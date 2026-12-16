import type { CurrentUser } from '@trackfill/shared';
import { useId } from 'react';

import { useToasts } from '../../components/toast-context.ts';
import { messages } from '../../i18n/messages.ts';
import { useUpdateMe } from '../auth/queries.ts';
import { timeZoneOptions } from './time-zones.ts';

const text = messages.account;

function useReport() {
  const toasts = useToasts();
  return {
    onSuccess: () => {
      toasts.show(text.saved);
    },
    onError: () => {
      toasts.show(text.failed, 'error');
    },
  };
}

/** Reminder settings: the time zone reminders arrive in, and whether they are emailed. */
export function AccountCard({ user }: { user: CurrentUser }) {
  const id = useId();
  const update = useUpdateMe();
  const report = useReport();

  return (
    <section
      aria-labelledby={`${id}-heading`}
      className="rounded-lg border border-slate-200 bg-white p-4"
    >
      <h2 id={`${id}-heading`} className="text-lg font-semibold">
        {text.heading}
      </h2>
      <p className="mt-1 text-sm text-slate-600">{text.lead}</p>
      <label htmlFor={`${id}-zone`} className="mt-4 block text-sm font-medium text-slate-800">
        {text.timeZone}
      </label>
      <select
        id={`${id}-zone`}
        value={user.timezone}
        disabled={update.isPending}
        onChange={(event) => {
          update.mutate({ timezone: event.target.value, timezoneSource: 'user' }, report);
        }}
        className="mt-1 w-full max-w-sm rounded-md border border-slate-300 px-3 py-2 text-sm focus-visible:outline-2 focus-visible:outline-brand-700"
      >
        {timeZoneOptions(user.timezone).map((zone) => (
          <option key={zone} value={zone}>
            {zone.replaceAll('_', ' ')}
          </option>
        ))}
      </select>
      <div className="mt-4 flex items-start gap-2">
        <input
          id={`${id}-emails`}
          type="checkbox"
          checked={user.reminderEmails}
          disabled={update.isPending}
          aria-describedby={`${id}-emails-hint`}
          onChange={(event) => {
            update.mutate({ reminderEmails: event.target.checked }, report);
          }}
          className="mt-1 size-4 accent-brand-700"
        />
        <div>
          <label htmlFor={`${id}-emails`} className="text-sm font-medium text-slate-800">
            {text.emails}
          </label>
          <p id={`${id}-emails-hint`} className="text-sm text-slate-600">
            {text.emailsHint}
          </p>
        </div>
      </div>
    </section>
  );
}
