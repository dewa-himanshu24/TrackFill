import type { Job, JobStage } from '@trackfill/shared';
import { describe, expect, it } from 'vitest';

import { applyMove, groupByStage, isNoOp, placementForDrop } from './board-model.ts';

let next = 0;
function job(title: string, stage: JobStage, position: string, extra: Partial<Job> = {}): Job {
  next += 1;
  return {
    id: `0193f1a0-0000-7000-8000-${next.toString(16).padStart(12, '0')}`,
    source: 'manual',
    url: null,
    title,
    company: 'Acme',
    location: null,
    salaryText: null,
    expText: null,
    description: null,
    notes: null,
    stage,
    position,
    appliedAt: null,
    archivedAt: null,
    createdAt: '2026-12-14T10:00:00.000Z',
    updatedAt: '2026-12-14T10:00:00.000Z',
    ...extra,
  } as Job;
}

const titles = (jobs: Job[]) => jobs.map((item) => item.title);
const now = new Date('2026-12-15T09:00:00.000Z');

describe('groupByStage', () => {
  it('puts every stage in board order, sorted by position', () => {
    const columns = groupByStage([
      job('B', 'saved', 'b'),
      job('A', 'saved', 'a'),
      job('X', 'offer', 'V'),
    ]);
    expect(Object.keys(columns)).toEqual([
      'saved',
      'applied',
      'assessment',
      'interview',
      'offer',
      'rejected',
      'archived',
    ]);
    expect(titles(columns.saved)).toEqual(['A', 'B']);
    expect(titles(columns.offer)).toEqual(['X']);
  });
});

describe('applyMove', () => {
  const a = job('A', 'saved', 'a');
  const b = job('B', 'saved', 'b');
  const c = job('C', 'saved', 'c');
  const x = job('X', 'applied', 'V');
  const all = [a, b, c, x];

  it('reorders within a column', () => {
    const moved = applyMove(all, c.id, { stage: 'saved', afterId: a.id }, now);
    expect(titles(groupByStage(moved).saved)).toEqual(['A', 'C', 'B']);
    expect(
      applyMove(all, a.id, { stage: 'saved', afterId: c.id }, now).find((j) => j.id === a.id)
        ?.appliedAt,
    ).toBeNull();
  });

  it('moves to the top of another column and sets the stage timestamps', () => {
    const moved = applyMove(all, a.id, { stage: 'applied', afterId: null }, now);
    const columns = groupByStage(moved);
    expect(titles(columns.applied)).toEqual(['A', 'X']);
    expect(columns.applied[0]).toMatchObject({
      appliedAt: now.toISOString(),
      updatedAt: now.toISOString(),
    });
  });

  it('sets and clears archivedAt', () => {
    const archived = applyMove(all, b.id, { stage: 'archived', afterId: null }, now);
    expect(archived.find((j) => j.id === b.id)?.archivedAt).toBe(now.toISOString());
    const restored = applyMove(archived, b.id, { stage: 'saved', afterId: null }, now);
    expect(restored.find((j) => j.id === b.id)?.archivedAt).toBeNull();
  });

  it('leaves the list alone for an unknown job', () => {
    expect(applyMove(all, 'missing', { stage: 'offer', afterId: null }, now)).toEqual(all);
  });
});

describe('placementForDrop', () => {
  const a = job('A', 'saved', 'a');
  const b = job('B', 'saved', 'b');
  const x = job('X', 'interview', 'V');
  const columns = groupByStage([a, b, x]);

  it('drops onto a column at its end', () => {
    expect(placementForDrop(columns, a.id, { id: 'interview', below: false })).toEqual({
      stage: 'interview',
      afterId: x.id,
    });
    expect(placementForDrop(columns, a.id, { id: 'offer', below: false })).toEqual({
      stage: 'offer',
      afterId: null,
    });
  });

  it('drops before or after a card depending on where the pointer ends', () => {
    expect(placementForDrop(columns, x.id, { id: b.id, below: true })).toEqual({
      stage: 'saved',
      afterId: b.id,
    });
    expect(placementForDrop(columns, x.id, { id: b.id, below: false })).toEqual({
      stage: 'saved',
      afterId: a.id,
    });
    expect(placementForDrop(columns, x.id, { id: a.id, below: false })).toEqual({
      stage: 'saved',
      afterId: null,
    });
  });

  it('ignores a drop onto the card itself', () => {
    expect(placementForDrop(columns, a.id, { id: a.id, below: true })).toBeNull();
  });

  it('detects a drop that changes nothing', () => {
    expect(isNoOp(columns, b.id, { stage: 'saved', afterId: a.id })).toBe(true);
    expect(isNoOp(columns, b.id, { stage: 'saved', afterId: null })).toBe(false);
    expect(isNoOp(columns, b.id, { stage: 'offer', afterId: null })).toBe(false);
  });
});
