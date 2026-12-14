import { EXTENSION_TOKEN_TTL } from '@trackfill/shared';
import { describe, expect, it } from 'vitest';

import { UnauthenticatedError } from '../errors.ts';
import { createHarness, userId } from '../testing/fakes.ts';

const alice = userId(1);
const bob = userId(2);

async function connect(harness = createHarness(), user = alice) {
  const { code } = await harness.extensionAuth.issueCode(user);
  const tokens = await harness.extensionAuth.exchange({ grantType: 'code', code });
  return { harness, tokens };
}

describe('extension auth', () => {
  it('exchanges a one-time code for working tokens', async () => {
    const harness = createHarness();
    const issued = await harness.extensionAuth.issueCode(alice);
    expect(issued.code).toMatch(/^[\w-]{43}$/u);
    expect(new Date(issued.expiresAt).getTime() - harness.clock.now().getTime()).toBe(60_000);

    const tokens = await harness.extensionAuth.exchange({ grantType: 'code', code: issued.code });
    expect(await harness.extensionAuth.authenticate(tokens.accessToken)).toBe(alice);
    expect(Date.parse(tokens.accessTokenExpiresAt) - harness.clock.now().getTime()).toBe(
      EXTENSION_TOKEN_TTL.accessSeconds * 1000,
    );
    // Only hashes are stored.
    const stored = [...harness.extensionTokens.rows.values()].map((row) => row.tokenHash);
    expect(stored).not.toContain(tokens.accessToken);
    expect(stored).not.toContain(tokens.refreshToken);
    expect([...harness.extensionTokens.codes.entries.keys()]).not.toContain(issued.code);
  });

  it('accepts a code once', async () => {
    const harness = createHarness();
    const { code } = await harness.extensionAuth.issueCode(alice);
    await harness.extensionAuth.exchange({ grantType: 'code', code });
    await expect(harness.extensionAuth.exchange({ grantType: 'code', code })).rejects.toThrow(
      UnauthenticatedError,
    );
  });

  it('expires access tokens after 15 minutes', async () => {
    const { harness, tokens } = await connect();
    harness.clock.advance(EXTENSION_TOKEN_TTL.accessSeconds * 1000 - 1);
    expect(await harness.extensionAuth.authenticate(tokens.accessToken)).toBe(alice);
    harness.clock.advance(1);
    expect(await harness.extensionAuth.authenticate(tokens.accessToken)).toBeNull();
  });

  it('never accepts a refresh token as an access token, or the other way round', async () => {
    const { harness, tokens } = await connect();
    expect(await harness.extensionAuth.authenticate(tokens.refreshToken)).toBeNull();
    await expect(
      harness.extensionAuth.exchange({ grantType: 'refresh', refreshToken: tokens.accessToken }),
    ).rejects.toThrow(UnauthenticatedError);
  });

  it('rotates refresh tokens', async () => {
    const { harness, tokens } = await connect();
    harness.clock.advance(20 * 60 * 1000);
    const next = await harness.extensionAuth.exchange({
      grantType: 'refresh',
      refreshToken: tokens.refreshToken,
    });
    expect(next.refreshToken).not.toBe(tokens.refreshToken);
    expect(await harness.extensionAuth.authenticate(next.accessToken)).toBe(alice);
  });

  it('revokes the whole sign-in when a spent refresh token is reused', async () => {
    const { harness, tokens } = await connect();
    const next = await harness.extensionAuth.exchange({
      grantType: 'refresh',
      refreshToken: tokens.refreshToken,
    });
    await expect(
      harness.extensionAuth.exchange({ grantType: 'refresh', refreshToken: tokens.refreshToken }),
    ).rejects.toThrow(UnauthenticatedError);
    expect(await harness.extensionAuth.authenticate(next.accessToken)).toBeNull();
    await expect(
      harness.extensionAuth.exchange({ grantType: 'refresh', refreshToken: next.refreshToken }),
    ).rejects.toThrow(UnauthenticatedError);
  });

  it('treats a concurrent refresh that lost the race as reuse', async () => {
    const { harness, tokens } = await connect();
    const repository = harness.extensionTokens.repository;
    const row = [...harness.extensionTokens.rows.values()].find(
      (token) => token.kind === 'refresh',
    );
    if (row === undefined) throw new Error('no refresh token');
    // Another request marks it used between our read and our update.
    const original = repository.findByHash.bind(repository);
    repository.findByHash = async (hash) => {
      const found = await original(hash);
      await repository.markUsed(alice, row.id, harness.clock.now());
      return found;
    };
    await expect(
      harness.extensionAuth.exchange({ grantType: 'refresh', refreshToken: tokens.refreshToken }),
    ).rejects.toThrow(UnauthenticatedError);
    expect(harness.extensionTokens.rows.get(row.id)?.revokedAt).not.toBeNull();
  });

  it('expires refresh tokens after 30 days', async () => {
    const { harness, tokens } = await connect();
    harness.clock.advance(EXTENSION_TOKEN_TTL.refreshSeconds * 1000);
    await expect(
      harness.extensionAuth.exchange({ grantType: 'refresh', refreshToken: tokens.refreshToken }),
    ).rejects.toThrow(UnauthenticatedError);
  });

  it('signs one extension out without touching another', async () => {
    const harness = createHarness();
    const first = await connect(harness);
    const second = await connect(harness);
    await harness.extensionAuth.revoke(first.tokens.refreshToken);
    await harness.extensionAuth.revoke(first.tokens.accessToken); // ignored: not a refresh token
    await harness.extensionAuth.revoke('x'.repeat(43)); // ignored: unknown
    expect(await harness.extensionAuth.authenticate(first.tokens.accessToken)).toBeNull();
    expect(await harness.extensionAuth.authenticate(second.tokens.accessToken)).toBe(alice);
  });

  it("revokes all of one user's tokens and nobody else's", async () => {
    const harness = createHarness();
    const mine = await connect(harness, alice);
    const theirs = await connect(harness, bob);
    await harness.extensionAuth.revokeAll(alice);
    expect(await harness.extensionAuth.authenticate(mine.tokens.accessToken)).toBeNull();
    await expect(
      harness.extensionAuth.exchange({
        grantType: 'refresh',
        refreshToken: mine.tokens.refreshToken,
      }),
    ).rejects.toThrow(UnauthenticatedError);
    expect(await harness.extensionAuth.authenticate(theirs.tokens.accessToken)).toBe(bob);
  });
});
