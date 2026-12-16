/** In-memory stand-ins for the API's ports, for unit tests that run without Docker. */
import { JOB_STAGES, type UserId, userIdSchema } from '@trackfill/shared';

import type { AppDependencies } from '../app.ts';
import type { AuthPort } from '../auth/auth.ts';
import type { Clock } from '../clock.ts';
import { createEventBus, type EventBus } from '../events.ts';
import type { ExtensionCodeStore } from '../extension-codes.ts';
import type { IdempotencyStore } from '../idempotency.ts';
import type {
  ExtensionTokenRow,
  ExtensionTokensRepository,
} from '../repositories/extension-tokens-repository.ts';
import type {
  JobEventRow,
  JobRow,
  JobsRepository,
  JobsUnitOfWork,
  ListJobsFilter,
  NewJobRow,
} from '../repositories/jobs-repository.ts';
import type { ProfileRow, ProfilesRepository } from '../repositories/profiles-repository.ts';
import type { UserRow, UsersRepository } from '../repositories/users-repository.ts';
import { createFieldCipher, parseKeyring } from '../crypto/field-cipher.ts';
import { createProfileService, type ProfileService } from '../services/profile-service.ts';
import { createMemoryStorage } from '../storage/object-storage.ts';
import { createLogger } from '../logger.ts';
import {
  createExtensionAuthService,
  type ExtensionAuthService,
} from '../services/extension-auth-service.ts';
import { createJobsService, type JobsService } from '../services/jobs-service.ts';
import type { ReminderRow } from '../repositories/reminders-repository.ts';
import { createRemindersService, type RemindersService } from '../services/reminders-service.ts';
import { type AccountService, createAccountService } from '../services/account-service.ts';
import { createFakeBillingProvider, type FakeBillingProvider } from '../billing/fake.ts';
import { type BillingService, createBillingService } from '../services/billing-service.ts';
import { type BillingWebhooks, createBillingWebhooks } from '../services/billing-webhooks.ts';
import { fakeJobAccess, type ProPeriods } from './fake-access.ts';
import { type FakeBilling, fakeBilling } from './fake-billing.ts';
import { type FakeReminders, fakeReminders } from './fake-reminders.ts';

export const silentLogger = createLogger({ level: 'silent', service: 'api-test' });

function fakeClock(start = new Date('2026-12-14T10:00:00.000Z')): Clock & {
  advance(ms: number): void;
} {
  let current = start.getTime();
  return {
    now: () => new Date(current),
    advance(ms) {
      current += ms;
    },
  };
}

/** Ids that are valid UUIDv7-shaped strings and sort in creation order. */
export function sequentialIds(): () => string {
  let next = 0;
  return () => {
    next += 1;
    return `0193f1a0-0000-7000-8000-${next.toString(16).padStart(12, '0')}`;
  };
}

export function userId(n: number): UserId {
  return userIdSchema.parse(`0193f1a0-0000-7000-9000-${n.toString(16).padStart(12, '0')}`);
}

const byteCompare = (a: string, b: string) => Buffer.compare(Buffer.from(a), Buffer.from(b));

function compareRows(sort: ListJobsFilter['sort'], a: JobRow, b: JobRow): number {
  switch (sort) {
    case 'updated-desc':
      return b.updatedAt.getTime() - a.updatedAt.getTime() || b.id.localeCompare(a.id);
    case 'created-desc':
      return b.createdAt.getTime() - a.createdAt.getTime() || b.id.localeCompare(a.id);
    case 'company-asc':
      return (
        a.company.toLowerCase().localeCompare(b.company.toLowerCase()) || a.id.localeCompare(b.id)
      );
    case 'board':
      return (
        JOB_STAGES.indexOf(a.stage) - JOB_STAGES.indexOf(b.stage) ||
        byteCompare(a.position, b.position) ||
        a.id.localeCompare(b.id)
      );
  }
}

