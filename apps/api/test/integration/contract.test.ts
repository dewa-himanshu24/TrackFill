/**
 * Contract tests: every response the web app reads is parsed with the same shared zod schema the
 * web app uses (packages/shared). If the API drifts from the contract, these fail here instead of
 * as a ContractError in the browser.
 */
import {
  createJobResultSchema,
  currentUserSchema,
  extensionCodeSchema,
  extensionTokensSchema,
  jobLookupResultSchema,
  jobEventListSchema,
  jobPageSchema,
  jobSchema,
  problemSchema,
} from '@trackfill/shared';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { type Api, signIn, type SignedInUser, startApi, WEB_ORIGIN } from './harness.ts';

let api: Api;
let user: SignedInUser;

beforeAll(async () => {
  api = await startApi();
  user = await signIn(api, 'Contract User');
});

afterAll(async () => {
  await api.close();
});

async function call(method: 'GET' | 'POST' | 'PATCH' | 'DELETE', url: string, payload?: unknown) {
  const response = await api.app.inject({
    method,
    url,
    headers: user.headers,
    ...(payload === undefined ? {} : { payload: payload as Record<string, unknown> }),
  });
  return {
    status: response.statusCode,
    body: response.body === '' ? null : response.json<unknown>(),
  };
}

describe('responses match the shared contracts', () => {
  it('covers the jobs and user endpoints the web app calls', async () => {
    expect(currentUserSchema.safeParse((await call('GET', '/api/v1/me')).body).success).toBe(true);

    const created = await call('POST', '/api/v1/jobs', {
      title: 'Contract Engineer',
      company: 'Acme',
      url: 'https://jobs.example.com/contract',
      location: 'Bengaluru',
    });
    const result = createJobResultSchema.parse(created.body);
    const id = result.job.id;

    const duplicate = await call('POST', '/api/v1/jobs', {
      title: 'Contract Engineer',
      company: 'Acme',
      url: 'https://www.jobs.example.com/contract/?utm_source=x',
    });
    expect(createJobResultSchema.parse(duplicate.body)).toMatchObject({ duplicate: true });

    jobSchema.parse((await call('GET', `/api/v1/jobs/${id}`)).body);
    jobSchema.parse((await call('PATCH', `/api/v1/jobs/${id}`, { notes: 'n' })).body);
    jobSchema.parse(
      (await call('POST', `/api/v1/jobs/${id}/move`, { stage: 'applied', afterId: null })).body,
    );
    for (const sort of ['updated-desc', 'created-desc', 'company-asc', 'board']) {
      jobPageSchema.parse((await call('GET', `/api/v1/jobs?sort=${sort}&q=contract`)).body);
    }
    const lookup = await call('GET', '/api/v1/jobs/lookup?company=Acme&title=Contract%20Engineer');
    expect(jobLookupResultSchema.parse(lookup.body).match?.kind).toBe('similar');

    const events = jobEventListSchema.parse((await call('GET', `/api/v1/jobs/${id}/events`)).body);
    expect(events.items.map((event) => event.type)).toEqual(['stage-changed', 'created']);

    expect((await call('DELETE', `/api/v1/jobs/${id}`)).status).toBe(204);
  });

  it('covers the extension token endpoints', async () => {
    const code = extensionCodeSchema.parse((await call('POST', '/api/v1/extension/codes')).body);
    const exchanged = await api.app.inject({
      method: 'POST',
      url: '/api/v1/extension/token',
      payload: { grantType: 'code', code: code.code },
    });
    const tokens = extensionTokensSchema.parse(exchanged.json<unknown>());
    const refreshed = await api.app.inject({
      method: 'POST',
      url: '/api/v1/extension/token',
      payload: { grantType: 'refresh', refreshToken: tokens.refreshToken },
    });
    extensionTokensSchema.parse(refreshed.json<unknown>());
  });

  it('returns problem+json for every kind of error', async () => {
    const missing = await call('GET', `/api/v1/jobs/${crypto.randomUUID()}`);
    const invalid = await call('POST', '/api/v1/jobs', { title: '' });
    const signedOut = await api.app.inject({ method: 'GET', url: '/api/v1/me' });
    const crossSite = await api.app.inject({
      method: 'POST',
      url: '/api/v1/jobs',
      headers: { ...user.headers, origin: 'https://evil.example' },
      payload: { title: 'x', company: 'y' },
    });
    expect(crossSite.headers['content-type']).toContain('application/problem+json');

    const problems = [missing.body, invalid.body, signedOut.json(), crossSite.json()].map(
      (body: unknown) => problemSchema.parse(body),
    );
    expect(problems.map((problem) => problem.status)).toEqual([404, 400, 401, 403]);
    expect(problems.every((problem) => problem.requestId !== undefined)).toBe(true);
    expect(problems[1]?.errors?.map((error) => error.path)).toContain('body.title');
    expect(WEB_ORIGIN).not.toBe('https://evil.example');
  });
});
