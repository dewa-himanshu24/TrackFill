import type { JobStage } from '@trackfill/shared';

export const STAGE_DOT: Record<JobStage, string> = {
  saved: 'bg-slate-400',
  applied: 'bg-sky-600',
  assessment: 'bg-amber-500',
  interview: 'bg-violet-600',
  offer: 'bg-emerald-600',
  rejected: 'bg-rose-600',
  archived: 'bg-slate-300',
};