function afterCursor(filter: ListJobsFilter, row: JobRow): boolean {
  const cursor = filter.cursor;
  if (cursor === undefined) return true;
  const anchor: JobRow = {
    ...row,
    id: cursor.id,
    ...(cursor.sort === 'updated-desc' ? { updatedAt: cursor.at } : {}),
    ...(cursor.sort === 'created-desc' ? { createdAt: cursor.at } : {}),
    ...(cursor.sort === 'company-asc' ? { company: cursor.company } : {}),
    ...(cursor.sort === 'board'
      ? { stage: JOB_STAGES[cursor.stageRank - 1] ?? 'saved', position: cursor.position }
      : {}),
  };
  return compareRows(filter.sort, anchor, row) < 0;
}

interface FakeJobsStore {
  readonly jobs: Map<string, JobRow>;
  readonly events: JobEventRow[];
  readonly reminders: Map<string, ReminderRow>;
  /** Users with Pro, and until when (ADR 0020). */
  readonly proUntil: ProPeriods;
  readonly unitOfWork: JobsUnitOfWork;
}

const done = <T>(value: T): Promise<T> => Promise.resolve(value);

function fakeList(rows: Iterable<JobRow>, userId: UserId, filter: ListJobsFilter): JobRow[] {
  const search = filter.search?.toLowerCase();
  return [...rows]
    .filter((row) => row.userId === userId)
    .filter((row) => filter.stage === undefined || row.stage === filter.stage)
    .filter((row) => filter.source === undefined || row.source === filter.source)
    .filter(
      (row) => search === undefined || `${row.title} ${row.company}`.toLowerCase().includes(search),
    )
    .filter((row) => filter.createdFrom === undefined || row.createdAt >= filter.createdFrom)
    .filter((row) => filter.createdBefore === undefined || row.createdAt < filter.createdBefore)
    .filter((row) => afterCursor(filter, row))
    .sort((a, b) => compareRows(filter.sort, a, b))
    .slice(0, filter.limit);
}

function newJobRow(input: NewJobRow): JobRow {
  const now = new Date();
  return {
    url: null,
    urlHash: null,
    location: null,
    salaryText: null,
    expText: null,
    description: null,
    notes: null,
    appliedAt: null,
    archivedAt: null,
    createdAt: now,
    updatedAt: now,
    ...definedEntries(input),
  } as JobRow;
}

function definedEntries<T extends object>(value: T): Partial<T> {
  return Object.fromEntries(
    Object.entries(value).filter(([, entry]) => entry !== undefined),
  ) as Partial<T>;
}

function byCompanyWord(rows: Iterable<JobRow>, userId: UserId, word: string, limit: number) {
  return [...rows]
    .filter(
      (row) => row.userId === userId && row.company.toLowerCase().includes(word.toLowerCase()),
    )
    .sort((a, b) => b.updatedAt.getTime() - a.updatedAt.getTime() || b.id.localeCompare(a.id))
    .slice(0, limit);
}

function activeOf(rows: Iterable<ReminderRow>, userId: UserId, jobIds: readonly string[]) {
  return [...rows].filter(
    (row) =>
      row.userId === userId &&
      jobIds.includes(row.jobId) &&
      (row.status === 'pending' || row.status === 'sending'),
  );
}

