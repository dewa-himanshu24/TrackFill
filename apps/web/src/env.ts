import { DEV_EXTENSION_ID } from '@trackfill/shared';
import { z } from 'zod';

/** The web app's build-time config (Vite `import.meta.env`), validated once at startup. */
const webEnvSchema = z.object({
  /** Extension ids allowed to receive connect codes, comma-separated (ADR 0011). */
  VITE_EXTENSION_IDS: z
    .string()
    .default(DEV_EXTENSION_ID)
    .transform((value) =>
      value
        .split(',')
        .map((id) => id.trim())
        .filter((id) => id !== ''),
    )
    .pipe(
      z.array(z.string().regex(/^[a-p]{32}$/u, 'Chrome extension ids are 32 letters a–p')).min(1),
    ),
});

export type WebEnv = z.infer<typeof webEnvSchema>;

export function loadWebEnv(source: Record<string, unknown>): WebEnv {
  return webEnvSchema.parse(source);
}

export const webEnv: WebEnv = loadWebEnv(import.meta.env);
