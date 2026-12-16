import { useQuery } from '@tanstack/react-query';
import { createFileRoute, useNavigate } from '@tanstack/react-router';
import { useState } from 'react';
import { z } from 'zod';

import { Button } from '../../components/Button.tsx';
import { EmptyState, ErrorState, LoadingState } from '../../components/states.tsx';
import { PlanBanner } from '../../features/billing/PlanBanner.tsx';
import { AddJobDialog } from '../../features/jobs/AddJobDialog.tsx';
import { Board } from '../../features/jobs/Board.tsx';
import { JobDrawer } from '../../features/jobs/JobDrawer.tsx';
import { boardQuery } from '../../features/jobs/queries.ts';
import { messages } from '../../i18n/messages.ts';
import { useApi } from '../../lib/api-context.ts';

const searchSchema = z.object({ job: z.uuid().optional().catch(undefined) });

export const Route = createFileRoute('/_app/board')({
  validateSearch: (search) => searchSchema.parse(search),
  // Start loading the board while the route renders; the page shows its own error state.
  loader: ({ context }) => {
    context.queryClient.query(boardQuery(context.api)).catch(() => undefined);
  },
  component: BoardPage,
});

function BoardPage() {
  const api = useApi();
  const { job: openJobId } = Route.useSearch();
  const navigate = useNavigate({ from: Route.fullPath });
  const board = useQuery(boardQuery(api));
  const [adding, setAdding] = useState(false);
  const openJob = (job: string | undefined) => {
    void navigate({ search: (previous) => ({ ...previous, job }) });
  };
  const addButton = (
    <Button
      variant="primary"
      onClick={() => {
        setAdding(true);
      }}
    >
      {messages.board.addJob}
    </Button>
  );

  return (
    <main className="flex min-h-0 flex-1 flex-col">
      <div className="flex items-end justify-between px-6 pt-6">
        <h1 className="text-2xl font-bold tracking-tight text-ink">{messages.board.title}</h1>
        {addButton}
      </div>
      <PlanBanner />
      {board.isPending ? <LoadingState /> : null}
      {board.isError ? <ErrorState onRetry={() => void board.refetch()} /> : null}
      {board.data?.length === 0 ? <EmptyState message={messages.board.empty} /> : null}
      {board.data !== undefined && board.data.length > 0 ? <Board jobs={board.data} /> : null}
      <AddJobDialog
        open={adding}
        onClose={() => {
          setAdding(false);
        }}
        onCreated={(id) => {
          setAdding(false);
          openJob(id);
        }}
      />
      <JobDrawer
        jobId={openJobId}
        onClose={() => {
          openJob(undefined);
        }}
      />
    </main>
  );
}
