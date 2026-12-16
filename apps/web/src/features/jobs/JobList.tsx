import { useInfiniteQuery } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import {
  type Job,
  JOB_SORTS,
  JOB_SOURCES,
  JOB_STAGES,
  type JobSort,
  type JobSource,
  type JobStage,
} from '@trackfill/shared';
import { useCallback, useEffect, useId, useState } from 'react';

import { Button } from '../../components/Button.tsx';
import { EmptyState, ErrorState, LoadingState } from '../../components/states.tsx';
import { formatDate } from '../../i18n/format.ts';
import { messages } from '../../i18n/messages.ts';
import { useApi } from '../../lib/api-context.ts';
import type { JobListFilters } from '../../lib/api.ts';
import { jobListQuery } from './queries.ts';
import { StageBadge } from './StageBadge.tsx';

const SEARCH_DELAY_MS = 300;
const inputClass =
  'mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus-visible:outline-2 focus-visible:outline-brand-700';

function Select<T extends string>({
  label,
  value,
  options,
  anyLabel,
  onChange,
}: {
  label: string;
  value: T | undefined;
  options: readonly { value: T; label: string }[];
  anyLabel?: string;
  onChange: (value: T | undefined) => void;
}) {
  const id = useId();
  return (
    <div>
      <label htmlFor={id} className="block text-sm font-medium text-slate-800">
        {label}
      </label>
      <select
        id={id}
        value={value ?? ''}
        onChange={(event) => {
          onChange(event.target.value === '' ? undefined : (event.target.value as T));
        }}
        className={inputClass}
      >
        {anyLabel === undefined ? null : <option value="">{anyLabel}</option>}
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
    </div>
  );
}

function DateInput({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string | undefined;
  onChange: (value: string | undefined) => void;
}) {
  const id = useId();
  return (
    <div>
      <label htmlFor={id} className="block text-sm font-medium text-slate-800">
        {label}
      </label>
      <input
        id={id}
        type="date"
        value={value ?? ''}
        onChange={(event) => {
          onChange(event.target.value === '' ? undefined : event.target.value);
        }}
        className={inputClass}
      />
    </div>
  );
}

/** Search text, applied after a short pause so each keystroke does not refetch. */
function SearchInput({
  value,
  onChange,
}: {
  value: string | undefined;
  onChange: (q: string | undefined) => void;
}) {
  const id = useId();
  const [text, setText] = useState(value ?? '');
  useEffect(() => {
    const timer = setTimeout(() => {
      if (text !== (value ?? '')) onChange(text === '' ? undefined : text);
    }, SEARCH_DELAY_MS);
    return () => {
      clearTimeout(timer);
    };
  }, [text, value, onChange]);
  return (
    <div className="sm:col-span-3 lg:col-span-2">
      <label htmlFor={id} className="block text-sm font-medium text-slate-800">
        {messages.list.search}
      </label>
      <input
        id={id}
        type="search"
        value={text}
        onChange={(event) => {
          setText(event.target.value);
        }}
        className={inputClass}
      />
    </div>
  );
}

const STAGE_OPTIONS = JOB_STAGES.map((stage) => ({ value: stage, label: messages.stages[stage] }));
const SOURCE_OPTIONS = JOB_SOURCES.map((source) => ({
  value: source,
  label: messages.sources[source],
}));
const SORT_OPTIONS = JOB_SORTS.map((sort) => ({ value: sort, label: messages.list.sorts[sort] }));

function Filters({
  filters,
  onChange,
}: {
  filters: JobListFilters;
  onChange: (filters: JobListFilters) => void;
}) {
  const set =
    <K extends keyof JobListFilters>(key: K) =>
    (value: JobListFilters[K]) => {
      onChange({ ...filters, [key]: value });
    };
  const setSearch = useCallback(
    (q: string | undefined) => {
      onChange({ ...filters, q });
    },
    [filters, onChange],
  );
  return (
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-3 lg:grid-cols-6">
      <SearchInput value={filters.q} onChange={setSearch} />
      <Select<JobStage>
        label={messages.list.stage}
        value={filters.stage}
        anyLabel={messages.list.anyStage}
        options={STAGE_OPTIONS}
        onChange={set('stage')}
      />
      <Select<JobSource>
        label={messages.list.source}
        value={filters.source}
        anyLabel={messages.list.anySource}
        options={SOURCE_OPTIONS}
        onChange={set('source')}
      />
      <DateInput
        label={messages.list.from}
        value={filters.createdFrom}
        onChange={set('createdFrom')}
      />
      <DateInput label={messages.list.to} value={filters.createdTo} onChange={set('createdTo')} />
      <Select<JobSort>
        label={messages.list.sort}
        value={filters.sort ?? 'updated-desc'}
        options={SORT_OPTIONS}
        onChange={set('sort')}
      />
    </div>
  );
}

const th = 'py-2 pr-4 font-medium';

function JobTable({ jobs }: { jobs: readonly Job[] }) {
  return (
    <table className="w-full border-collapse text-left text-sm">
      <thead>
        <tr className="border-b border-slate-200 text-slate-600">
          <th scope="col" className={th}>
            {messages.list.columns.title}
          </th>
          <th scope="col" className={th}>
            {messages.list.columns.company}
          </th>
          <th scope="col" className={th}>
            {messages.list.columns.stage}
          </th>
          <th scope="col" className={`hidden md:table-cell ${th}`}>
            {messages.list.columns.source}
          </th>
          <th scope="col" className={`hidden md:table-cell ${th}`}>
            {messages.list.columns.saved}
          </th>
        </tr>
      </thead>
      <tbody>
        {jobs.map((job) => (
          <tr key={job.id} className="border-b border-slate-100">
            <td className="py-2 pr-4">
              <Link
                to="."
                search={(previous) => ({ ...previous, job: job.id })}
                className="font-medium text-slate-900 hover:underline focus-visible:outline-2 focus-visible:outline-brand-700"
              >
                {job.title}
              </Link>
            </td>
            <td className="py-2 pr-4 text-slate-700">{job.company}</td>
            <td className="py-2 pr-4">
              <StageBadge stage={job.stage} />
            </td>
            <td className="hidden py-2 pr-4 text-slate-700 md:table-cell">
              {messages.sources[job.source]}
            </td>
            <td className="hidden py-2 pr-4 text-slate-700 md:table-cell">
              <time dateTime={job.createdAt}>{formatDate(job.createdAt)}</time>
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

export function JobList({
  filters,
  onFiltersChange,
}: {
  filters: JobListFilters;
  onFiltersChange: (filters: JobListFilters) => void;
}) {
  const api = useApi();
  const query = useInfiniteQuery(jobListQuery(api, filters));
  const jobs = query.data?.pages.flatMap((page) => page.items) ?? [];
  const clear = (
    <Button
      onClick={() => {
        onFiltersChange({});
      }}
    >
      {messages.list.clear}
    </Button>
  );

  return (
    <div className="p-4">
      <Filters filters={filters} onChange={onFiltersChange} />
      <div className="mt-6">
        {query.isPending ? <LoadingState /> : null}
        {query.isError ? <ErrorState onRetry={() => void query.refetch()} /> : null}
        {query.isSuccess && jobs.length === 0 ? (
          <EmptyState message={messages.list.empty} action={clear} />
        ) : null}
        {jobs.length > 0 ? <JobTable jobs={jobs} /> : null}
        {query.hasNextPage ? (
          <Button
            className="mt-4"
            disabled={query.isFetchingNextPage}
            onClick={() => void query.fetchNextPage()}
          >
            {messages.list.loadMore}
          </Button>
        ) : null}
      </div>
    </div>
  );
}
