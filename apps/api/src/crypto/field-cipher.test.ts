import { randomBytes } from 'node:crypto';

import { describe, expect, it } from 'vitest';

import { createFieldCipher, DecryptionError, KeyringError, parseKeyring } from './field-cipher.ts';

const key = () => randomBytes(32).toString('base64');

describe('parseKeyring', () => {
  it('reads versioned keys and encrypts with the highest version', () => {
    const keyring = parseKeyring(`1:${key()}, 3:${key()},2:${key()}`);
    expect(keyring.currentVersion).toBe(3);
    expect([...keyring.keys.keys()].sort()).toEqual([1, 2, 3]);
  });

  it('refuses malformed, short, zero and repeated keys without echoing them', () => {
    const secret = key();
    for (const value of [
      '',
      secret,
      `1:${randomBytes(16).toString('base64')}`,
      `0:${secret}`,
      `1:${secret},1:${key()}`,
    ]) {
      expect(() => parseKeyring(value)).toThrow(KeyringError);
      try {
        parseKeyring(value);
      } catch (error) {
        expect((error as Error).message).not.toContain(secret);
      }
    }
  });
});

describe('field cipher', () => {
  it('round-trips with a fresh IV each time', () => {
    const cipher = createFieldCipher(parseKeyring(`1:${key()}`));
    const first = cipher.encrypt('{"amountMinor":"125000000","currency":"INR"}', 'u1:currentCtc');
    const second = cipher.encrypt('{"amountMinor":"125000000","currency":"INR"}', 'u1:currentCtc');
    expect(first).not.toBe(second);
    expect(first).not.toContain('125000000');
    expect(cipher.decrypt(first, 'u1:currentCtc', 1)).toContain('125000000');
  });

  it('fails when the value is moved to another user or field, or tampered with', () => {
    const cipher = createFieldCipher(parseKeyring(`1:${key()}`));
    const value = cipher.encrypt('secret', 'u1:currentCtc');
    expect(() => cipher.decrypt(value, 'u2:currentCtc', 1)).toThrow(DecryptionError);
    expect(() => cipher.decrypt(value, 'u1:expectedCtc', 1)).toThrow(DecryptionError);
    const bytes = Buffer.from(value, 'base64');
    bytes[14] = (bytes[14] ?? 0) ^ 1;
    expect(() => cipher.decrypt(bytes.toString('base64'), 'u1:currentCtc', 1)).toThrow(
      DecryptionError,
    );
    expect(() => cipher.decrypt('AAAA', 'u1:currentCtc', 1)).toThrow(DecryptionError);
  });

  it('decrypts values written with an older key after rotation', () => {
    const oldKey = key();
    const before = createFieldCipher(parseKeyring(`1:${oldKey}`));
    const value = before.encrypt('secret', 'u1:x');
    const after = createFieldCipher(parseKeyring(`1:${oldKey},2:${key()}`));
    expect(after.currentVersion).toBe(2);
    expect(after.decrypt(value, 'u1:x', 1)).toBe('secret');
    expect(() => after.decrypt(value, 'u1:x', 2)).toThrow(DecryptionError);
    expect(() => after.decrypt(value, 'u1:x', 9)).toThrow(DecryptionError);
  });
});
