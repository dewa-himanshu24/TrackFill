import type { UserId } from '@trackfill/shared';

/** What the HTTP layer needs from the auth provider (Better Auth today, ADR 0002). */
export interface AuthPort {
  /** Handles a request to the provider's own routes under /api/auth. */
  handle(request: Request): Promise<Response>;
  /** The signed-in user for these request headers, or null. */
  getUserId(headers: Headers): Promise<UserId | null>;
}

export interface TestSignInCookie {
  readonly name: string;
  readonly value: string;
  readonly path: string;
  readonly httpOnly: boolean;
  readonly sameSite: 'lax' | 'strict' | 'none';
  readonly secure: boolean;
  readonly expires?: Date | undefined;
}

/** Test-only sign-in (TEST_AUTH, NODE_ENV=test; ADR 0010). Never built in other environments. */
export interface TestAuthPort {
  signIn(input: {
    readonly email: string;
    readonly name: string;
  }): Promise<{ readonly userId: UserId; readonly cookies: readonly TestSignInCookie[] }>;
}
