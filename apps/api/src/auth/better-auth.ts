import { userIdSchema } from '@trackfill/shared';
import { betterAuth } from 'better-auth';
import { drizzleAdapter } from 'better-auth/adapters/drizzle';
import { type TestHelpers, testUtils } from 'better-auth/plugins';

import type { Database } from '../db/client.ts';
import { accounts, sessions, users, verifications } from '../db/schema.ts';
import type { IdGenerator } from '../ids.ts';
import type { AuthPort, TestAuthPort, TestSignInCookie } from './auth.ts';

export interface BetterAuthOptions {
  readonly db: Database;
  readonly secret: string;
  /** Browser origin that serves /api (ADR 0010); Better Auth builds callback URLs from it. */
  readonly webOrigin: string;
  readonly google?: { readonly clientId: string; readonly clientSecret: string } | undefined;
  readonly testAuth: boolean;
  readonly generateId: IdGenerator;
}

export const AUTH_BASE_PATH = '/api/auth';
const DAY_SECONDS = 24 * 60 * 60;
const SESSION_LIFETIME_SECONDS = 7 * DAY_SECONDS;
const SESSION_REFRESH_SECONDS = DAY_SECONDS;

function createBetterAuth(options: BetterAuthOptions) {
  return betterAuth({
    appName: 'TrackFill',
    baseURL: options.webOrigin,
    basePath: AUTH_BASE_PATH,
    secret: options.secret,
    trustedOrigins: [options.webOrigin],
    database: drizzleAdapter(options.db, {
      provider: 'pg',
      schema: { users, sessions, accounts, verifications },
      usePlural: true,
    }),
    advanced: { database: { generateId: () => options.generateId() } },
    // Sessions last a week and slide forward at most once a day of use (docs/auth.md).
    session: { expiresIn: SESSION_LIFETIME_SECONDS, updateAge: SESSION_REFRESH_SECONDS },
    user: {
      additionalFields: {
        country: { type: 'string', input: false, required: false, defaultValue: 'IN' },
        timezone: { type: 'string', input: false, required: false, defaultValue: 'Asia/Kolkata' },
        plan: { type: 'string', input: false, required: false, defaultValue: 'free' },
        deletedAt: { type: 'date', input: false, required: false },
      },
    },
    account: { encryptOAuthTokens: true },
    socialProviders:
      options.google === undefined
        ? {}
        : {
            google: {
              clientId: options.google.clientId,
              clientSecret: options.google.clientSecret,
              prompt: 'select_account',
            },
          },
    plugins: options.testAuth ? [testUtils()] : [],
    telemetry: { enabled: false },
  });
}

export function createAuth(options: BetterAuthOptions): {
  auth: AuthPort;
  testAuth: TestAuthPort | undefined;
} {
  // Without a Google client the only way in is test sign-in (NODE_ENV=test), which is checked at startup.
  const instance = createBetterAuth(options);

  const auth: AuthPort = {
    handle: (request) => instance.handler(request),
    async getUserId(headers) {
      const session = await instance.api.getSession({ headers });
      return session === null ? null : userIdSchema.parse(session.user.id);
    },
  };

  if (!options.testAuth) return { auth, testAuth: undefined };

  const testAuth: TestAuthPort = {
    async signIn({ email, name }) {
      const context = await instance.$context;
      const helpers = (context as { test?: TestHelpers }).test;
      if (helpers === undefined) throw new Error('Better Auth test utilities are not loaded');
      // Reuse the user with this email (e.g. the seeded demo user) or create one.
      const existing = await context.internalAdapter.findUserByEmail(email);
      const user =
        existing?.user ??
        (await helpers.saveUser(helpers.createUser({ email, name, emailVerified: true })));
      const login = await helpers.login({ userId: user.id });
      const cookies: TestSignInCookie[] = login.cookies.map((cookie) => ({
        name: cookie.name,
        value: cookie.value,
        path: cookie.path,
        httpOnly: cookie.httpOnly ?? true,
        sameSite: (cookie.sameSite ?? 'Lax').toLowerCase() as TestSignInCookie['sameSite'],
        secure: cookie.secure ?? false,
        // The test helper gives Unix seconds (Playwright's cookie format), not milliseconds.
        expires: cookie.expires === undefined ? undefined : new Date(cookie.expires * 1000),
      }));
      return { userId: userIdSchema.parse(user.id), cookies };
    },
  };
  return { auth, testAuth };
}
