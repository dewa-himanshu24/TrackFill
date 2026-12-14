import { createHash, randomBytes } from 'node:crypto';

import {
  EXTENSION_TOKEN_TTL,
  type ExtensionCode,
  type ExtensionTokenRequest,
  type ExtensionTokens,
  type UserId,
  userIdSchema,
} from '@trackfill/shared';

import type { Clock } from '../clock.ts';
import { UnauthenticatedError } from '../errors.ts';
import type { ExtensionCodeStore } from '../extension-codes.ts';
import type { IdGenerator } from '../ids.ts';
import type {
  ExtensionTokenRow,
  ExtensionTokensRepository,
} from '../repositories/extension-tokens-repository.ts';

export interface ExtensionAuthDependencies {
  readonly repository: ExtensionTokensRepository;
  readonly codes: ExtensionCodeStore;
  readonly clock: Clock;
  readonly generateId: IdGenerator;
  /** 32 random bytes, base64url; replaceable in tests. */
  readonly randomSecret?: () => string;
}

/** The extension's sign-in (PROMPT.md §7.5, ADR 0011). */
export interface ExtensionAuthService {
  /** A one-time code for the signed-in web user to hand to the extension. */
  issueCode(userId: UserId): Promise<ExtensionCode>;
  /** Exchanges a code, or rotates a refresh token, for a new token pair. */
  exchange(request: ExtensionTokenRequest): Promise<ExtensionTokens>;
  /** The user of a valid access token, or null. */
  authenticate(accessToken: string): Promise<UserId | null>;
  /** Signs the extension out: revokes the refresh token's family. Unknown tokens are ignored. */
  revoke(refreshToken: string): Promise<void>;
  /** Revokes every extension token of the user (web sign-out, account deletion). */
  revokeAll(userId: UserId): Promise<void>;
}

const secret = () => randomBytes(32).toString('base64url');
const hash = (value: string) => createHash('sha256').update(value).digest('base64url');
const addSeconds = (date: Date, seconds: number) => new Date(date.getTime() + seconds * 1000);

const invalidGrant = () =>
  new UnauthenticatedError('The code or refresh token is invalid or expired');

function isLive(row: ExtensionTokenRow, kind: ExtensionTokenRow['kind'], now: Date): boolean {
  return row.kind === kind && row.revokedAt === null && row.expiresAt > now;
}

async function issueTokens(
  deps: ExtensionAuthDependencies,
  userId: UserId,
  familyId: string,
): Promise<ExtensionTokens> {
  const now = deps.clock.now();
  const randomSecret = deps.randomSecret ?? secret;
  const accessToken = randomSecret();
  const refreshToken = randomSecret();
  const accessExpiresAt = addSeconds(now, EXTENSION_TOKEN_TTL.accessSeconds);
  const refreshExpiresAt = addSeconds(now, EXTENSION_TOKEN_TTL.refreshSeconds);
  const token = (kind: ExtensionTokenRow['kind'], value: string, expiresAt: Date) => ({
    id: deps.generateId(),
    userId,
    familyId,
    kind,
    tokenHash: hash(value),
    expiresAt,
    createdAt: now,
  });
  await deps.repository.insert([
    token('access', accessToken, accessExpiresAt),
    token('refresh', refreshToken, refreshExpiresAt),
  ]);
  return {
    accessToken,
    accessTokenExpiresAt: accessExpiresAt.toISOString(),
    refreshToken,
    refreshTokenExpiresAt: refreshExpiresAt.toISOString(),
  };
}

async function rotate(deps: ExtensionAuthDependencies, refreshToken: string) {
  const { repository, clock } = deps;
  const now = clock.now();
  const row = await repository.findByHash(hash(refreshToken));
  if (row === undefined || !isLive(row, 'refresh', now)) throw invalidGrant();
  const userId = userIdSchema.parse(row.userId);
  // A spent refresh token presented again has leaked: end the whole sign-in.
  if (row.usedAt !== null || !(await repository.markUsed(userId, row.id, now))) {
    await repository.revokeFamily(userId, row.familyId, now);
    throw invalidGrant();
  }
  return issueTokens(deps, userId, row.familyId);
}

export function createExtensionAuthService(deps: ExtensionAuthDependencies): ExtensionAuthService {
  const { repository, codes, clock, generateId } = deps;
  return {
    async issueCode(userId) {
      const code = (deps.randomSecret ?? secret)();
      await codes.save(hash(code), userId, EXTENSION_TOKEN_TTL.codeSeconds);
      return {
        code,
        expiresAt: addSeconds(clock.now(), EXTENSION_TOKEN_TTL.codeSeconds).toISOString(),
      };
    },

    async exchange(request) {
      if (request.grantType === 'refresh') return rotate(deps, request.refreshToken);
      const userId = await codes.take(hash(request.code));
      if (userId === null) throw invalidGrant();
      return issueTokens(deps, userId, generateId());
    },

    async authenticate(accessToken) {
      const row = await repository.findByHash(hash(accessToken));
      if (row === undefined || !isLive(row, 'access', clock.now())) return null;
      return userIdSchema.parse(row.userId);
    },

    async revoke(refreshToken) {
      const row = await repository.findByHash(hash(refreshToken));
      if (row?.kind !== 'refresh') return;
      await repository.revokeFamily(userIdSchema.parse(row.userId), row.familyId, clock.now());
    },

    async revokeAll(userId) {
      await repository.revokeAll(userId, clock.now());
    },
  };
}
