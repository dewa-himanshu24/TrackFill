import { describe, expect, it } from 'vitest';

import { JobReadOnlyError, PlanLimitError } from '../errors.ts';
import type { JobAccess } from '../repositories/plan-queries.ts';
import { assertCanAddActive, assertCanMove, assertEditable, isReadOnly } from './job-access.ts';

const free = (activeCount: number, editable: string[] = []): JobAccess => ({
  pro: false,
  activeCount,
  editable: new Set(editable),
});
const pro: JobAccess = { pro: true };

describe('job access', () => {
  it('lets free users add active jobs up to 30', () => {
    expect(() => {
      assertCanAddActive(free(29));
    }).not.toThrow();
    expect(() => {
      assertCanAddActive(free(30));
    }).toThrow(PlanLimitError);
    expect(() => {
      assertCanAddActive(free(31));
    }).toThrow(PlanLimitError);
    expect(() => {
      assertCanAddActive(pro);
    }).not.toThrow();
  });

  it('makes active jobs outside the editable set read-only, never archived ones', () => {
    const access = free(31, ['a']);
    expect(isReadOnly(access, { id: 'a', stage: 'saved' })).toBe(false);
    expect(isReadOnly(access, { id: 'b', stage: 'applied' })).toBe(true);
    expect(isReadOnly(access, { id: 'c', stage: 'archived' })).toBe(false);
    expect(isReadOnly(pro, { id: 'b', stage: 'applied' })).toBe(false);
    expect(() => {
      assertEditable(access, { id: 'b', stage: 'applied' });
    }).toThrow(JobReadOnlyError);
  });

  it('always allows archiving, and unarchiving only under the limit', () => {
    const access = free(30, ['a']);
    expect(() => {
      assertCanMove(access, { id: 'b', stage: 'saved' }, 'archived');
    }).not.toThrow();
    expect(() => {
      assertCanMove(access, { id: 'b', stage: 'saved' }, 'applied');
    }).toThrow(JobReadOnlyError);
    expect(() => {
      assertCanMove(access, { id: 'a', stage: 'saved' }, 'applied');
    }).not.toThrow();
    expect(() => {
      assertCanMove(access, { id: 'z', stage: 'archived' }, 'saved');
    }).toThrow(PlanLimitError);
    expect(() => {
      assertCanMove(free(29), { id: 'z', stage: 'archived' }, 'saved');
    }).not.toThrow();
  });
});
