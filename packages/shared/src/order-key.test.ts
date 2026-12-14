import { describe, expect, it } from 'vitest';

import { isValidOrderKey, OrderKeyError, orderKeyBetween } from './order-key.ts';

/** Byte-order comparison, the same as Postgres COLLATE "C". */
const byteLess = (a: string, b: string) => Buffer.compare(Buffer.from(a), Buffer.from(b)) < 0;

function expectBetween(before: string | null, after: string | null): string {
  const key = orderKeyBetween(before, after);
  expect(isValidOrderKey(key)).toBe(true);
  if (before !== null) expect(byteLess(before, key)).toBe(true);
  if (after !== null) expect(byteLess(key, after)).toBe(true);
  return key;
}

describe('orderKeyBetween', () => {
  it('creates a first key in the middle of the range', () => {
    expect(orderKeyBetween(null, null)).toBe('V');
  });

  it('places keys before, after and between existing keys', () => {
    expectBetween(null, 'V');
    expectBetween('V', null);
    expectBetween('V', 'W');
    expectBetween('V', 'V1');
    expectBetween('0V', '1');
    expectBetween('z', null);
  });

  it('keeps finding room when inserting repeatedly at the same spot', () => {
    let low = 'A';
    const high = 'B';
    for (let i = 0; i < 200; i += 1) low = expectBetween(low, high);
    let top = 'A';
    for (let i = 0; i < 200; i += 1) top = expectBetween(null, top);
    let bottom = 'A';
    for (let i = 0; i < 200; i += 1) bottom = expectBetween(bottom, null);
  });

  it('keeps a long list in order under random inserts', () => {
    const keys: string[] = [];
    let seed = 42;
    const random = () => {
      seed = (seed * 1_103_515_245 + 12_345) % 2_147_483_648;
      return seed / 2_147_483_648;
    };
    for (let i = 0; i < 1000; i += 1) {
      const index = Math.floor(random() * (keys.length + 1));
      keys.splice(index, 0, expectBetween(keys[index - 1] ?? null, keys[index] ?? null));
    }
    const sorted = [...keys].sort((a, b) => Buffer.compare(Buffer.from(a), Buffer.from(b)));
    expect(sorted).toEqual(keys);
    expect(Math.max(...keys.map((key) => key.length))).toBeLessThan(12);
  });

  it('rejects invalid or out-of-order keys', () => {
    expect(() => orderKeyBetween('B', 'A')).toThrow(OrderKeyError);
    expect(() => orderKeyBetween('A', 'A')).toThrow(OrderKeyError);
    expect(() => orderKeyBetween('A0', null)).toThrow(OrderKeyError);
    expect(() => orderKeyBetween('a-b', null)).toThrow(OrderKeyError);
    expect(() => orderKeyBetween('', null)).toThrow(OrderKeyError);
  });
});
