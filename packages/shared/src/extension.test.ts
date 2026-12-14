import { describe, expect, it } from 'vitest';

import {
  connectMessageSchema,
  connectReplySchema,
  extensionTokenRequestSchema,
} from './extension.ts';
import { jobLookupQuerySchema } from './jobs.ts';

const SECRET = 'a'.repeat(43);

describe('extension contracts', () => {
  it('accepts both token grants and rejects malformed secrets', () => {
    expect(extensionTokenRequestSchema.parse({ grantType: 'code', code: SECRET })).toEqual({
      grantType: 'code',
      code: SECRET,
    });
    expect(
      extensionTokenRequestSchema.safeParse({ grantType: 'refresh', refreshToken: SECRET }).success,
    ).toBe(true);
    expect(
      extensionTokenRequestSchema.safeParse({ grantType: 'code', code: 'short' }).success,
    ).toBe(false);
    expect(
      extensionTokenRequestSchema.safeParse({ grantType: 'code', code: `${'a'.repeat(42)}!` })
        .success,
    ).toBe(false);
  });

  it('parses the connect message and its replies', () => {
    expect(
      connectMessageSchema.safeParse({ type: 'trackfill/connect', code: SECRET }).success,
    ).toBe(true);
    expect(connectMessageSchema.safeParse({ type: 'other', code: SECRET }).success).toBe(false);
    expect(connectReplySchema.parse({ ok: false, reason: 'no-consent' })).toEqual({
      ok: false,
      reason: 'no-consent',
    });
  });
});

describe('jobLookupQuerySchema', () => {
  it('needs a url, or company and title together', () => {
    expect(jobLookupQuerySchema.safeParse({ url: 'https://example.com/jobs/1' }).success).toBe(
      true,
    );
    expect(jobLookupQuerySchema.safeParse({ company: 'Acme', title: 'Engineer' }).success).toBe(
      true,
    );
    expect(jobLookupQuerySchema.safeParse({ company: 'Acme' }).success).toBe(false);
    expect(jobLookupQuerySchema.safeParse({ url: 'javascript:alert(1)' }).success).toBe(false);
  });
});