function fakeJobsStore(): FakeJobsStore {
  const jobs = new Map<string, JobRow>();
  const events: JobEventRow[] = [];
  const reminders = new Map<string, ReminderRow>();
  const proUntil: ProPeriods = new Map();
  const owned = (userId: UserId, id: string) => {
    const row = jobs.get(id);
    return row?.userId === userId ? row : undefined;
  };
  const positions = (userId: UserId, stage: string, excludeId?: string) =>
    [...jobs.values()]
      .filter((row) => row.userId === userId && row.stage === stage && row.id !== excludeId)
      .map((row) => row.position)
      .sort(byteCompare);
  const hasUrl = (userId: string, urlHash: string | null | undefined) =>
    (urlHash ?? null) !== null &&
    [...jobs.values()].some((row) => row.userId === userId && row.urlHash === urlHash);

  const repository: JobsRepository = {
    lockBoard: () => done(undefined),
    findById: (userId, id) => done(owned(userId, id)),
    findByUrlHash: (userId, urlHash) =>
      done([...jobs.values()].find((row) => row.userId === userId && row.urlHash === urlHash)),
    findByCompanyWord: (userId, word, limit) =>
      done(byCompanyWord(jobs.values(), userId, word, limit)),
    insertUnlessDuplicate(input) {
      if (hasUrl(input.userId, input.urlHash)) return done(undefined);
      const row = newJobRow(input);
      jobs.set(row.id, row);
      return done(row);
    },
    update(userId, id, patch) {
      const row = owned(userId, id);
      if (row === undefined) return done(undefined);
      const updated = { ...row, ...patch };
      jobs.set(id, updated);
      return done(updated);
    },
    delete: (userId, id) => done(owned(userId, id) !== undefined && jobs.delete(id)),
    firstPosition: (userId, stage, excludeId) =>
      done(positions(userId, stage, excludeId)[0] ?? null),
    positionAfter: (userId, stage, after, excludeId) =>
      done(positions(userId, stage, excludeId).find((key) => byteCompare(key, after) > 0) ?? null),
    list: (userId, filter) => done(fakeList(jobs.values(), userId, filter)),
    insertEvent(row) {
      events.push({ createdAt: new Date(), ...row } as JobEventRow);
      return done(undefined);
    },
    listEvents: (userId, jobId) =>
      done(
        events
          .filter((row) => row.userId === userId && row.jobId === jobId)
          .sort(
            (a, b) => b.createdAt.getTime() - a.createdAt.getTime() || b.id.localeCompare(a.id),
          ),
      ),
    activeReminders: (userId, jobIds) => done(activeOf(reminders.values(), userId, jobIds)),
    access: (userId, now) => done(fakeJobAccess(jobs.values(), proUntil, userId, now)),
  };

  return { jobs, events, reminders, proUntil, unitOfWork: (work) => work(repository) };
}

function fakeIdempotencyStore(): IdempotencyStore & { entries: Map<string, string> } {
  const entries = new Map<string, string>();
  const PENDING = '__pending__';
  return {
    entries,
    reserve(key) {
      const value = entries.get(key);
      if (value === undefined) {
        entries.set(key, PENDING);
        return done({ status: 'new' });
      }
      return done(value === PENDING ? { status: 'pending' } : { status: 'done', value });
    },
    complete(key, value) {
      entries.set(key, value);
      return done(undefined);
    },
    release(key) {
      entries.delete(key);
      return done(undefined);
    },
  };
}

/** Auth that trusts a `test-user` cookie holding a user id. */
const fakeAuth: AuthPort = {
  handle: () => done(new Response(JSON.stringify({ ok: true }), { status: 200 })),
  getUserId(headers) {
    const match = /(?:^|;\s*)test-user=([^;]+)/u.exec(headers.get('cookie') ?? '');
    return done(match?.[1] === undefined ? null : userIdSchema.parse(match[1]));
  },
};

export function fakeUsers(rows: UserRow[] = []): UsersRepository {
  return {
    findById: (id) => done(rows.find((row) => row.id === id)),
    updateSettings(id, patch) {
      const index = rows.findIndex((row) => row.id === id);
      const row = rows[index];
      if (row === undefined) return done(undefined);
      const updated = { ...row, ...patch };
      rows[index] = updated;
      return done(updated);
    },
  };
}

/** The account service over in-memory users; time zone changes move no reminders. */
export function fakeAccount(rows: UserRow[] = []): AccountService {
  return createAccountService({
    users: fakeUsers(rows),
    reminders: { changeTimeZone: () => done(undefined) },
    clock: { now: () => new Date() },
    hasPro: () => done(false),
  });
}

/** A complete users row for tests. */
export function userRow(id: UserId, values: Partial<UserRow> = {}): UserRow {
  const now = new Date('2026-12-01T00:00:00.000Z');
  return {
    id,
    name: 'Asha Rao',
    email: 'asha@example.com',
    emailVerified: true,
    image: null,
    country: 'IN',
    timezone: 'Asia/Kolkata',
    timezoneSetAt: null,
    reminderEmails: true,
    plan: 'free',
    deletedAt: null,
    createdAt: now,
    updatedAt: now,
    ...values,
  };
}

