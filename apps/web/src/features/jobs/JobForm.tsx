import { JOB_LIMITS } from '@trackfill/shared';
import { useId } from 'react';

import { messages } from '../../i18n/messages.ts';
import type { JobFormErrors, JobFormValues } from './job-form-model.ts';

const LIMITS: Record<keyof JobFormValues, number> = {
  title: JOB_LIMITS.title,
  company: JOB_LIMITS.company,
  url: JOB_LIMITS.url,
  location: JOB_LIMITS.location,
  salaryText: JOB_LIMITS.salaryText,
  expText: JOB_LIMITS.expText,
  description: JOB_LIMITS.description,
  notes: JOB_LIMITS.notes,
};

export function Field({
  name,
  values,
  errors,
  onChange,
  multiline = false,
  required = false,
}: {
  name: keyof JobFormValues;
  values: JobFormValues;
  errors: JobFormErrors;
  onChange: (name: keyof JobFormValues, value: string) => void;
  multiline?: boolean;
  required?: boolean;
}) {
  const id = useId();
  const errorId = `${id}-error`;
  const error = errors[name];
  const common = {
    id,
    name,
    value: values[name],
    maxLength: LIMITS[name],
    required,
    'aria-invalid': error === undefined ? undefined : true,
    'aria-describedby': error === undefined ? undefined : errorId,
    className:
      'mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus-visible:outline-2 focus-visible:outline-brand-700 aria-invalid:border-red-600',
  };
  return (
    <div>
      <label htmlFor={id} className="block text-sm font-medium text-slate-800">
        {messages.job.fields[name]}
        {required ? <span aria-hidden="true"> *</span> : null}
      </label>
      {multiline ? (
        <textarea
          {...common}
          rows={name === 'notes' ? 4 : 6}
          onChange={(event) => {
            onChange(name, event.target.value);
          }}
        />
      ) : (
        <input
          {...common}
          type={name === 'url' ? 'url' : 'text'}
          onChange={(event) => {
            onChange(name, event.target.value);
          }}
        />
      )}
      {error === undefined ? null : (
        <p id={errorId} className="mt-1 text-sm text-red-700">
          {error}
        </p>
      )}
    </div>
  );
}
