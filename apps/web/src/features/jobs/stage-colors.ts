import type { JobStage } from '@trackfill/shared';

/** The lanyard colour of each stage (tokens in styles.css); the one colour legend for the app. */
export const STAGE_DOT: Record<JobStage, string> = {
  saved: 'bg-stage-saved',
  applied: 'bg-stage-applied',
  assessment: 'bg-stage-assessment',
  interview: 'bg-stage-interview',
  offer: 'bg-stage-offer',
  rejected: 'bg-stage-rejected',
  archived: 'bg-stage-archived',
};
