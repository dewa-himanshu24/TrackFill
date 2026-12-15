import {
  type CreateJobInput,
  type CreateJobResult,
  createJobResultSchema,
  type Job,
  type JobLookupResult,
  jobLookupResultSchema,
  jobSchema,
  problemSchema,
  type Profile,
  profileSchema,
} from '@trackfill/shared';
import { z } from 'zod';

import {
  ApiError,
  isRetryableStatus,
  NoConsentError,
  NotConnectedError,
  OfflineError,
} from './errors.ts';

export interface ExtensionApiDependencies {
  readonly fetch: typeof fetch;
  readonly origin: string;
  /** A valid access token; `force` asks for a refresh after the server refused the last one. */
  readonly accessToken: (force: boolean) => Promise<string>;
  readonly hasConsent: () => Promise<boolean>;
}

/** Base64 without building one huge argument list (résumés are up to 5 MB). */
function toBase64(bytes: Uint8Array): string {
  let binary = '';
  for (let index = 0; index < bytes.length; index += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(index, index + 0x8000));
  }
  return btoa(binary);
}

interface RequestOptions<T> {
  readonly method?: 'GET' | 'POST';
  readonly body?: unknown;
  readonly idempotencyKey?: string;
  readonly schema: z.ZodType<T>;
}

async function problemOf(response: Response) {
  try {
    const parsed = problemSchema.safeParse(await response.json());
    return parsed.success ? parsed.data : undefined;
  } catch {
    return undefined;
  }
}

async function send(
  deps: ExtensionApiDependencies,
  path: string,
  token: string,
  options: RequestOptions<unknown>,
) {
  try {
    return await deps.fetch(`${deps.origin}${path}`, {
      method: options.method ?? 'GET',
      credentials: 'omit',
      headers: {
        authorization: `Bearer ${token}`,
        ...(options.body === undefined ? {} : { 'content-type': 'application/json' }),
        ...(options.idempotencyKey === undefined
          ? {}
          : { 'idempotency-key': options.idempotencyKey }),
      },
      ...(options.body === undefined ? {} : { body: JSON.stringify(options.body) }),
    });
  } catch {
    throw new OfflineError('Could not reach TrackFill');
  }
}

/** The API calls the extension makes, authenticated with its bearer token (ADR 0011). */
export function createExtensionApi(deps: ExtensionApiDependencies) {
  async function respond(path: string, options: RequestOptions<unknown>): Promise<Response> {
    // Nothing leaves the browser before the user accepts the data notice (PROMPT.md §5.4).
    if (!(await deps.hasConsent())) throw new NoConsentError('Consent required');
    let response = await send(deps, path, await deps.accessToken(false), options);
    if (response.status === 401) {
      response = await send(deps, path, await deps.accessToken(true), options);
    }
    if (response.status === 401) throw new NotConnectedError('The extension was signed out');
    if (!response.ok) {
      if (isRetryableStatus(response.status)) {
        throw new OfflineError(`TrackFill is unavailable (${String(response.status)})`);
      }
      throw new ApiError(response.status, await problemOf(response));
    }
    return response;
  }

  async function request<T>(path: string, options: RequestOptions<T>): Promise<T> {
    const response = await respond(path, options);
    return options.schema.parse(await response.json());
  }

  async function requestBytes(path: string): Promise<Uint8Array> {
    const response = await respond(path, { schema: z.unknown() });
    return new Uint8Array(await response.arrayBuffer());
  }

  return {
    lookup(query: {
      url?: string | undefined;
      company?: string | undefined;
      title?: string | undefined;
    }): Promise<JobLookupResult> {
      const params = new URLSearchParams();
      for (const [key, value] of Object.entries(query)) {
        if (value !== undefined && value !== '') params.set(key, value);
      }
      return request(`/api/v1/jobs/lookup?${params.toString()}`, { schema: jobLookupResultSchema });
    },

    createJob(input: CreateJobInput, idempotencyKey: string): Promise<CreateJobResult> {
      return request('/api/v1/jobs', {
        method: 'POST',
        body: input,
        idempotencyKey,
        schema: createJobResultSchema,
      });
    },

    /** The autofill profile; fetched on each Fill click and never stored (ADR 0016). */
    profile(): Promise<Profile> {
      return request('/api/v1/profile', { schema: profileSchema });
    },

    /** The résumé PDF as base64, ready to hand to the page's isolated world. */
    async resumeBase64(): Promise<string> {
      const bytes = await requestBytes('/api/v1/profile/resume/file');
      return toBase64(bytes);
    },

    /** "Mark as applied": moves the job to the top of Applied. Only ever on a user's click. */
    markApplied(jobId: string): Promise<Job> {
      return request(`/api/v1/jobs/${encodeURIComponent(jobId)}/move`, {
        method: 'POST',
        body: { stage: 'applied', afterId: null },
        schema: jobSchema,
      });
    },
  };
}

export type ExtensionApi = ReturnType<typeof createExtensionApi>;
