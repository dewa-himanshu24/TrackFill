import { z } from 'zod';

/** UUID of any version; we generate v7, but accept any so ids from tests and imports still parse. */
const uuid = z.uuid();

export const userIdSchema = uuid.brand<'UserId'>();
export type UserId = z.infer<typeof userIdSchema>;

export const jobIdSchema = uuid.brand<'JobId'>();
export type JobId = z.infer<typeof jobIdSchema>;

export const jobEventIdSchema = uuid.brand<'JobEventId'>();
export type JobEventId = z.infer<typeof jobEventIdSchema>;
