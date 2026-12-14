import { describe, expect, it } from 'vitest';
import { normalizeWhitespace, unlessPlaceholder } from './text.ts';

describe('normalizeWhitespace', () => {
  it('collapses runs of whitespace and trims', () => {
    expect(normalizeWhitespace('  Senior\n\t Engineer  ')).toBe('Senior Engineer');
  });

  it('turns non-breaking spaces into plain spaces', () => {
    expect(normalizeWhitespace('Notice period')).toBe('Notice period');
  });

  it('folds full-width characters with NFKC', () => {
    expect(normalizeWhitespace('ＣＴＣ')).toBe('CTC');
  });
});

describe('unlessPlaceholder', () => {
  it('drops the values boards show for "none"', () => {
    for (const value of ['-', '--', 'N/A', 'NA', 'Not disclosed', 'Not Mentioned', ' none ']) {
      expect(unlessPlaceholder(value)).toBeUndefined();
    }
    expect(unlessPlaceholder(undefined)).toBeUndefined();
    expect(unlessPlaceholder('Pune')).toBe('Pune');
  });
});
