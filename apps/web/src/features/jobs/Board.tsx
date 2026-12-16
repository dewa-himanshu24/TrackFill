import {
  type Announcements,
  closestCorners,
  DndContext,
  type DragEndEvent,
  DragOverlay,
  type DragStartEvent,
  KeyboardSensor,
  PointerSensor,
  useDroppable,
  useSensor,
  useSensors,
} from '@dnd-kit/core';
import {
  SortableContext,
  sortableKeyboardCoordinates,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable';
import { type Job, JOB_STAGES, type JobStage } from '@trackfill/shared';
import { memo, useMemo, useState } from 'react';

import { useToasts } from '../../components/toast-context.ts';
import { messages } from '../../i18n/messages.ts';
import { type Columns, groupByStage, isNoOp, placementForDrop } from './board-model.ts';
import { JobCard, JobCardContent } from './JobCard.tsx';
import { useMoveJob } from './queries.ts';
import { STAGE_DOT } from './stage-colors.ts';

const Column = memo(function Column({ stage, jobs }: { stage: JobStage; jobs: Job[] }) {
  const { setNodeRef, isOver } = useDroppable({ id: stage });
  const headingId = `column-${stage}`;
  return (
    <section
      aria-labelledby={headingId}
      className={`flex w-72 shrink-0 flex-col rounded-2xl transition-colors ${isOver ? 'bg-brand-50 ring-2 ring-brand-600' : 'bg-ink/[0.03]'}`}
    >
      <h2
        id={headingId}
        className="flex items-center justify-between px-3 pt-3 pb-2.5 text-sm font-semibold text-ink"
      >
        <span className="flex items-center gap-2">
          <span aria-hidden="true" className={`h-1.5 w-5 rounded-full ${STAGE_DOT[stage]}`} />
          {messages.stages[stage]}
        </span>
        <span className="rounded-full bg-ink/5 px-2 py-0.5 text-xs font-medium text-slate-600 tabular-nums">
          {messages.board.count(jobs.length)}
        </span>
      </h2>
      <SortableContext
        id={stage}
        items={jobs.map((job) => job.id)}
        strategy={verticalListSortingStrategy}
      >
        <ol
          ref={setNodeRef}
          className="flex min-h-24 flex-1 flex-col gap-2.5 overflow-y-auto px-2 pb-3"
        >
          {jobs.length === 0 ? (
            <li className="rounded-xl border border-dashed border-tear p-4 text-center text-xs text-slate-600">
              {messages.board.columnEmpty}
            </li>
          ) : (
            jobs.map((job) => <JobCard key={job.id} job={job} />)
          )}
        </ol>
      </SortableContext>
    </section>
  );
});

function targetName(columns: Columns, id: string | number | undefined): string {
  if (id === undefined) return '';
  if ((JOB_STAGES as readonly unknown[]).includes(id)) return messages.stages[id as JobStage];
  const job = Object.values(columns)
    .flat()
    .find((item) => item.id === id);
  return job === undefined ? '' : `${job.title} in ${messages.stages[job.stage]}`;
}

function useAnnouncements(columns: Columns): Announcements {
  const title = (id: string | number) =>
    Object.values(columns)
      .flat()
      .find((job) => job.id === id)?.title ?? '';
  return {
    onDragStart: ({ active }) => {
      const stage = (active.data.current as { stage?: JobStage } | undefined)?.stage;
      return messages.board.announcePickedUp(
        title(active.id),
        stage === undefined ? '' : messages.stages[stage],
      );
    },
    // Over its own slot (right after pickup, or moved back): say nothing new rather than
    // "X is over X", so the last useful announcement stays.
    onDragOver: ({ active, over }) =>
      over === null || over.id === active.id
        ? undefined
        : messages.board.announceOver(title(active.id), targetName(columns, over.id)),
    onDragEnd: ({ active, over }) =>
      over === null || over.id === active.id
        ? messages.board.announceNotMoved(title(active.id))
        : messages.board.announceDropped(title(active.id), targetName(columns, over.id)),
    onDragCancel: ({ active }) => messages.board.announceCancelled(title(active.id)),
  };
}

export function Board({ jobs }: { jobs: Job[] }) {
  const columns = useMemo(() => groupByStage(jobs), [jobs]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const toasts = useToasts();
  const move = useMoveJob({
    onError: (job) => {
      toasts.show(messages.board.moveFailed(job?.title ?? ''), 'error');
    },
  });
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );
  const announcements = useAnnouncements(columns);
  const active = activeId === null ? undefined : jobs.find((job) => job.id === activeId);

  function onDragEnd({ active: dragged, over }: DragEndEvent) {
    setActiveId(null);
    if (over === null) return;
    const translated = dragged.rect.current.translated;
    const below =
      translated === null
        ? false
        : translated.top + translated.height / 2 > over.rect.top + over.rect.height / 2;
    const placement = placementForDrop(columns, String(dragged.id), { id: String(over.id), below });
    if (placement === null || isNoOp(columns, String(dragged.id), placement)) return;
    move.mutate({ id: String(dragged.id), ...placement });
  }

  return (
    <DndContext
      sensors={sensors}
      collisionDetection={closestCorners}
      accessibility={{
        announcements,
        screenReaderInstructions: { draggable: messages.board.dragInstructions },
      }}
      onDragStart={({ active: dragged }: DragStartEvent) => {
        setActiveId(String(dragged.id));
      }}
      onDragCancel={() => {
        setActiveId(null);
      }}
      onDragEnd={onDragEnd}
    >
      <div className="flex flex-1 gap-4 overflow-x-auto px-6 pt-4 pb-6" data-testid="board">
        {JOB_STAGES.map((stage) => (
          <Column key={stage} stage={stage} jobs={columns[stage]} />
        ))}
      </div>
      <DragOverlay>
        {active === undefined ? null : (
          <div className="w-68 -rotate-1 overflow-hidden rounded-xl bg-badge shadow-pass-lift ring-1 ring-brand-600">
            <JobCardContent job={active} />
          </div>
        )}
      </DragOverlay>
    </DndContext>
  );
}
