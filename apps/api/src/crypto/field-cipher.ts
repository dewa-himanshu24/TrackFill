/**
 * Encrypts sensitive profile fields with AES-256-GCM (ADR 0014). Each value gets a fresh 12-byte
 * IV and is stored as base64(iv ‖ ciphertext ‖ tag). The caller passes associated data (user id and
 * field name), so a value copied into another row or column fails to decrypt.
 */
import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';

const ALGORITHM = 'aes-256-gcm';
const IV_BYTES = 12;
const TAG_BYTES = 16;
const KEY_BYTES = 32;

/** Versioned keys; the highest version encrypts, any listed version decrypts. */
export interface Keyring {
  readonly currentVersion: number;
  readonly keys: ReadonlyMap<number, Buffer>;
}

export class KeyringError extends Error {
  override name = 'KeyringError';
}

/** Parses `"1:<base64 32 bytes>,2:<…>"`. Throws without echoing key material. */
export function parseKeyring(value: string): Keyring {
  const keys = new Map<number, Buffer>();
  for (const entry of value
    .split(',')
    .map((part) => part.trim())
    .filter(Boolean)) {
    const match = /^(\d{1,4}):([A-Za-z0-9+/]+={0,2})$/u.exec(entry);
    if (match === null) throw new KeyringError('Each key must look like <version>:<base64>');
    const version = Number(match[1]);
    const key = Buffer.from(match[2] ?? '', 'base64');
    if (version < 1) throw new KeyringError('Key versions start at 1');
    if (key.length !== KEY_BYTES)
      throw new KeyringError(`Key ${version.toString()} is not 32 bytes`);
    if (keys.has(version)) throw new KeyringError(`Key ${version.toString()} is listed twice`);
    keys.set(version, key);
  }
  if (keys.size === 0) throw new KeyringError('At least one key is required');
  return { currentVersion: Math.max(...keys.keys()), keys };
}

export class DecryptionError extends Error {
  override name = 'DecryptionError';
}

export interface FieldCipher {
  readonly currentVersion: number;
  encrypt(plaintext: string, associatedData: string): string;
  decrypt(ciphertext: string, associatedData: string, keyVersion: number): string;
}

export function createFieldCipher(keyring: Keyring): FieldCipher {
  const keyFor = (version: number) => {
    const key = keyring.keys.get(version);
    if (key === undefined) throw new DecryptionError(`No key with version ${version.toString()}`);
    return key;
  };
  return {
    currentVersion: keyring.currentVersion,
    encrypt(plaintext, associatedData) {
      const iv = randomBytes(IV_BYTES);
      const cipher = createCipheriv(ALGORITHM, keyFor(keyring.currentVersion), iv);
      cipher.setAAD(Buffer.from(associatedData, 'utf8'));
      const body = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
      return Buffer.concat([iv, body, cipher.getAuthTag()]).toString('base64');
    },
    decrypt(ciphertext, associatedData, keyVersion) {
      const bytes = Buffer.from(ciphertext, 'base64');
      if (bytes.length < IV_BYTES + TAG_BYTES) throw new DecryptionError('Ciphertext is too short');
      const decipher = createDecipheriv(ALGORITHM, keyFor(keyVersion), bytes.subarray(0, IV_BYTES));
      decipher.setAAD(Buffer.from(associatedData, 'utf8'));
      decipher.setAuthTag(bytes.subarray(bytes.length - TAG_BYTES));
      try {
        const body = bytes.subarray(IV_BYTES, bytes.length - TAG_BYTES);
        return Buffer.concat([decipher.update(body), decipher.final()]).toString('utf8');
      } catch {
        throw new DecryptionError('Ciphertext failed authentication');
      }
    },
  };
}
