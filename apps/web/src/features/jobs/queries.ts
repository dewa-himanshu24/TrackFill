import {
  infiniteQueryOptions,
  queryOptions,
  type QueryClient,
  useMutation,
  useQueryClient,
} from '@tanstack/react-query';
import type {
  CreateJobInput,
  Job,
  Reminder,
  SetReminderInput,
  UpdateJobInput,
} from '@trackfill/shared';

import type { JobListFilters } from '../../lib/api.ts';
import { useApi } from '../../lib/api-context.ts';
import type { Api } from '../../lib/api.ts';
import { applyMove, type Placement } from './board-model.ts';

const jobKeys = {
  all: ['jobs'] as const,
  board: ['jobs', 'board'] as const,
  list: (filters: JobListFilters) => ['jobs', 'list', filters] as const,
  detail: (id: string) => ['jobs', 'detail', id] as const,
  events: (id: string) => ['jobs', 'events', id] as const,
};

const MOVE_KEY = ['move-job'] as const;

export const boardQuery = (api: Api) =>
  queryOptions({ queryKey: jobKeys.board, queryFn: ({ signal }) => api.allJobs(signal) });

export const jobQuery = (api: Api, id: string) =>
  queryOptions({ queryKey: jobKeys.detail(id), queryFn: ({ signal }) => api.job(id, signal) });

export const jobEventsQuery = (api: Api, id: string) =>
  queryOptions({
    queryKey: jobKeys.events(id),
    queryFn: async ({ signal }) => (await api.jobEvents(id, signal)).items,
  });

export const jobListQuery = (api: Api, filters: JobListFilters) =>
  infiniteQueryOptions({
    queryKey: jobKeys.list(filters),
    queryFn: ({ pageParam, signal }) => api.listJobs(filters, pageParam, 50, signal),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (page) => page.nextCursor ?? undefined,
  });

/** Writes a changed job into the board and detail caches. */
function patchCaches(queryClient: QueryClient, job: Job): void {
  queryClient.setQueryData<Job[]>(jobKeys.board, (jobs) =>
    jobs?.map((item) => (item.id === job.id ? job : item)),
  );
  queryClient.setQueryData(jobKeys.detail(job.id), job);
}

interface Snapshot {
  readonly board: Job[] | undefined;
  readonly detail: Job | undefined;
}

async function snapshot(queryClient: QueryClient, id: string): Promise<Snapshot> {
  await queryClient.cancelQueries({ queryKey: jobKeys.board });
  await queryClient.cancelQueries({ queryKey: jobKeys.detail(id) });
  return {
    board: queryClient.getQueryData<Job[]>(jobKeys.board),
    detail: queryClient.getQueryData<Job>(jobKeys.detail(id)),
  };
}

function restore(queryClient: QueryClient, id: string, saved: Snapshot | undefined): void {
  if (saved === undefined) return;
  queryClient.setQueryData(jobKeys.board, saved.board);
  queryClient.setQueryData(jobKeys.detail(id), saved.detail);
}

export interface MoveVariables extends Placement {
  readonly id: string;
}

/** Moves a card optimistically; on failure the board snaps back and `onError` is told. */
export function useMoveJob(options: { onError?: (job: Job | undefined) => void } = {}) {
  const api = useApi();
  const queryClient = useQueryClient();
  return useMutation({
    mutationKey: MOVE_KEY,
    mutationFn: ({ id, stage, afterId }: MoveVariables) => api.moveJob(id, { stage, afterId }),
    async onMutate({ id, stage, afterId }) {
      const saved = await snapshot(queryClient, id);
      const board = saved.board ?? (saved.detail === undefined ? [] : [saved.detail]);
      const moved = applyMove(board, id, { stage, afterId }, new Date());
      if (saved.board !== undefined) queryClient.setQueryData(jobKeys.board, moved);
      const job = moved.find((item) => item.id === id);
      if (job !== undefined) queryClient.setQueryData(jobKeys.detail(id), job);
      return saved;
    },
    onError(_error, { id }, saved) {
      restore(queryClient, id, saved);
      options.onError?.(saved?.board?.find((job) => job.id === id) ?? saved?.detail);
    },
    async onSettled(_data, _error, { id }) {
      // With several moves in flight, refetch once after the last one so a stale response
      // never overwrites a newer optimistic move.
      if (queryClient.isMutating({ mutationKey: MOVE_KEY }) > 1) return;
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: jobKeys.all }),
        queryClient.invalidateQueries({ queryKey: jobKeys.events(id) }),
      ]);
    },
  });
}

export function useUpdateJob(id: string) {
  const api = useApi();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: UpdateJobInput) => api.updateJob(id, input),
    async onMutate(input) {
      const saved = await snapshot(queryClient, id);
      const current = saved.detail ?? saved.board?.find((job) => job.id === id);
      if (current !== undefined) patchCaches(queryClient, { ...current, ...input } as Job);
      return saved;
    },
    onError: (_error, _input, saved) => {
      restore(queryClient, id, saved);
    },
    onSuccess: (job) => {
      patchCaches(queryClient, job);
    },
    onSettled: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: jobKeys.all }),
        queryClient.invalidateQueries({ queryKey: jobKeys.events(id) }),
      ]),
  });
}

export function useDeleteJob(id: string) {
  const api = useApi();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => api.deleteJob(id),
    async onMutate() {
      const saved = await snapshot(queryClient, id);
      queryClient.setQueryData<Job[]>(jobKeys.board, (jobs) =>
        jobs?.filter((job) => job.id !== id),
      );
      return saved;
    },
    onError: (_error, _input, saved) => {
      restore(queryClient, id, saved);
    },
    onSuccess: () => {
      queryClient.removeQueries({ queryKey: jobKeys.detail(id) });
      queryClient.removeQueries({ queryKey: jobKeys.events(id) });
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: jobKeys.all }),
  });
}

export function useCreateJob() {
  const api = useApi();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: Partial<CreateJobInput>) => api.createJob(input, crypto.randomUUID()),
    onSuccess: ({ job }) => {
      queryClient.setQueryData(jobKeys.detail(job.id), job);
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: jobKeys.all }),
  });
}

/** Puts a job's new reminder (or none) into the board and detail caches. */
function patchReminder(queryClient: QueryClient, id: string, reminder: Reminder | null): void {
  queryClient.setQueryData<Job[]>(jobKeys.board, (jobs) =>
    jobs?.map((item) => (item.id === id ? { ...item, reminder } : item)),
  );
  queryClient.setQueryData<Job>(jobKeys.detail(id), (job) =>
    job === undefined ? job : { ...job, reminder },
  );
}

export function useSetReminder(id: string) {
  const api = useApi();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: SetReminderInput) => api.setReminder(id, input),
    onSuccess: (reminder) => {
      patchReminder(queryClient, id, reminder);
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: jobKeys.all }),
  });
}

export function useClearReminder(id: string) {
  const api = useApi();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => api.clearReminder(id),
    async onMutate() {
      const saved = await snapshot(queryClient, id);
      patchReminder(queryClient, id, null);
      return saved;
    },
    onError: (_error, _input, saved) => {
      restore(queryClient, id, saved);
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: jobKeys.all }),
  });
}
