import type { JobFields } from '@trackfill/parsers';
import {
  type CreateJobInput,
  createJobInputSchema,
  type JobSource,
  type JobStage,
} from '@trackfill/shared';

/** A job from parsed or edited fields; undefined when title or company is missing or invalid. */
export function toCreateJobInput(
  fields: JobFields,
  source: JobSource,
  stage: JobStage = 'saved',
): CreateJobInput | undefined {
  const blankToNull = (value: string | undefined) =>
    value === undefined || value.trim() === '' ? null : value;
  const parsed = createJobInputSchema.safeParse({
    title: fields.title ?? '',
    company: fields.company ?? '',
    url: blankToNull(fields.url),
    source,
    location: blankToNull(fields.location),
    salaryText: blankToNull(fields.salaryText),
    expText: blankToNull(fields.expText),
    description: blankToNull(fields.description),
    stage,
  });
  return parsed.success ? parsed.data : undefined;
}
