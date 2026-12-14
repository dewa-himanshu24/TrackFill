import type { Job } from '@trackfill/shared';
import { useState } from 'react';

import { messages } from '../lib/messages.ts';
import { useServices } from './services.ts';
import { Button, Notice } from './ui.tsx';

/** A saved (or already saved) job, with "Mark as applied" while it is still in Saved. */
export function JobResult({ job, message }: { job: Job; message: string }) {
  const services = useServices();
  const [state, setState] = useState<'idle' | 'marking' | 'applied' | 'failed'>('idle');
  return (
    <div className="space-y-2">
      <Notice tone="success">{message}</Notice>
      {state === 'applied' ? <Notice tone="success">{messages.saved.applied}</Notice> : null}
      {state === 'failed' ? <Notice tone="error">{messages.errors.failed}</Notice> : null}
      <div className="flex flex-wrap gap-2">
        {job.stage === 'saved' && state !== 'applied' ? (
          <Button
            variant="primary"
            disabled={state === 'marking'}
            onClick={() => {
              setState('marking');
              services.api.markApplied(job.id).then(
                () => {
                  setState('applied');
                },
                () => {
                  setState('failed');
                },
              );
            }}
          >
            {state === 'marking' ? messages.saved.marking : messages.saved.markApplied}
          </Button>
        ) : null}
        <Button onClick={() => void services.openTab(`${services.webOrigin}/jobs?job=${job.id}`)}>
          {messages.saved.open}
        </Button>
      </div>
    </div>
  );
}
