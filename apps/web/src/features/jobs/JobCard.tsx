import { useSortable } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { Link } from '@tanstack/react-router';
import type { Job } from '@trackfill/shared';
import { memo } from 'react';

import { formatLocalDate, formatRelativeDay } from '../../i18n/format.ts';
import { messages } from '../../i18n/messages.ts';

/** The card's content; memoized so dragging one card does not re-render 500 others' content. */
export const JobCardContent = memo(function JobCardContent({ job }: { job: Job }) {
  const when =
    job.appliedAt === null
      ? messages.board.savedOn(formatRelativeDay(job.createdAt))
      : messages.board.appliedOn(formatRelativeDay(job.appliedAt));
  return (
    <div className="min-w-0 flex-1">
      <Link
        to="."
        search={(previous) => ({ ...previous, job: job.id })}
        className="block truncate font-medium text-slate-900 hover:underline focus-visible:outline-2 focus-visible:outline-teal-700"
      >
        {job.title}
      </Link>
      <p className="truncate text-sm text-slate-600">{job.company}</p>
      <p className="mt-1 text-xs text-slate-500">
        {job.location === null ? when : `${job.location} · ${when}`}
      </p>
      {job.reminder === null ? null : (
        <p className="mt-1 text-xs font-medium text-teal-800">
          {messages.reminder.onCard(formatLocalDate(job.reminder.dueDate))}
        </p>
      )}
    </div>
  );
});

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
  } = useSortable({ id: job.id, data: { stage: job.stage } });

  return (
    <li
      ref={setNodeRef}
      style={{ transform: CSS.Translate.toString(transform), transition }}
      className={`flex gap-2 rounded-md border border-slate-200 bg-white p-3 shadow-sm ${isDragging ? 'opacity-40' : ''}`}
      data-testid="job-card"
    >
      <button
        type="button"
        ref={setActivatorNodeRef}
        {...attributes}
        {...listeners}
        aria-label={messages.board.dragHandle(job.title)}
        className="-ml-1 flex h-8 w-6 shrink-0 cursor-grab touch-none items-center justify-center rounded text-slate-400 hover:bg-slate-100 hover:text-slate-700 focus-visible:outline-2 focus-visible:outline-teal-700 active:cursor-grabbing"
      >
        <GripIcon />
      </button>
      <JobCardContent job={job} />
    </li>
  );
}
