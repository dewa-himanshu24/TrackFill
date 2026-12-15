/**
 * The one way the web app talks to the API: same-origin cookies, JSON in and out, typed
 * problem+json errors, response validation against the shared zod contracts, and retries for
 * reads that fail for transient reasons.
 */
import { type Problem, PROBLEM_TYPES, problemSchema } from '@trackfill/shared';
import type { z } from 'zod';

export class ApiError extends Error {
  override name = 'ApiError';
  readonly status: number;
  readonly problem: Problem;

  constructor(problem: Problem) {
    super(problem.detail ?? problem.title);
    this.status = problem.status;
    this.problem = problem;
  }

  get isUnauthenticated(): boolean {
    return this.status === 401;
  }
}

/** The request never got a response: offline, DNS, server down. */
export class NetworkError extends Error {
  override name = 'NetworkError';
}

/** The API answered with a body that does not match the contract. */
export class ContractError extends Error {
  override name = 'ContractError';
}

const RETRYABLE_STATUS = new Set([502, 503, 504]);
const MAX_READ_ATTEMPTS = 3;

interface RequestOptions<T> {
  readonly method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  readonly body?: unknown;
  /** A non-JSON body, such as a PDF upload; sent as is with its own content type. */
  readonly rawBody?: { readonly data: Blob; readonly contentType: string };
  readonly headers?: Readonly<Record<string, string>>;
  readonly schema?: z.ZodType<T>;
  readonly signal?: AbortSignal | undefined;
}

export interface ApiClient {
  request<T>(path: string, options?: RequestOptions<T>): Promise<T>;
}

async function toProblem(response: Response): Promise<Problem> {
  try {
    const parsed = problemSchema.safeParse(await response.json());
    if (parsed.success) return parsed.data;
  } catch {
    // Not JSON (a proxy error page, for example); fall through to a generic problem.
  }
  return {
    type: response.status >= 500 ? PROBLEM_TYPES.internal : PROBLEM_TYPES.validation,
    title: response.statusText || 'Request failed',
    status: response.status,
  };
}

function bodyHeaders(options: RequestOptions<unknown>): Record<string, string> {
  if (options.rawBody !== undefined) return { 'content-type': options.rawBody.contentType };
  return options.body === undefined ? {} : { 'content-type': 'application/json' };
}

function bodyInit(options: RequestOptions<unknown>): { body?: BodyInit } {
  if (options.rawBody !== undefined) return { body: options.rawBody.data };
  return options.body === undefined ? {} : { body: JSON.stringify(options.body) };
}

type Outcome<T> = { value: T } | { retry: boolean; error: Error };

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export function createApiClient(
  fetchImpl: typeof fetch = (...args) => fetch(...args),
  retryDelayMs = 300,
): ApiClient {
  async function send(path: string, options: RequestOptions<unknown>): Promise<Response> {
    try {
      return await fetchImpl(path, {
        method: options.method ?? 'GET',
        credentials: 'same-origin',
        headers: { accept: 'application/json', ...bodyHeaders(options), ...options.headers },
        ...bodyInit(options),
        ...(options.signal === undefined ? {} : { signal: options.signal }),
      });
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') throw error;
      throw new NetworkError('Could not reach TrackFill. Check your connection.');
    }
  }

  /** One try: a value, or an error plus whether trying again could help. */
  async function attempt<T>(path: string, options: RequestOptions<T>): Promise<Outcome<T>> {
    let response: Response;
    try {
      response = await send(path, options);
    } catch (error) {
      if (error instanceof NetworkError) return { retry: true, error };
      throw error;
    }
    if (!response.ok) {
      const error = new ApiError(await toProblem(response));
      return { retry: RETRYABLE_STATUS.has(response.status), error };
    }
    if (response.status === 204 || options.schema === undefined) return { value: undefined as T };
    const parsed = options.schema.safeParse(await response.json());
    if (!parsed.success) throw new ContractError(`Unexpected response from ${path}`);
    return { value: parsed.data };
  }

  return {
    async request<T>(path: string, options: RequestOptions<T> = {}): Promise<T> {
      // Only reads are retried; a write may have reached the server before it failed.
      const attempts = (options.method ?? 'GET') === 'GET' ? MAX_READ_ATTEMPTS : 1;
      for (let count = 1; ; count += 1) {
        const outcome = await attempt(path, options);
        if ('value' in outcome) return outcome.value;
        if (!outcome.retry || count >= attempts) throw outcome.error;
        await wait(retryDelayMs * count);
      }
    },
  };
}

export const apiClient = createApiClient();
