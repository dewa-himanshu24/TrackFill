import { describe, expect, it } from 'vitest';

import { initialStageTimestamps, JOB_STAGES, transitionStage } from './stages.ts';

const now = new Date('2026-12-14T10:00:00Z');
const earlier = new Date('2026-12-01T10:00:00Z');
const none = { appliedAt: null, archivedAt: null };

describe('transitionStage', () => {
  it('rejects moving a job to the stage it is already in', () => {
    for (const stage of JOB_STAGES) {
      expect(transitionStage(stage, stage, none, now)).toEqual({ ok: false, reason: 'same-stage' });
    }
  });

  it('allows every move between two different stages', () => {
    for (const from of JOB_STAGES) {
      for (const to of JOB_STAGES) {
        if (from !== to) expect(transitionStage(from, to, none, now).ok).toBe(true);
      }
    }
  });

  it('sets appliedAt the first time the job reaches an applied stage', () => {
    expect(transitionStage('saved', 'applied', none, now)).toEqual({
      ok: true,
      timestamps: { appliedAt: now, archivedAt: null },
    });
    expect(transitionStage('saved', 'interview', none, now)).toMatchObject({
      timestamps: { appliedAt: now },
    });
  });

  it('keeps the first appliedAt on later moves, including back to saved', () => {
    const applied = { appliedAt: earlier, archivedAt: null };
    expect(transitionStage('applied', 'interview', applied, now)).toMatchObject({
      timestamps: { appliedAt: earlier },
    });
    expect(transitionStage('applied', 'saved', applied, now)).toMatchObject({
      timestamps: { appliedAt: earlier },
    });
  });

  it('does not set appliedAt when a saved job is archived', () => {
    expect(transitionStage('saved', 'archived', none, now)).toEqual({
      ok: true,
      timestamps: { appliedAt: null, archivedAt: now },
    });
  });

  it('clears archivedAt when a job leaves Archived', () => {
    const archived = { appliedAt: null, archivedAt: earlier };
    expect(transitionStage('archived', 'saved', archived, now)).toEqual({
      ok: true,
      timestamps: { appliedAt: null, archivedAt: null },
    });
  });
});

describe('initialStageTimestamps', () => {
  it('sets timestamps that match the starting stage', () => {
    expect(initialStageTimestamps('saved', now)).toEqual(none);
    expect(initialStageTimestamps('offer', now)).toEqual({ appliedAt: now, archivedAt: null });
    expect(initialStageTimestamps('archived', now)).toEqual({ appliedAt: null, archivedAt: now });
  });
});
