import { PROFILE_LIMITS } from '@trackfill/shared';

import { messages } from '../../i18n/messages.ts';

const sizeFormat = new Intl.NumberFormat(undefined, {
  style: 'unit',
  unit: 'kilobyte',
  maximumFractionDigits: 0,
});

export function formatSize(bytes: number): string {
  return sizeFormat.format(Math.max(1, Math.round(bytes / 1024)));
}

/** A quick check before uploading; the server checks the bytes again. */
export function resumeProblem(file: File): string | null {
  const isPdf = file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf');
  if (!isPdf) return messages.profile.resume.notPdf;
  if (file.size > PROFILE_LIMITS.resumeBytes) return messages.profile.resume.tooBig;
  return null;
}
