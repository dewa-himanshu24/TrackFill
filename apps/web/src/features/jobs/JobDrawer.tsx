import { useQuery } from '@tanstack/react-query';
import { type Job, type JobEvent, JOB_STAGES, type JobStage } from '@trackfill/shared';
import { Link } from '@tanstack/react-router';
import { useId, useState } from 'react';

import { Button } from '../../components/Button.tsx';
import { Dialog } from '../../components/Dialog.tsx';
import { ErrorState, LoadingState } from '../../components/states.tsx';
import { useToasts } from '../../components/toast-context.ts';
import { formatDateTime } from '../../i18n/format.ts';
import { messages } from '../../i18n/messages.ts';
import { useApi } from '../../lib/api-context.ts';
import { ApiError } from '../../lib/api-client.ts';
import {
  formValuesFromJob,
  type JobFormErrors,
  type JobFormValues,
  toJobPayload,
  validateJobForm,
} from './job-form-model.ts';
import { Field } from './JobForm.tsx';
import { jobEventsQuery, jobQuery, useDeleteJob, useMoveJob, useUpdateJob } from './queries.ts';
import { ReminderSection } from './ReminderSection.tsx';

function describeEvent(event: JobEvent): string {
  switch (event.type) {
    case 'created':
      return messages.job.events.created(messages.stages[event.payload.stage]);
    case 'stage-changed':
      return messages.job.events.stageChanged(
        messages.stages[event.payload.from],
        messages.stages[event.payload.to],
      );
    case 'edited':
      return messages.job.events.edited(
        event.payload.fields
          .map((field) =>
            Object.hasOwn(messages.job.fields, field)
              ? messages.job.fields[field as keyof typeof messages.job.fields]
              : field,
          )
          .join(', ')
          .toLowerCase(),
      );
    case 'reminder-sent':
      return messages.job.events.reminderSent(event.payload.emailed);
  }
}

function Timeline({ jobId }: { jobId: string }) {
  const api = useApi();
  const events = useQuery(jobEventsQuery(api, jobId));
  return (
    <section aria-labelledby="timeline-heading" className="mt-8">
      <h3 id="timeline-heading" className="text-sm font-semibold text-slate-800">
        {messages.job.timeline}
      </h3>
      {events.isPending ? <LoadingState /> : null}
      {events.isError ? <ErrorState onRetry={() => void events.refetch()} /> : null}
      {events.data?.length === 0 ? (
        <p className="mt-2 text-sm text-slate-600">{messages.job.timelineEmpty}</p>
      ) : null}
      <ol className="mt-2 space-y-2">
        {events.data?.map((event) => (
          <li key={event.id} className="border-l-2 border-slate-200 pl-3 text-sm">
            <p className="text-slate-800">{describeEvent(event)}</p>
            <p className="text-xs text-slate-500">
              <time dateTime={event.createdAt}>{formatDateTime(event.createdAt)}</time>
            </p>
          </li>
        ))}
      </ol>
    </section>
  );
}

function StageSelect({ job }: { job: Job }) {
  const id = useId();
  const toasts = useToasts();
  const move = useMoveJob({
    onError: () => {
      toasts.show(messages.board.moveFailed(job.title), 'error');
    },
  });
  return (
    <div>
      <label htmlFor={id} className="block text-sm font-medium text-slate-800">
        {messages.job.stage}
      </label>
      <select
        id={id}
        value={job.stage}
        onChange={(event) => {
          move.mutate({ id: job.id, stage: event.target.value as JobStage, afterId: null });
        }}
        className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus-visible:outline-2 focus-visible:outline-brand-700"
      >
        {(job.readOnly
          ? JOB_STAGES.filter((stage) => stage === job.stage || stage === 'archived')
          : JOB_STAGES
        ).map((stage) => (
          <option key={stage} value={stage}>
            {messages.stages[stage]}
          </option>
        ))}
      </select>
    </div>
  );
}

function SaveRow({ pending, status }: { pending: boolean; status: 'idle' | 'saved' | 'failed' }) {
  return (
    <div className="flex items-center gap-3">
      <Button type="submit" variant="primary" disabled={pending}>
        {pending ? messages.job.saving : messages.job.save}
      </Button>
      <p role="status" className="text-sm text-slate-600">
        {status === 'saved' ? messages.job.saved : null}
        {status === 'failed' ? (
          <span className="text-red-700">{messages.job.saveFailed}</span>
        ) : null}
      </p>
    </div>
  );
}

