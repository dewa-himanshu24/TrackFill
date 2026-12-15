/**
 * The signed-in user's account settings: time zone (ADR 0017) and reminder emails (ADR 0018).
 * Changing the zone moves pending reminders to 9:00 in the new zone.
 */
import {
  type CurrentUser,
  type UpdateMeInput,
  updateMeInputSchema,
  type UserId,
} from '@trackfill/shared';

import type { Clock } from '../clock.ts';
import { UnauthenticatedError } from '../errors.ts';
import type {
  UserRow,
  UserSettingsPatch,
  UsersRepository,
} from '../repositories/users-repository.ts';
import type { RemindersService } from './reminders-service.ts';

export interface AccountServiceDependencies {
  readonly users: UsersRepository;
  readonly reminders: Pick<RemindersService, 'changeTimeZone'>;
  readonly clock: Clock;
}

function toCurrentUser(userId: UserId, row: UserRow): CurrentUser {
  return {
    id: userId,
    name: row.name,
    email: row.email,
    image: row.image,
    country: row.country,
    timezone: row.timezone,
    timezoneSet: row.timezoneSetAt !== null,
    reminderEmails: row.reminderEmails,
    plan: row.plan,
  };
}

async function requireUser(users: UsersRepository, userId: UserId): Promise<UserRow> {
  const row = await users.findById(userId);
  if (row === undefined) throw new UnauthenticatedError('Sign in to continue');
  return row;
}

/** The settings to write. A zone from the browser applies only if none was ever set. */
function settingsPatch(current: UserRow, input: UpdateMeInput, now: Date): UserSettingsPatch {
  const { timezone, timezoneSource, reminderEmails } = updateMeInputSchema.parse(input);
  const patch: UserSettingsPatch = { updatedAt: now };
  if (reminderEmails !== undefined) patch.reminderEmails = reminderEmails;
  const zoneApplies =
    timezone !== undefined && (timezoneSource === 'user' || current.timezoneSetAt === null);
  if (zoneApplies) {
    patch.timezone = timezone;
    patch.timezoneSetAt = now;
  }
  return patch;
}

async function updateAccount(
  deps: AccountServiceDependencies,
  userId: UserId,
  input: UpdateMeInput,
): Promise<CurrentUser> {
  const current = await requireUser(deps.users, userId);
  const updated = await deps.users.updateSettings(
    userId,
    settingsPatch(current, input, deps.clock.now()),
  );
  if (updated === undefined) throw new UnauthenticatedError('Sign in to continue');
  if (updated.timezone !== current.timezone) {
    await deps.reminders.changeTimeZone(userId, updated.timezone);
  }
  return toCurrentUser(userId, updated);
}

export function createAccountService(deps: AccountServiceDependencies) {
  return {
    get: async (userId: UserId) => toCurrentUser(userId, await requireUser(deps.users, userId)),
    update: (userId: UserId, input: UpdateMeInput) => updateAccount(deps, userId, input),
  };
}

export type AccountService = ReturnType<typeof createAccountService>;
