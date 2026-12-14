import { describe, expect, it } from 'vitest';

import { assertLocalDatabase, isLocalDatabase } from './local-only.ts';

describe('assertLocalDatabase', () => {
  it('allows local hosts', () => {
    expect(isLocalDatabase('postgres://u:p@localhost:54320/db')).toBe(true);
    expect(isLocalDatabase('postgres://u:p@127.0.0.1:54320/db')).toBe(true);
    expect(() => {
      assertLocalDatabase('postgres://u:p@localhost:54320/db', false);
    }).not.toThrow();
  });

  it('refuses a remote host unless explicitly allowed', () => {
    const remote = 'postgres://u:p@db.example.com:5432/db';
    expect(() => {
      assertLocalDatabase(remote, false);
    }).toThrow(/Refusing/u);
    expect(() => {
      assertLocalDatabase(remote, true);
    }).not.toThrow();
  });
});
