import { createFileRoute, useNavigate } from '@tanstack/react-router';
import { JOB_SORTS, JOB_SOURCES, JOB_STAGES } from '@trackfill/shared';
import { useCallback } from 'react';
import { z } from 'zod';

import { JobDrawer } from '../../features/jobs/JobDrawer.tsx';
import { PlanBanner } from '../../features/billing/PlanBanner.tsx';
import { JobList } from '../../features/jobs/JobList.tsx';
import { messages } from '../../i18n/messages.ts';
import type { JobListFilters } from '../../lib/api.ts';

/** Filters live in the URL so a filtered list can be bookmarked and shared. */
const searchSchema = z.object({
  q: z.string().max(200).optional().catch(undefined),
  stage: z.enum(JOB_STAGES).optional().catch(undefined),
  source: z.enum(JOB_SOURCES).optional().catch(undefined),
  createdFrom: z.iso.date().optional().catch(undefined),
  createdTo: z.iso.date().optional().catch(undefined),
  sort: z.enum(JOB_SORTS).optional().catch(undefined),
  job: z.uuid().optional().catch(undefined),
});

export const Route = createFileRoute('/_app/jobs')({
  validateSearch: (search) => searchSchema.parse(search),
  component: JobsPage,
});

function JobsPage() {
  const { job: openJobId, ...filters } = Route.useSearch();
  const navigate = useNavigate({ from: Route.fullPath });
  const setFilters = useCallback(
    (next: JobListFilters) => {
      void navigate({ search: { ...next }, replace: true });
    },
    [navigate],
  );

  return (
    <main className="min-h-0 flex-1 overflow-y-auto">
      <h1 className="px-6 pt-6 text-2xl font-bold tracking-tight text-ink">
        {messages.list.title}
      </h1>
      <PlanBanner />
      <JobList filters={filters} onFiltersChange={setFilters} />
      <JobDrawer
        jobId={openJobId}
        onClose={() => {
          void navigate({ search: (previous) => ({ ...previous, job: undefined }) });
        }}
      />
    </main>
  );
}
