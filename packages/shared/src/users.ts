import { z } from 'zod';

import { userIdSchema } from './ids.ts';

export const COUNTRIES = ['IN', 'US'] as const;
export const PLANS = ['free', 'pro', 'pass'] as const;

/** The signed-in user, as GET /api/v1/me returns it. */
export const currentUserSchema = z.object({
  id: userIdSchema,
  name: z.string(),
  email: z.string(),
  image: z.string().nullable(),
  country: z.enum(COUNTRIES),
  timezone: z.string(),
  /** False until the browser's zone was saved or the user chose one (ADR 0017). */
  timezoneSet: z.boolean(),
  /** "Email me reminders" (ADR 0018). */
  reminderEmails: z.boolean(),
  /** Derived from payments (ADR 0020); `pass` is never returned. */
  plan: z.enum(PLANS),
});
export type CurrentUser = z.infer<typeof currentUserSchema>;
