import { logLevelSchema, nodeEnvSchema, parseEnv } from '@trackfill/shared';
import { z } from 'zod';

const optionalString = z
  .string()
  .optional()
  .transform((value) => (value === undefined || value.trim() === '' ? undefined : value));

const workerEnvSchema = z
  .object({
    NODE_ENV: nodeEnvSchema.default('development'),
    LOG_LEVEL: logLevelSchema.default('info'),
    REDIS_URL: z.url(),
    DATABASE_URL: z.url(),
    /** Links in emails point here. */
    WEB_ORIGIN: z.url().default('http://localhost:5173'),
    /** `mailpit` locally, `resend` in production (ADR 0018). */
    EMAIL_DRIVER: z.enum(['mailpit', 'resend']).default('mailpit'),
    /** Kill switch: `false` sends no email at all; reminders still fire. */
    EMAIL_ENABLED: z
      .enum(['true', 'false'])
      .default('true')
      .transform((value) => value === 'true'),
    EMAIL_FROM: z.string().min(3).default('TrackFill <reminders@trackfill.local>'),
    MAILPIT_URL: z.url().default('http://localhost:8025'),
    RESEND_API_KEY: optionalString,
  })
  .superRefine((env, context) => {
    if (env.EMAIL_DRIVER === 'resend' && env.RESEND_API_KEY === undefined) {
      context.addIssue({
        code: 'custom',
        path: ['RESEND_API_KEY'],
        message: 'RESEND_API_KEY is required when EMAIL_DRIVER=resend',
      });
    }
    if (env.NODE_ENV === 'production' && env.EMAIL_DRIVER === 'mailpit') {
      context.addIssue({
        code: 'custom',
        path: ['EMAIL_DRIVER'],
        message: 'Mailpit is for local development; use resend in production',
      });
    }
  });

export type WorkerEnv = z.infer<typeof workerEnvSchema>;

/** Reads and validates the worker's configuration; throws at startup if anything is wrong. */
export function loadWorkerEnv(source: Readonly<Record<string, string | undefined>>): WorkerEnv {
  return parseEnv(workerEnvSchema, source);
}
