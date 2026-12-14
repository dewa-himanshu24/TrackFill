import { describe, expect, it } from 'vitest';

import {
  createJobInputSchema,
  jobEventSchema,
  listJobsQuerySchema,
  moveJobInputSchema,
  updateJobInputSchema,
} from './jobs.ts';

describe('createJobInputSchema', () => {
  it('fills defaults and trims text', () => {
    const parsed = createJobInputSchema.parse({ title: '  Backend Engineer ', company: 'Acme' });
    expect(parsed).toEqual({
      title: 'Backend Engineer',
      company: 'Acme',
      source: 'manual',
      stage: 'saved',
    });
  });

  it('rejects empty titles, non-http URLs and unknown stages', () => {
    expect(createJobInputSchema.safeParse({ title: ' ', company: 'Acme' }).success).toBe(false);
    expect(
      createJobInputSchema.safeParse({
        title: 'A',
        company: 'B',
        url: 'javascript:alert(1)',
      }).success,
    ).toBe(false);
    expect(
      createJobInputSchema.safeParse({ title: 'A', company: 'B', stage: 'hired' }).success,
    ).toBe(false);
  });
});

describe('updateJobInputSchema', () => {
  it('rejects an empty update', () => {
    expect(updateJobInputSchema.safeParse({}).success).toBe(false);
  });

  it('does not accept stage changes', () => {
    const parsed = updateJobInputSchema.parse({ notes: 'Called recruiter', stage: 'offer' });
    expect(parsed).toEqual({ notes: 'Called recruiter' });
  });
});

describe('moveJobInputSchema', () => {
  it('needs a stage and an explicit afterId', () => {
    expect(moveJobInputSchema.safeParse({ stage: 'applied' }).success).toBe(false);
    expect(moveJobInputSchema.safeParse({ stage: 'applied', afterId: null }).success).toBe(true);
    expect(moveJobInputSchema.safeParse({ stage: 'applied', afterId: 'nope' }).success).toBe(false);
  });
});

describe('listJobsQuerySchema', () => {
  it('coerces the limit and applies defaults', () => {
    expect(listJobsQuerySchema.parse({ limit: '20' })).toEqual({ limit: 20, sort: 'updated-desc' });
    expect(listJobsQuerySchema.safeParse({ limit: '501' }).success).toBe(false);
  });
});

describe('jobEventSchema', () => {
  const base = {
    id: '0193f1a0-0000-7000-8000-000000000000',
    createdAt: '2026-12-14T10:00:00.000Z',
  };

  it('checks the payload against the event type', () => {
    expect(
      jobEventSchema.safeParse({
        ...base,
        type: 'stage-changed',
        payload: { from: 'saved', to: 'applied' },
      }).success,
    ).toBe(true);
    expect(
      jobEventSchema.safeParse({ ...base, type: 'stage-changed', payload: { fields: [] } }).success,
    ).toBe(false);
  });
});
