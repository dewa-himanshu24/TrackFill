import { describe, expect, it } from 'vitest';
import { normalizeWhitespace } from './text.ts';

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
