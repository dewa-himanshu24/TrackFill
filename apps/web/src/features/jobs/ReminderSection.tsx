import { type Job, type Reminder, REMINDER_LIMITS } from '@trackfill/shared';
import { type SyntheticEvent, useId, useState } from 'react';

import { Button } from '../../components/Button.tsx';
import { formatLocalDate } from '../../i18n/format.ts';
import { messages } from '../../i18n/messages.ts';
import { ApiError } from '../../lib/api-client.ts';
import { useClearReminder, useSetReminder } from './queries.ts';

const inputClass =
  'mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus-visible:outline-2 focus-visible:outline-brand-700 aria-invalid:border-red-600';

/** Today in the browser's zone, as YYYY-MM-DD, for the date input's minimum. */
function today(now = new Date()): string {
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${String(now.getFullYear())}-${month}-${day}`;
}

function serverError(error: unknown): string {
  if (error instanceof ApiError) {
    const dateError = error.problem.errors?.find((item) => item.path === 'body.dueDate');
    if (dateError !== undefined) return dateError.message;
    if (error.status === 409) return error.problem.title;
  }
  return messages.reminder.failed;
}

function CurrentReminder({ jobId, reminder }: { jobId: string; reminder: Reminder }) {
  const clear = useClearReminder(jobId);
  const [failed, setFailed] = useState(false);
  return (
    <div className="mt-3 flex flex-wrap items-center gap-3 rounded-md bg-brand-50 p-3 text-sm text-brand-900">
      <p className="flex-1">
        {reminder.status === 'sending'
          ? messages.reminder.sending
          : messages.reminder.set(formatLocalDate(reminder.dueDate), reminder.timeZone)}
        {reminder.note === null ? null : (
          <span className="block text-brand-800">{reminder.note}</span>
        )}
      </p>
      {reminder.status === 'pending' ? (
        <Button
          variant="ghost"
          disabled={clear.isPending}
          onClick={() => {
            setFailed(false);
            clear.mutate(undefined, {
              onError: () => {
                setFailed(true);
              },
            });
          }}
        >
          {clear.isPending ? messages.reminder.removing : messages.reminder.remove}
        </Button>
      ) : null}
      {failed ? (
        <p role="alert" className="w-full text-red-700">
          {messages.reminder.removeFailed}
        </p>
      ) : null}
    </div>
  );
}

function submitLabel(pending: boolean, hasReminder: boolean): string {
  if (pending) return messages.reminder.saving;
  return hasReminder ? messages.reminder.update : messages.reminder.save;
}

interface FieldProps {
  readonly id: string;
  readonly value: string;
  readonly onChange: (value: string) => void;
}

function DateField({ id, value, onChange, error }: FieldProps & { error: string | undefined }) {
  return (
    <div>
      <label htmlFor={`${id}-date`} className="block text-sm font-medium text-slate-800">
        {messages.reminder.date}
      </label>
      <input
        id={`${id}-date`}
        type="date"
        min={today()}
        value={value}
        aria-invalid={error === undefined ? undefined : true}
        aria-describedby={error === undefined ? undefined : `${id}-error`}
        onChange={(event) => {
          onChange(event.target.value);
        }}
        className={inputClass}
      />
    </div>
  );
}

function NoteField({ id, value, onChange }: FieldProps) {
  return (
    <div>
      <label htmlFor={`${id}-note`} className="block text-sm font-medium text-slate-800">
        {messages.reminder.note}
      </label>
      <input
        id={`${id}-note`}
        type="text"
        maxLength={REMINDER_LIMITS.note}
        placeholder={messages.reminder.notePlaceholder}
        value={value}
        onChange={(event) => {
          onChange(event.target.value);
        }}
        className={inputClass}
      />
    </div>
  );
}

function ReminderForm({ job, id }: { job: Job; id: string }) {
  const set = useSetReminder(job.id);
  const [dueDate, setDueDate] = useState(job.reminder?.dueDate ?? '');
  const [note, setNote] = useState(job.reminder?.note ?? '');
  const [error, setError] = useState<string | undefined>();

  function submit(event: SyntheticEvent) {
    event.preventDefault();
    if (dueDate === '') {
      setError(messages.reminder.dateRequired);
      return;
    }
    setError(undefined);
    const trimmed = note.trim();
    set.mutate(
      { dueDate, note: trimmed === '' ? null : trimmed },
      {
        onError: (failure) => {
          setError(serverError(failure));
        },
      },
    );
  }

  return (
    <form noValidate onSubmit={submit} className="mt-3 grid gap-3 sm:grid-cols-[10rem_1fr]">
      <DateField
        id={id}
        value={dueDate}
        error={error}
        onChange={(value) => {
          setDueDate(value);
          setError(undefined);
        }}
      />
      <NoteField id={id} value={note} onChange={setNote} />
      {error === undefined ? null : (
        <p id={`${id}-error`} role="alert" className="text-sm text-red-700 sm:col-span-2">
          {error}
        </p>
      )}
      <div className="sm:col-span-2">
        <Button type="submit" variant="primary" disabled={set.isPending}>
          {submitLabel(set.isPending, job.reminder !== null)}
        </Button>
      </div>
    </form>
  );
}

/** The drawer's reminder: a date (sent at 9:00 in the user's zone) and an optional note. */
export function ReminderSection({ job }: { job: Job }) {
  const id = useId();
  // A new or removed reminder resets the form to it.
  const formKey = job.reminder === null ? 'none' : job.reminder.id;
  return (
    <section aria-labelledby={`${id}-heading`} className="mt-8">
      <h3 id={`${id}-heading`} className="text-sm font-semibold text-slate-800">
        {messages.reminder.heading}
      </h3>
      <p className="mt-1 text-sm text-slate-600">{messages.reminder.lead}</p>
      {job.reminder === null ? null : <CurrentReminder jobId={job.id} reminder={job.reminder} />}
      <ReminderForm key={formKey} job={job} id={id} />
    </section>
  );
}