interface FakeExtensionTokens {
  readonly rows: Map<string, ExtensionTokenRow>;
  readonly repository: ExtensionTokensRepository;
  readonly codes: ExtensionCodeStore & { readonly entries: Map<string, UserId> };
}

function fakeExtensionTokenRepository(
  rows: Map<string, ExtensionTokenRow>,
): ExtensionTokensRepository {
  const update = (match: (row: ExtensionTokenRow) => boolean, at: Date) => {
    for (const row of rows.values()) {
      if (match(row) && row.revokedAt === null) rows.set(row.id, { ...row, revokedAt: at });
    }
  };
  return {
    insert(input) {
      for (const row of input) {
        const stored = { usedAt: null, revokedAt: null, createdAt: new Date(), ...row };
        rows.set(row.id, stored as ExtensionTokenRow);
      }
      return done(undefined);
    },
    findByHash: (tokenHash) => done([...rows.values()].find((row) => row.tokenHash === tokenHash)),
    markUsed(userId, id, at) {
      const row = rows.get(id);
      if (row?.userId !== userId || row.usedAt !== null) return done(false);
      rows.set(id, { ...row, usedAt: at });
      return done(true);
    },
    revokeFamily(userId, familyId, at) {
      update((row) => row.userId === userId && row.familyId === familyId, at);
      return done(undefined);
    },
    revokeAll(userId, at) {
      update((row) => row.userId === userId, at);
      return done(undefined);
    },
  };
}

function fakeExtensionCodeStore(): FakeExtensionTokens['codes'] {
  const entries = new Map<string, UserId>();
  return {
    entries,
    save(codeHash, owner) {
      entries.set(codeHash, owner);
      return done(undefined);
    },
    take(codeHash) {
      const owner = entries.get(codeHash) ?? null;
      entries.delete(codeHash);
      return done(owner);
    },
  };
}

function fakeExtensionTokens(): FakeExtensionTokens {
  const rows = new Map<string, ExtensionTokenRow>();
  return { rows, repository: fakeExtensionTokenRepository(rows), codes: fakeExtensionCodeStore() };
}

/** A fixed 32-byte test key, version 1. */
export const TEST_PROFILE_KEYS = `1:${Buffer.alloc(32, 7).toString('base64')}`;

interface FakeProfiles {
  /** Users that exist, with their country. */
  readonly users: Map<UserId, 'IN' | 'US'>;
  readonly rows: Map<UserId, ProfileRow>;
  readonly repository: ProfilesRepository;
}

function emptyRow(userId: UserId, keyVersion: number): ProfileRow {
  const now = new Date();
  return {
    userId,
    fullName: null,
    email: null,
    phone: null,
    city: null,
    linkedinUrl: null,
    githubUrl: null,
    portfolioUrl: null,
    yearsOfExperience: null,
    skills: [],
    noticePeriodDays: null,
    preferredCities: [],
    workAuthorization: null,
    needsSponsorship: null,
    willingToRelocate: null,
    currentCtcEncrypted: null,
    expectedCtcEncrypted: null,
    desiredSalaryEncrypted: null,
    selfIdEncrypted: null,
    keyVersion,
    resumeKey: null,
    resumeFileName: null,
    resumeSizeBytes: null,
    resumeUploadedAt: null,
    createdAt: now,
    updatedAt: now,
  };
}

function fakeProfiles(): FakeProfiles {
  const users = new Map<UserId, 'IN' | 'US'>();
  const rows = new Map<UserId, ProfileRow>();
  return {
    users,
    rows,
    repository: {
      find(userId) {
        const country = users.get(userId);
        return done(country === undefined ? undefined : { country, row: rows.get(userId) });
      },
      save(userId, country, values) {
        users.set(userId, country);
        // Store and return the same row, as the real upsert's RETURNING does; returning a copy
        // with an earlier updatedAt made "save, then read back" differ by a millisecond.
        const row = {
          ...(rows.get(userId) ?? emptyRow(userId, values.keyVersion)),
          ...values,
          updatedAt: new Date(),
        };
        rows.set(userId, row);
        return done(row);
      },
      setResume(userId, resume, keyVersion) {
        const current = rows.get(userId) ?? emptyRow(userId, keyVersion);
        rows.set(userId, {
          ...current,
          resumeKey: resume?.key ?? null,
          resumeFileName: resume?.fileName ?? null,
          resumeSizeBytes: resume?.sizeBytes ?? null,
          resumeUploadedAt: resume?.uploadedAt ?? null,
        });
        return done({ previousKey: current.resumeKey });
      },
    },
  };
}

