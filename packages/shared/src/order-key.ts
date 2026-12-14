/**
 * Fractional order keys for kanban cards (ADR 0008).
 *
 * A key is a base-62 fraction written without the leading "0.": "V" is 0.5, "0V" is 0.0078.
 * Keys compare with plain byte order (Postgres `COLLATE "C"`), because the alphabet below is in
 * ASCII order. A key never ends with "0", so there is always room between two keys.
 */
const DIGITS = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz';
const BASE = DIGITS.length;

export class OrderKeyError extends Error {
  override name = 'OrderKeyError';
}

function digitAt(key: string, index: number): number {
  const char = key[index];
  if (char === undefined) return 0;
  const value = DIGITS.indexOf(char);
  if (value === -1)
    throw new OrderKeyError(`Invalid character in order key: ${JSON.stringify(key)}`);
  return value;
}

export function isValidOrderKey(key: string): boolean {
  return /^[0-9A-Za-z]*[1-9A-Za-z]$/u.test(key);
}

function assertValid(key: string): void {
  if (!isValidOrderKey(key)) throw new OrderKeyError(`Invalid order key: ${JSON.stringify(key)}`);
}

/** Midpoint of fractions `a` (may be "" for 0) and `b` (null for 1); assumes a < b. */
function midpoint(a: string, b: string | null): string {
  if (b !== null) {
    let shared = 0;
    while (shared < b.length && (a[shared] ?? '0') === b[shared]) shared += 1;
    if (shared > 0) return b.slice(0, shared) + midpoint(a.slice(shared), b.slice(shared));
  }
  const low = digitAt(a, 0);
  const high = b === null ? BASE : digitAt(b, 0);
  if (high - low > 1) return DIGITS.charAt(Math.round((low + high) / 2));
  if (b !== null && b.length > 1) return b.slice(0, 1);
  return DIGITS.charAt(low) + midpoint(a.slice(1), null);
}

/**
 * Returns a key that sorts strictly between `before` and `after`.
 * Pass null for `before` to place at the start and null for `after` to place at the end.
 */
export function orderKeyBetween(before: string | null, after: string | null): string {
  if (before !== null) assertValid(before);
  if (after !== null) assertValid(after);
  if (before !== null && after !== null && before >= after) {
    throw new OrderKeyError(`Order keys out of order: ${before} >= ${after}`);
  }
  return midpoint(before ?? '', after);
}
