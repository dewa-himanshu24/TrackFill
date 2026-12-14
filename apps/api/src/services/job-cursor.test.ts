import { describe, expect, it } from 'vitest';

import { decodeCursor } from './job-cursor.ts';

const encode = (value: unknown) => Buffer.from(JSON.stringify(value)).toString('base64url');

describe('decodeCursor', () => {
  it('round-trips each sort shape', () => {
    const id = '0193f1a0-0000-7000-8000-000000000001';
    expect(
      decodeCursor(
        encode({ sort: 'updated-desc', at: '2026-12-14T10:00:00.000Z', id }),
        'updated-desc',
      ),
    ).toEqual({
      sort: 'updated-desc',
      at: new Date('2026-12-14T10:00:00.000Z'),
      id,
    });
    expect(
      decodeCursor(encode({ sort: 'company-asc', company: 'acme', id }), 'company-asc'),
    ).toEqual({
      sort: 'company-asc',
      company: 'acme',
      id,
    });
  });

  it('rejects tampered cursors', () => {
    expect(() =>
      decodeCursor(encode({ sort: 'board', stageRank: 0, position: 'V', id: 'x' }), 'board'),
    ).toThrow();
    expect(() => decodeCursor('%%%', 'board')).toThrow();
  });
});
