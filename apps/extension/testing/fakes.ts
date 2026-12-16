import type { ExtensionTokens, Job } from '@trackfill/shared';
import { vi } from 'vitest';

import type { Store } from '../lib/storage.ts';

export function memoryStore<T>(initial: T): Store<T> & { value: T } {
  const store = {
    value: initial,
    getValue: () => Promise.resolve(store.value),
    setValue: (value: T) => {
      store.value = value;
      return Promise.resolve();
    },
  };
  return store;
}

export const SECRET = (char: string) => char.repeat(43);

export function tokens(overrides: Partial<ExtensionTokens> = {}): ExtensionTokens {
  return {
    accessToken: SECRET('a'),
    accessTokenExpiresAt: new Date(Date.now() + 15 * 60_000).toISOString(),
    refreshToken: SECRET('r'),
    refreshTokenExpiresAt: new Date(Date.now() + 30 * 86_400_000).toISOString(),
    ...overrides,
  };
}

export function fakeJob(overrides: Partial<Job> = {}): Job {
  const now = new Date().toISOString();
  return {
    id: '0193f1a0-0000-7000-8000-000000000001',
    source: 'career-page',
    url: 'https://jobs.acme.example/1',
    title: 'Backend Engineer',
    company: 'Acme',
    location: null,
    salaryText: null,
    expText: null,
    description: null,
    notes: null,
    stage: 'saved',
    position: 'a0',
    appliedAt: null,
    archivedAt: null,
    createdAt: now,
    updatedAt: now,
    reminder: null,
    readOnly: false,
    ...overrides,
  } as Job;
}

export function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': status >= 400 ? 'application/problem+json' : 'application/json' },
  });
}

/** A fetch that answers from a queue of responses (or errors) and records each call. */
export function scriptedFetch(...answers: (Response | Error)[]) {
  const calls: { url: string; init: RequestInit | undefined }[] = [];
  const fn = vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    calls.push({ url, init });
    const next = answers.shift();
    if (next === undefined) return Promise.reject(new Error('unexpected fetch'));
    return next instanceof Error ? Promise.reject(next) : Promise.resolve(next);
  });
  return { fetch: fn as unknown as typeof fetch, calls };
}

/** The JSON body a scripted fetch call sent. */
export function sentBody(call: { init: RequestInit | undefined } | undefined): unknown {
  const body = call?.init?.body;
  return typeof body === 'string' ? JSON.parse(body) : undefined;
}
