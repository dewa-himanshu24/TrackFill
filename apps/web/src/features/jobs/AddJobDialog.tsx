import { PLAN_LIMITS, PROBLEM_TYPES } from '@trackfill/shared';
import { Link } from '@tanstack/react-router';
import { useState } from 'react';

import { Button } from '../../components/Button.tsx';
import { Dialog } from '../../components/Dialog.tsx';
import { useToasts } from '../../components/toast-context.ts';
import { messages } from '../../i18n/messages.ts';
import { ApiError } from '../../lib/api-client.ts';
import {
  emptyJobForm,
  type JobFormErrors,
  type JobFormValues,
  toJobPayload,
  validateJobForm,
} from './job-form-model.ts';
import { Field } from './JobForm.tsx';
import { useCreateJob } from './queries.ts';

const isPlanLimit = (error: unknown) =>
  error instanceof ApiError && error.problem.type === PROBLEM_TYPES.planLimit;

function PlanLimitNotice() {
  return (
    <div
      role="alert"
      className="rounded-md border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900"
    >
      <p>{messages.billing.limitReached(PLAN_LIMITS.free.activeJobs ?? 0)}</p>
      <Link to="/billing" className="mt-1 inline-block font-medium underline">
        {messages.billing.upgrade}
      </Link>
    </div>
  );
}

export function AddJobDialog({
  open,
  onClose,
  onCreated,
}: {
  open: boolean;
  onClose: () => void;
  onCreated: (jobId: string, duplicate: boolean) => void;
}) {
  const [values, setValues] = useState<JobFormValues>(emptyJobForm);
  const [errors, setErrors] = useState<JobFormErrors>({});
  const create = useCreateJob();
  const toasts = useToasts();

  const close = () => {
    setValues(emptyJobForm);
    setErrors({});
    onClose();
  };

  function onSubmit(event: { preventDefault(): void }) {
    event.preventDefault();
    const found = validateJobForm(values);
    setErrors(found);
    if (Object.keys(found).length > 0) return;
    const { title, company, url, location } = toJobPayload(values);
    create.mutate(
      { title, company, url, location },
      {
        onSuccess: ({ job, duplicate }) => {
          if (duplicate) toasts.show(messages.addJob.duplicate);
          setValues(emptyJobForm);
          onCreated(job.id, duplicate);
        },
        onError: (error) => {
          // The free limit is shown in the dialog, with a way to upgrade (ADR 0020).
          if (!isPlanLimit(error)) toasts.show(messages.addJob.failed, 'error');
        },
      },
    );
  }

  const onChange = (name: keyof JobFormValues, value: string) => {
    setValues((current) => ({ ...current, [name]: value }));
  };
  const shared = { values, errors, onChange };
  return (
    <Dialog open={open} title={messages.addJob.title} onClose={close}>
      <form onSubmit={onSubmit} noValidate className="space-y-4">
        <Field name="title" required {...shared} />
        <Field name="company" required {...shared} />
        <Field name="url" {...shared} />
        <Field name="location" {...shared} />
        {isPlanLimit(create.error) ? <PlanLimitNotice /> : null}
        <div className="flex justify-end gap-2">
          <Button onClick={close}>{messages.job.cancel}</Button>
          <Button type="submit" variant="primary" disabled={create.isPending}>
            {create.isPending ? messages.addJob.submitting : messages.addJob.submit}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
