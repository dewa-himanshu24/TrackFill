import type { JobStage } from '@trackfill/shared';

import { messages } from '../../i18n/messages.ts';
import { STAGE_DOT } from './stage-colors.ts';

export function StageBadge({ stage }: { stage: JobStage }) {
  return (
    <span className="inline-flex items-center gap-1.5 text-sm text-slate-700">
      <span aria-hidden="true" className={`size-2 rounded-full ${STAGE_DOT[stage]}`} />
      {messages.stages[stage]}
    </span>
  );
}
