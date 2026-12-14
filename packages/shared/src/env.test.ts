import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { EnvValidationError, parseEnv } from './env.ts';

const schema = z.object({
  API_PORT: z.coerce.number().int().positive(),
  DATABASE_URL: z.url(),
});

describe('parseEnv', () => {
  it('returns typed values when the environment is valid', () => {
    const env = parseEnv(schema, { API_PORT: '3000', DATABASE_URL: 'postgres://localhost/db' });
    expect(env).toEqual({ API_PORT: 3000, DATABASE_URL: 'postgres://localhost/db' });
  });

  it('lists every invalid variable by name', () => {
    expect(() => parseEnv(schema, { API_PORT: 'abc' })).toThrow(EnvValidationError);
    try {
      parseEnv(schema, { API_PORT: 'abc' });
    } catch (error) {
      const issues = (error as EnvValidationError).issues.join('\n');
      expect(issues).toContain('API_PORT');
      expect(issues).toContain('DATABASE_URL');
    }
  });

  it('never includes the rejected value in the error message', () => {
    const secret = 'postgres-password-that-is-not-a-url';
    expect(() => parseEnv(schema, { API_PORT: '3000', DATABASE_URL: secret })).toThrow(
      expect.not.objectContaining({ message: expect.stringContaining(secret) as unknown }),
    );
  });
});
