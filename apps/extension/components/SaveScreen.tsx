import type { Job } from '@trackfill/shared';
import { useCallback, useEffect, useState } from 'react';

import { ApiError, isPlanLimit, NotConnectedError } from '../lib/errors.ts';
import { toCreateJobInput } from '../lib/job-input.ts';
import { jobStatus, messages } from '../lib/messages.ts';
import { saveOrQueue } from '../lib/queue.ts';
import { queueItem } from '../lib/storage.ts';
import { type Draft, draftFromRead } from './draft.ts';
import { JobForm } from './JobForm.tsx';
import { JobResult } from './JobResult.tsx';
import { useServices } from './services.ts';
import { Button, Loading, Notice } from './ui.tsx';

type Phase =
  | { readonly name: 'idle' }
  | { readonly name: 'reading' }
  | { readonly name: 'no-access'; readonly origin: string }
  | { readonly name: 'form'; readonly draft: Draft; readonly similar?: Job | undefined }
  | { readonly name: 'exact'; readonly job: Job }
  | { readonly name: 'saved'; readonly job: Job }
  | { readonly name: 'queued' };

function saveError(error: unknown): string {
  if (error instanceof NotConnectedError) return messages.errors.notConnected;
  if (error instanceof ApiError && error.status === 400) return messages.save.invalid;
  if (isPlanLimit(error)) return messages.save.planLimit;
  return messages.errors.failed;
}

/** Reads the page, checks for duplicates and saves (PROMPT.md §3.3). */
function useSaveFlow(readOnOpen: boolean) {
  const services = useServices();
  const [phase, setPhase] = useState<Phase>(readOnOpen ? { name: 'reading' } : { name: 'idle' });
  const [error, setError] = useState<string | undefined>();

  const read = useCallback(async () => {
    setError(undefined);
    setPhase({ name: 'reading' });
    const page = await services.readPage();
    if (page.kind === 'no-access') {
      setPhase({ name: 'no-access', origin: page.origin });
      return;
    }
    const draft = draftFromRead(page);
    const { url, company, title } = draft.fields;
    const match = await services.api
      .lookup({ url: url || undefined, company: company || undefined, title: title || undefined })
      .then((result) => result.match)
      .catch(() => null); // Offline or signed out: the save itself will say so.
    if (match?.kind === 'url') setPhase({ name: 'exact', job: match.job });
    else setPhase({ name: 'form', draft, similar: match?.job });
  }, [services]);

  async function save(draft: Draft) {
    const input = toCreateJobInput(draft.fields, draft.source);
    if (input === undefined) {
      setError(messages.save.invalid);
      return;
    }
    setError(undefined);
    try {
      const outcome = await saveOrQueue(services.api, queueItem, input);
      if (outcome.status === 'queued') setPhase({ name: 'queued' });
      else if (outcome.result.duplicate) setPhase({ name: 'exact', job: outcome.result.job });
      else setPhase({ name: 'saved', job: outcome.result.job });
    } catch (caught) {
      setError(saveError(caught));
    }
  }

  return { phase, error, read, save };
}

function FormPhase({
  phase,
  onSubmit,
}: {
  phase: Extract<Phase, { name: 'form' }>;
  onSubmit: (draft: Draft) => Promise<void>;
}) {
  const { similar, draft } = phase;
  return (
    <>
      {similar === undefined ? null : (
        <Notice tone="warning">
          {messages.duplicate.similar(similar.title, similar.company, jobStatus(similar))}
        </Notice>
      )}
      {draft.note === undefined ? null : (
        <Notice tone="info">
          {draft.note === 'missing' ? messages.save.missing : messages.save.unreadable}
        </Notice>
      )}
      <JobForm
        draft={draft}
        submitLabel={similar === undefined ? messages.save.save : messages.save.saveAnyway}
        onSubmit={onSubmit}
      />
    </>
  );
}

function NoAccess({ origin, onGranted }: { origin: string; onGranted: () => Promise<void> }) {
  const services = useServices();
  return (
    <div className="space-y-2">
      <Notice tone="info">{messages.save.noAccess}</Notice>
      <Button
        variant="primary"
        onClick={() =>
          void services.allowSite(origin).then((granted) => (granted ? onGranted() : undefined))
        }
      >
        {messages.save.allowSite}
      </Button>
    </div>
  );
}

function PhaseView({ flow }: { flow: ReturnType<typeof useSaveFlow> }) {
  const { phase, read, save } = flow;
  switch (phase.name) {
    case 'idle':
      return (
        <Button variant="primary" onClick={() => void read()}>
          {messages.save.readPage}
        </Button>
      );
    case 'reading':
      return <Loading label={messages.save.reading} />;
    case 'no-access':
      return <NoAccess origin={phase.origin} onGranted={read} />;
    case 'form':
      return <FormPhase phase={phase} onSubmit={save} />;
    case 'exact':
      return <JobResult job={phase.job} message={messages.duplicate.exact(jobStatus(phase.job))} />;
    case 'saved':
      return <JobResult job={phase.job} message={messages.saved.done} />;
    case 'queued':
      return <Notice tone="info">{messages.saved.queued}</Notice>;
  }
}

function OpenBilling() {
  const services = useServices();
  return (
    <Button variant="ghost" onClick={() => void services.openTab(`${services.webOrigin}/billing`)}>
      {messages.save.openBilling}
    </Button>
  );
}

export function SaveScreen({ readOnOpen }: { readOnOpen: boolean }) {
  const flow = useSaveFlow(readOnOpen);
  const { read, error } = flow;

  useEffect(() => {
    if (readOnOpen) void read();
  }, [read, readOnOpen]);

  return (
    <section aria-labelledby="save-title" className="space-y-3">
      <h2 id="save-title" className="text-base font-semibold">
        {messages.save.heading}
      </h2>
      {error === undefined ? null : <Notice tone="error">{error}</Notice>}
      {error === messages.save.planLimit ? <OpenBilling /> : null}
      <PhaseView flow={flow} />
    </section>
  );
}
