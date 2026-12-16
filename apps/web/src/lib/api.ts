/** Typed API endpoints. Components never call `fetch` or build URLs themselves. */
import {
  billingSummarySchema,
  type BillingOption,
  checkoutResultSchema,
  type CreateJobInput,
  invoiceListSchema,
  createJobResultSchema,
  currentUserSchema,
  extensionCodeSchema,
  type Job,
  jobEventListSchema,
  jobPageSchema,
  jobSchema,
  type ListJobsQuery,
  type MoveJobInput,
  type ProfileInput,
  profileSchema,
  reminderSchema,
  resumeLinkSchema,
  type SetReminderInput,
  type UpdateJobInput,
  type UpdateMeInput,
} from '@trackfill/shared';
import { z } from 'zod';

import { type ApiClient, apiClient } from './api-client.ts';

const providersSchema = z.object({ google: z.boolean(), testSignIn: z.boolean() });
const socialRedirectSchema = z.object({ url: z.url() });

type FilterFields = Omit<ListJobsQuery, 'limit' | 'cursor'>;
/** List filters; any of them may be absent or explicitly undefined (cleared). */
export type JobListFilters = { [K in keyof FilterFields]?: FilterFields[K] | undefined };

function toQueryString(params: Record<string, string | number | undefined>): string {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== '') search.set(key, String(value));
  }
  return search.toString();
}

/** The autofill profile and résumé (M3). */
/** Reminders (ADR 0017) and the account settings they depend on. */
function reminderEndpoints(client: ApiClient) {
  return {
    setReminder: (jobId: string, input: SetReminderInput) =>
      client.request(`/api/v1/jobs/${jobId}/reminder`, {
        method: 'PUT',
        body: input,
        schema: reminderSchema,
      }),
    clearReminder: (jobId: string) =>
      client.request(`/api/v1/jobs/${jobId}/reminder`, { method: 'DELETE' }),
    updateMe: (input: UpdateMeInput) =>
      client.request('/api/v1/me', { method: 'PATCH', body: input, schema: currentUserSchema }),
  };
}

/** Plans and payments (ADRs 0020, 0021). */
function billingEndpoints(client: ApiClient) {
  return {
    billing: (signal?: AbortSignal) =>
      client.request('/api/v1/billing', { schema: billingSummarySchema, signal }),
    checkout: (option: BillingOption, idempotencyKey: string) =>
      client.request('/api/v1/billing/checkout', {
        method: 'POST',
        body: { option },
        headers: { 'idempotency-key': idempotencyKey },
        schema: checkoutResultSchema,
      }),
    cancelRenewal: () =>
      client.request('/api/v1/billing/cancel', {
        method: 'POST',
        body: {},
        schema: billingSummarySchema,
      }),
    invoices: (signal?: AbortSignal) =>
      client.request('/api/v1/billing/invoices', { schema: invoiceListSchema, signal }),
  };
}

function profileEndpoints(client: ApiClient) {
  return {
    profile: (signal?: AbortSignal) =>
      client.request('/api/v1/profile', { schema: profileSchema, signal }),
    saveProfile: (input: ProfileInput) =>
      client.request('/api/v1/profile', { method: 'PUT', body: input, schema: profileSchema }),
    uploadResume: (file: File) =>
      client.request('/api/v1/profile/resume', {
        method: 'PUT',
        rawBody: { data: file, contentType: 'application/pdf' },
        headers: { 'x-file-name': encodeURIComponent(file.name) },
        schema: profileSchema,
      }),
    resumeLink: () => client.request('/api/v1/profile/resume', { schema: resumeLinkSchema }),
    deleteResume: () => client.request('/api/v1/profile/resume', { method: 'DELETE' }),
  };
}

export function createApi(client: ApiClient) {
  return {
    me: (signal?: AbortSignal) =>
      client.request('/api/v1/me', { schema: currentUserSchema, signal }),
    providers: () => client.request('/api/v1/auth/providers', { schema: providersSchema }),

    /** Starts Google sign-in; the browser leaves the app for Google and comes back to `next`. */
    async startGoogleSignIn(next: string): Promise<string> {
      const result = await client.request('/api/auth/sign-in/social', {
        method: 'POST',
        body: { provider: 'google', callbackURL: next, errorCallbackURL: '/sign-in?error=google' },
        schema: socialRedirectSchema,
      });
      return result.url;
    },
    testSignIn: (email: string, name: string) =>
      client.request('/api/v1/test/sign-in', { method: 'POST', body: { email, name } }),
    signOut: () => client.request('/api/auth/sign-out', { method: 'POST', body: {} }),
    /** A one-time code to hand to the extension (ADR 0011). */
    createExtensionCode: () =>
      client.request('/api/v1/extension/codes', {
        method: 'POST',
        body: {},
        schema: extensionCodeSchema,
      }),

    listJobs: (filters: JobListFilters, cursor?: string, limit = 50, signal?: AbortSignal) =>
      client.request(`/api/v1/jobs?${toQueryString({ ...filters, cursor, limit })}`, {
        schema: jobPageSchema,
        signal,
      }),

    /** Every job, in board order, following cursors until the last page. */
    async allJobs(signal?: AbortSignal): Promise<Job[]> {
      const jobs: Job[] = [];
      let cursor: string | undefined;
      do {
        const page = await this.listJobs({ sort: 'board' }, cursor, 500, signal);
        jobs.push(...page.items);
        cursor = page.nextCursor ?? undefined;
      } while (cursor !== undefined);
      return jobs;
    },

    job: (id: string, signal?: AbortSignal) =>
      client.request(`/api/v1/jobs/${id}`, { schema: jobSchema, signal }),
    jobEvents: (id: string, signal?: AbortSignal) =>
      client.request(`/api/v1/jobs/${id}/events`, { schema: jobEventListSchema, signal }),
    createJob: (input: Partial<CreateJobInput>, idempotencyKey: string) =>
      client.request('/api/v1/jobs', {
        method: 'POST',
        body: input,
        headers: { 'idempotency-key': idempotencyKey },
        schema: createJobResultSchema,
      }),
    updateJob: (id: string, input: UpdateJobInput) =>
      client.request(`/api/v1/jobs/${id}`, { method: 'PATCH', body: input, schema: jobSchema }),
    moveJob: (id: string, input: { stage: MoveJobInput['stage']; afterId: string | null }) =>
      client.request(`/api/v1/jobs/${id}/move`, { method: 'POST', body: input, schema: jobSchema }),
    deleteJob: (id: string) => client.request(`/api/v1/jobs/${id}`, { method: 'DELETE' }),

    ...profileEndpoints(client),
    ...reminderEndpoints(client),
    ...billingEndpoints(client),
  };
}

export type Api = ReturnType<typeof createApi>;

export const api = createApi(apiClient);