function DetailsForm({ job }: { job: Job }) {
  const [values, setValues] = useState<JobFormValues>(() => formValuesFromJob(job));
  const [errors, setErrors] = useState<JobFormErrors>({});
  const [status, setStatus] = useState<'idle' | 'saved' | 'failed'>('idle');
  const update = useUpdateJob(job.id);

  function onChange(name: keyof JobFormValues, value: string) {
    setValues((current) => ({ ...current, [name]: value }));
    setStatus('idle');
  }

  function onSubmit(event: { preventDefault(): void }) {
    event.preventDefault();
    const found = validateJobForm(values);
    setErrors(found);
    if (Object.keys(found).length > 0) return;
    update.mutate(toJobPayload(values), {
      onSuccess: () => {
        setStatus('saved');
      },
      onError: (error) => {
        setStatus('failed');
        if (error instanceof ApiError && error.problem.errors !== undefined) {
          setErrors(
            Object.fromEntries(
              error.problem.errors.map((item) => [item.path.replace('body.', ''), item.message]),
            ),
          );
        }
      },
    });
  }

  const shared = { values, errors, onChange };
  return (
    <form
      onSubmit={onSubmit}
      noValidate
      className="mt-6 space-y-4"
      aria-label={messages.job.details}
    >
      <fieldset disabled={job.readOnly} className="space-y-4">
        <Field name="title" required {...shared} />
        <Field name="company" required {...shared} />
        <Field name="url" {...shared} />
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <Field name="location" {...shared} />
          <Field name="salaryText" {...shared} />
          <Field name="expText" {...shared} />
        </div>
        <Field name="notes" multiline {...shared} />
        <Field name="description" multiline {...shared} />
      </fieldset>
      {job.readOnly ? null : <SaveRow pending={update.isPending} status={status} />}
    </form>
  );
}

function DeleteJob({ job, onDeleted }: { job: Job; onDeleted: () => void }) {
  const [confirming, setConfirming] = useState(false);
  const remove = useDeleteJob(job.id);
  const toasts = useToasts();
  if (!confirming) {
    return (
      <Button
        variant="ghost"
        className="mt-8 text-red-700"
        onClick={() => {
          setConfirming(true);
        }}
      >
        {messages.job.delete}
      </Button>
    );
  }
  return (
    <div
      role="alertdialog"
      aria-label={messages.job.delete}
      className="mt-8 rounded-md border border-red-200 bg-red-50 p-4"
    >
      <p className="text-sm text-red-900">{messages.job.confirmDelete}</p>
      <div className="mt-3 flex gap-2">
        <Button
          variant="danger"
          disabled={remove.isPending}
          onClick={() => {
            onDeleted();
            remove.mutate(undefined, {
              onError: () => {
                toasts.show(messages.job.deleteFailed, 'error');
              },
            });
          }}
        >
          {messages.job.confirm}
        </Button>
        <Button
          onClick={() => {
            setConfirming(false);
          }}
        >
          {messages.job.cancel}
        </Button>
      </div>
    </div>
  );
}

/** Over the free limit after a downgrade (ADR 0020): only archive and delete work. */
function ReadOnlyNotice() {
  return (
    <div
      role="note"
      className="mt-4 rounded-md border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900"
    >
      <p>{messages.billing.readOnlyJob}</p>
      <Link to="/billing" className="mt-1 inline-block font-medium underline">
        {messages.billing.upgrade}
      </Link>
    </div>
  );
}

function JobDetails({ job, onClose }: { job: Job; onClose: () => void }) {
  return (
    <>
      <p className="text-sm text-slate-600">{job.company}</p>
      {job.url === null ? null : (
        <a
          href={job.url}
          target="_blank"
          rel="noopener noreferrer"
          className="mt-1 inline-block text-sm text-brand-800 underline"
        >
          {messages.job.openPosting}
        </a>
      )}
      {job.readOnly ? <ReadOnlyNotice /> : null}
      <div className="mt-4">
        <StageSelect job={job} />
      </div>
      {job.readOnly ? null : <ReminderSection key={`reminder-${job.id}`} job={job} />}
      <DetailsForm key={job.id} job={job} />
      <Timeline jobId={job.id} />
      <DeleteJob job={job} onDeleted={onClose} />
    </>
  );
}

export function JobDrawer({ jobId, onClose }: { jobId: string | undefined; onClose: () => void }) {
  const api = useApi();
  const job = useQuery({ ...jobQuery(api, jobId ?? ''), enabled: jobId !== undefined });
  const title = job.data?.title ?? messages.job.details;

  return (
    <Dialog open={jobId !== undefined} title={title} onClose={onClose} side>
      {job.isPending ? <LoadingState /> : null}
      {job.isError ? (
        job.error instanceof ApiError && job.error.status === 404 ? (
          <p className="text-sm text-slate-700">{messages.job.notFound}</p>
        ) : (
          <ErrorState onRetry={() => void job.refetch()} />
        )
      ) : null}
      {job.data === undefined ? null : <JobDetails job={job.data} onClose={onClose} />}
    </Dialog>
  );
}
