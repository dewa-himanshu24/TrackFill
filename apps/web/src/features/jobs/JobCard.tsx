import { useSortable } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { Link } from '@tanstack/react-router';
import type { Job } from '@trackfill/shared';
import { memo, type ReactNode } from 'react';

import { formatLocalDate, formatRelativeDay } from '../../i18n/format.ts';
import { messages } from '../../i18n/messages.ts';
import { STAGE_DOT } from './stage-colors.ts';

/** Muted inks for company monograms; each keeps white text above 4.5:1. */
const MONOGRAM_INKS = [
  'bg-[#3b4a6b]',
  'bg-[#0e7490]',
  'bg-[#9a3412]',
  'bg-[#065f46]',
  'bg-[#4338ca]',
  'bg-[#6d28d9]',
  'bg-[#7c2d12]',
  'bg-[#334155]',
] as const;

/** The same company always gets the same ink, so passes from one company read as a set. */
function monogramInk(company: string): string {
  let hash = 0;
  for (const char of company.toLowerCase()) hash = (hash * 31 + char.charCodeAt(0)) % 9973;
  return MONOGRAM_INKS[hash % MONOGRAM_INKS.length] ?? MONOGRAM_INKS[0];
}

function PassMeta({ job }: { job: Job }) {
  const when =
    job.appliedAt === null
      ? messages.board.savedOn(formatRelativeDay(job.createdAt))
      : messages.board.appliedOn(formatRelativeDay(job.appliedAt));
  let note = <span className="truncate">{messages.sources[job.source]}</span>;
  if (job.readOnly) {
    note = (
      <span className="flex items-center gap-1 font-medium text-amber-800">
        <LockIcon />
        {messages.billing.readOnlyCard}
      </span>
    );
  } else if (job.reminder !== null) {
    note = (
      <span className="truncate font-medium text-amber-800">
        {messages.reminder.onCard(formatLocalDate(job.reminder.dueDate))}
      </span>
    );
  }
  return (
    <p className="flex items-center justify-between gap-2 border-t border-dashed border-tear px-3 py-2 text-xs text-slate-600 tabular-nums">
      {note}
      <span className="shrink-0">{when}</span>
    </p>
  );
}

/**
 * The pass itself: a lanyard band in the stage colour, a company monogram, the role and the meta
 * row. Memoized so dragging one card does not re-render 500 others' content.
 */
export const JobCardContent = memo(function JobCardContent({
  job,
  handle,
}: {
  job: Job;
  handle?: ReactNode;
}) {
  const band = job.stage === 'offer' ? 'h-3' : 'h-2';
  return (
    <>
      <div aria-hidden="true" className={`relative ${band} ${STAGE_DOT[job.stage]}`}>
        <span className="absolute top-0.5 left-1/2 h-1 w-6 -translate-x-1/2 rounded-full bg-ground" />
      </div>
      <div className="flex gap-3 px-3 pt-3 pb-2.5">
        <span
          aria-hidden="true"
          className={`grid size-10 shrink-0 place-items-center rounded-md text-sm font-bold text-white ${monogramInk(job.company)}`}
        >
          {job.company.trim().charAt(0).toUpperCase()}
        </span>
        <div className="min-w-0 flex-1">
          <Link
            to="."
            search={(previous) => ({ ...previous, job: job.id })}
            className="block truncate text-sm font-semibold text-ink hover:underline focus-visible:outline-2 focus-visible:outline-brand-700"
          >
            {job.title}
          </Link>
          <p className="truncate text-sm text-slate-600">
            {job.location === null ? job.company : `${job.company} · ${job.location}`}
          </p>
        </div>
        {handle}
      </div>
      <PassMeta job={job} />
    </>
  );
});

function LockIcon() {
  return (
    <svg aria-hidden="true" viewBox="0 0 16 16" className="size-3.5 fill-current">
      <path d="M5 7V5a3 3 0 0 1 6 0v2h.5A1.5 1.5 0 0 1 13 8.5v5a1.5 1.5 0 0 1-1.5 1.5h-7A1.5 1.5 0 0 1 3 13.5v-5A1.5 1.5 0 0 1 4.5 7H5Zm1.5 0h3V5a1.5 1.5 0 0 0-3 0v2Z" />
    </svg>
  );
}

function GripIcon() {
  return (
    <svg aria-hidden="true" viewBox="0 0 16 16" className="size-4 fill-current">
      <circle cx="5" cy="3" r="1.3" />
      <circle cx="11" cy="3" r="1.3" />
      <circle cx="5" cy="8" r="1.3" />
      <circle cx="11" cy="8" r="1.3" />
      <circle cx="5" cy="13" r="1.3" />
      <circle cx="11" cy="13" r="1.3" />
    </svg>
  );
}

/**
 * A sortable card. Dragging (pointer or keyboard) uses the handle; the title is a link that opens
 * the job, so Enter on the title opens it and Space/Enter on the handle picks the card up.
 */
export function JobCard({ job }: { job: Job }) {
  const {
    attributes,
    listeners,
    setNodeRef,
    setActivatorNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: job.id, data: { stage: job.stage }, disabled: job.readOnly });

  const handle = job.readOnly ? undefined : (
    <button
      type="button"
      ref={setActivatorNodeRef}
      {...attributes}
      {...listeners}
      aria-label={messages.board.dragHandle(job.title)}
      className="-mt-1 -mr-1 flex h-8 w-6 shrink-0 cursor-grab touch-none items-center justify-center rounded text-slate-400 hover:bg-ink/5 hover:text-ink focus-visible:outline-2 focus-visible:outline-brand-700 active:cursor-grabbing"
    >
      <GripIcon />
    </button>
  );

  return (
    <li
      ref={setNodeRef}
      style={{ transform: CSS.Translate.toString(transform), transition }}
      title={job.readOnly ? messages.billing.readOnlyJob : undefined}
      className={`shrink-0 overflow-hidden rounded-xl bg-badge shadow-pass transition-shadow hover:shadow-pass-lift ${job.stage === 'offer' ? 'ring-2 ring-stage-offer' : ''} ${isDragging ? 'opacity-40' : ''}`}
      data-testid="job-card"
    >
      <JobCardContent job={job} handle={handle} />
    </li>
  );
}
