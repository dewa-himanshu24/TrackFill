import type { ResumeInfo } from '@trackfill/shared';
import { useId, useRef } from 'react';

import { Button } from '../../components/Button.tsx';
import { useToasts } from '../../components/toast-context.ts';
import { formatDate } from '../../i18n/format.ts';
import { messages } from '../../i18n/messages.ts';
import { useApi } from '../../lib/api-context.ts';
import { useDeleteResume, useUploadResume } from './queries.ts';
import { formatSize, resumeProblem } from './resume-model.ts';

const text = messages.profile.resume;

function useResumeActions() {
  const api = useApi();
  const toasts = useToasts();
  const upload = useUploadResume();
  const remove = useDeleteResume();
  const report = (success: string) => ({
    onSuccess: () => {
      toasts.show(success);
    },
    onError: () => {
      toasts.show(text.failed, 'error');
    },
  });
  return {
    uploading: upload.isPending,
    removing: remove.isPending,
    choose(file: File | undefined) {
      if (file === undefined) return;
      const problem = resumeProblem(file);
      if (problem === null) upload.mutate(file, report(text.uploaded));
      else toasts.show(problem, 'error');
    },
    remove() {
      remove.mutate(undefined, report(text.removed));
    },
    async download() {
      window.location.assign((await api.resumeLink()).url);
    },
  };
}

function statusText(resume: ResumeInfo | null, uploading: boolean): string {
  if (uploading) return text.uploading;
  if (resume === null) return text.none;
  return text.current(resume.fileName, formatSize(resume.sizeBytes), formatDate(resume.uploadedAt));
}

export function ResumeCard({ resume }: { resume: ResumeInfo | null }) {
  const actions = useResumeActions();
  const input = useRef<HTMLInputElement>(null);
  const headingId = useId();
  return (
    <section aria-labelledby={headingId} className="rounded-lg border border-slate-200 p-4">
      <h2 id={headingId} className="text-base font-semibold text-slate-900">
        {messages.profile.sections.resume}
      </h2>
      <p className="mt-2 text-sm text-slate-600" aria-live="polite">
        {statusText(resume, actions.uploading)}
      </p>
      <input
        ref={input}
        type="file"
        accept="application/pdf,.pdf"
        className="sr-only"
        tabIndex={-1}
        aria-label={text.choose}
        onChange={(event) => {
          actions.choose(event.target.files?.[0]);
          event.target.value = '';
        }}
      />
      <div className="mt-3 flex flex-wrap gap-2">
        <Button disabled={actions.uploading} onClick={() => input.current?.click()}>
          {resume === null ? text.choose : text.replace}
        </Button>
        {resume === null ? null : (
          <>
            <Button onClick={() => void actions.download()}>{text.download}</Button>
            <Button
              variant="ghost"
              disabled={actions.removing}
              onClick={() => {
                actions.remove();
              }}
            >
              {text.remove}
            </Button>
          </>
        )}
      </div>
    </section>
  );
}
