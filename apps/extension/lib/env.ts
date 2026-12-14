import { z } from 'zod';

/** The web app's origin; the API is served under it at /api (ADR 0010). Set at build time. */
export const WEB_ORIGIN: string = z
  .url({ protocol: /^https?$/u })
  .transform((value) => new URL(value).origin)
  .parse(import.meta.env['WXT_WEB_ORIGIN'] as unknown);
