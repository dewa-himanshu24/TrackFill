import { z } from 'zod';

/**
 * Extension token handoff (PROMPT.md §7.5, ADR 0011). The web app gets a one-time code and hands
 * it to the extension, which exchanges it for an access token and a rotating refresh token.
 */
export const EXTENSION_TOKEN_TTL = {
  codeSeconds: 60,
  accessSeconds: 15 * 60,
  refreshSeconds: 30 * 24 * 60 * 60,
} as const;

/**
 * The extension's id in development and tests, fixed by the public key in
 * `apps/extension/wxt.config.ts`. The Chrome Web Store assigns the production id (M8).
 */
export const DEV_EXTENSION_ID = 'cbcbhidkkgngehlbjinaicfpimefjjnj';

/** Codes and tokens are 32 random bytes, base64url-encoded (43 characters). */
const secret = z
  .string()
  .regex(/^[\w-]{43}$/u)
  .describe('opaque secret');

export const extensionCodeSchema = z.object({
  code: secret,
  expiresAt: z.iso.datetime(),
});
export type ExtensionCode = z.infer<typeof extensionCodeSchema>;

export const extensionTokenRequestSchema = z.discriminatedUnion('grantType', [
  z.object({ grantType: z.literal('code'), code: secret }),
  z.object({ grantType: z.literal('refresh'), refreshToken: secret }),
]);
export type ExtensionTokenRequest = z.infer<typeof extensionTokenRequestSchema>;

export const extensionTokensSchema = z.object({
  accessToken: secret,
  accessTokenExpiresAt: z.iso.datetime(),
  refreshToken: secret,
  refreshTokenExpiresAt: z.iso.datetime(),
});
export type ExtensionTokens = z.infer<typeof extensionTokensSchema>;

export const extensionRevokeRequestSchema = z.object({ refreshToken: secret });

/** The message the web app sends through `externally_connectable`, and the extension's reply. */
export const connectMessageSchema = z.object({
  type: z.literal('trackfill/connect'),
  code: secret,
});
export type ConnectMessage = z.infer<typeof connectMessageSchema>;

export const connectReplySchema = z.discriminatedUnion('ok', [
  z.object({ ok: z.literal(true) }),
  z.object({ ok: z.literal(false), reason: z.enum(['no-consent', 'exchange-failed', 'invalid']) }),
]);
export type ConnectReply = z.infer<typeof connectReplySchema>;
