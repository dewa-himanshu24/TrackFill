import { describe, expect, it } from 'vitest';
import { createConfig } from './eslint.ts';

describe('createConfig', () => {
  const config = createConfig({ tsconfigRootDir: import.meta.dirname, env: 'node' });
  // Only entries without `files` apply to every TypeScript file.
  const globalEntries = config.filter((entry) => entry.files === undefined);
  const rules = Object.assign({}, ...globalEntries.map((entry) => entry.rules ?? {})) as Record<
    string,
    unknown
  >;

  it('turns on the type-aware rules the brief requires', () => {
    for (const rule of [
      '@typescript-eslint/no-floating-promises',
      '@typescript-eslint/no-misused-promises',
      '@typescript-eslint/switch-exhaustiveness-check',
      '@typescript-eslint/no-explicit-any',
    ]) {
      expect(rules[rule], rule).toBe('error');
    }
  });

  it('keeps the size limits as warnings', () => {
    expect(rules['complexity']).toEqual(['warn', 10]);
  });
});