export interface TestHarness {
  readonly store: FakeJobsStore;
  readonly idempotency: ReturnType<typeof fakeIdempotencyStore>;
  readonly clock: ReturnType<typeof fakeClock>;
  readonly events: EventBus;
  readonly jobs: JobsService;
  readonly extensionTokens: FakeExtensionTokens;
  readonly extensionAuth: ExtensionAuthService;
  readonly profiles: FakeProfiles;
  readonly storage: ReturnType<typeof createMemoryStorage>;
  readonly profile: ProfileService;
  readonly reminders: FakeReminders;
  readonly reminderService: RemindersService;
  readonly billingStore: FakeBilling;
  readonly billingProvider: FakeBillingProvider;
  readonly billing: BillingService;
  readonly webhooks: BillingWebhooks;
}

function billingParts(store: FakeJobsStore, clock: Clock, idempotency: IdempotencyStore) {
  const billingStore = fakeBilling(store.jobs, store.proUntil);
  const billingProvider = createFakeBillingProvider({
    webOrigin: 'http://localhost:5173',
    clock,
    generateId: sequentialIds(),
  });
  const generateId = sequentialIds();
  const unitOfWork = billingStore.unitOfWork;
  return {
    billingStore,
    billingProvider,
    billing: createBillingService({
      unitOfWork,
      provider: billingProvider,
      idempotency,
      clock,
      generateId,
    }),
    webhooks: createBillingWebhooks({
      unitOfWork,
      provider: billingProvider,
      clock,
      generateId,
      logger: silentLogger,
    }),
  };
}

export function createHarness(): TestHarness {
  const store = fakeJobsStore();
  const idempotency = fakeIdempotencyStore();
  const clock = fakeClock();
  const events = createEventBus(silentLogger);
  const jobs = createJobsService({
    unitOfWork: store.unitOfWork,
    idempotency,
    events,
    clock,
    generateId: sequentialIds(),
  });
  const extensionTokens = fakeExtensionTokens();
  const extensionAuth = createExtensionAuthService({
    repository: extensionTokens.repository,
    codes: extensionTokens.codes,
    clock,
    generateId: sequentialIds(),
  });
  const profiles = fakeProfiles();
  const storage = createMemoryStorage();
  const profile = createProfileService({
    repository: profiles.repository,
    cipher: createFieldCipher(parseKeyring(TEST_PROFILE_KEYS)),
    storage,
    clock,
    generateId: sequentialIds(),
  });
  const reminders = fakeReminders(store.jobs, store.reminders, store.proUntil);
  const reminderService = createRemindersService({
    unitOfWork: reminders.unitOfWork,
    scheduler: reminders.scheduler,
    clock,
    generateId: sequentialIds(),
    logger: silentLogger,
  });
  return {
    ...billingParts(store, clock, idempotency),
    reminders,
    reminderService,
    store,
    idempotency,
    clock,
    events,
    jobs,
    extensionTokens,
    extensionAuth,
    profiles,
    storage,
    profile,
  };
}

export function fakeAppDependencies(overrides: Partial<AppDependencies> = {}): AppDependencies {
  const harness = createHarness();
  return {
    logger: silentLogger,
    config: { webOrigin: 'http://localhost:5173', serveDocs: true, googleSignIn: false },
    readiness: { database: () => done(undefined), redis: () => done(undefined) },
    auth: fakeAuth,
    jobs: harness.jobs,
    profile: harness.profile,
    extensionAuth: harness.extensionAuth,
    account: fakeAccount(),
    reminders: harness.reminderService,
    billing: harness.billing,
    webhooks: harness.webhooks,
    fakeBilling: harness.billingProvider,
    ...overrides,
  };
}
