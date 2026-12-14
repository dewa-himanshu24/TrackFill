import type { Job } from '@trackfill/shared';

import { messages } from '../../i18n/messages.ts';

export type JobFormValues = Record<
  'title' | 'company' | 'url' | 'location' | 'salaryText' | 'expText' | 'description' | 'notes',
  string
>;
export type JobFormErrors = Partial<Record<keyof JobFormValues, string>>;

export const emptyJobForm: JobFormValues = {
  title: '',
  company: '',
  url: '',
  location: '',
  salaryText: '',
  expText: '',
  description: '',
  notes: '',
};

export function formValuesFromJob(job: Job): JobFormValues {
  return {
    title: job.title,
    company: job.company,
    url: job.url ?? '',
    location: job.location ?? '',
    salaryText: job.salaryText ?? '',
    expText: job.expText ?? '',
    description: job.description ?? '',
    notes: job.notes ?? '',
  };
}

/** Checks the form the way the API will, so most mistakes show before a request. */
export function validateJobForm(values: JobFormValues): JobFormErrors {
  const errors: JobFormErrors = {};
  if (values.title.trim() === '') errors.title = messages.common.required;
  if (values.company.trim() === '') errors.company = messages.common.required;
  if (values.url.trim() !== '') {
    try {
      const url = new URL(values.url.trim());
      if (url.protocol !== 'https:' && url.protocol !== 'http:')
        errors.url = messages.common.invalidUrl;
    } catch {
      errors.url = messages.common.invalidUrl;
    }
  }
  return errors;
}

/** Form values as an API payload: trimmed, with empty optional fields as null. */
export function toJobPayload(values: JobFormValues) {
  const optional = (value: string) => (value.trim() === '' ? null : value.trim());
  return {
    title: values.title.trim(),
    company: values.company.trim(),
    url: optional(values.url),
    location: optional(values.location),
    salaryText: optional(values.salaryText),
    expText: optional(values.expText),
    description: optional(values.description),
    notes: optional(values.notes),
  };
}
