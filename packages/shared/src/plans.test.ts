import { describe, expect, it } from 'vitest';

import { canAddActiveJob, PLAN_LIMITS, priceFor, PRICES } from './plans.ts';

describe('plans', () => {
  it('lets a free user add up to 30 active jobs, and Pro any number', () => {
    expect(canAddActiveJob('free', 29)).toBe(true);
    expect(canAddActiveJob('free', 30)).toBe(false);
    expect(canAddActiveJob('free', 31)).toBe(false);
    expect(canAddActiveJob('pro', 10_000)).toBe(true);
  });

  it('matches the brief', () => {
    expect(PLAN_LIMITS.free).toMatchObject({
      activeJobs: 30,
      aiDraftsPerMonth: 5,
      matchScoresPerMonth: 3,
    });
    expect(PLAN_LIMITS.pro).toMatchObject({ activeJobs: null, aiDraftsPerMonth: 200, stats: true });
    expect(priceFor('IN', 'monthly')?.price).toEqual({ amountMinor: '24900', currency: 'INR' });
    expect(priceFor('IN', 'pass')?.price.amountMinor).toBe('59900');
    expect(priceFor('IN', 'yearly')?.price.amountMinor).toBe('149900');
  });

  it('offers no US checkout yet', () => {
    expect(PRICES.US.every((entry) => !entry.available)).toBe(true);
    expect(priceFor('US', 'pass')).toBeUndefined();
  });
});
