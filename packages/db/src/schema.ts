/**
 * Database schema (PROMPT.md §4, refined in docs/db/schema.md).
 *
 * The users, sessions, accounts and verifications tables follow Better Auth's model (ADR 0007).
 * Every user-owned table has `user_id` with an index, and is only queried through a repository
 * that scopes by it (ADR 0009).
 */
import {
  COUNTRIES,
  JOB_SOURCES,
  JOB_STAGES,
  PLANS,
  REMINDER_STATUSES,
  SUBSCRIPTION_INTERVALS,
  SUBSCRIPTION_KINDS,
  SUBSCRIPTION_STATUSES,
  WORK_AUTHORIZATIONS,
} from '@trackfill/shared';
import { sql } from 'drizzle-orm';
import {
  boolean,
  check,
  customType,
  doublePrecision,
  index,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';

/** Text compared byte by byte, as fractional order keys need (ADR 0008). */
const orderKey = customType<{ data: string }>({ dataType: () => 'text COLLATE "C"' });

const timestamps = {
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true })
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date()),
};

const inList = (values: readonly string[]) =>
  sql.raw(values.map((value) => `'${value.replaceAll("'", "''")}'`).join(', '));

export const users = pgTable(
  'users',
  {
    id: uuid('id').primaryKey(),
    name: text('name').notNull(),
    email: text('email').notNull(),
    emailVerified: boolean('email_verified').notNull().default(false),
    image: text('image'),
    country: text('country', { enum: COUNTRIES }).notNull().default('IN'),
    timezone: text('timezone').notNull().default('Asia/Kolkata'),
    /** When the zone was last saved from the browser or by the user; null until then (ADR 0017). */
    timezoneSetAt: timestamp('timezone_set_at', { withTimezone: true }),
    /** "Email me reminders" (ADR 0018). */
    reminderEmails: boolean('reminder_emails').notNull().default(true),
    plan: text('plan', { enum: PLANS }).notNull().default('free'),
    deletedAt: timestamp('deleted_at', { withTimezone: true }),
    ...timestamps,
  },
  (table) => [
    uniqueIndex('users_email_unique').on(sql`lower(${table.email})`),
    check('users_country_check', sql`${table.country} in (${inList(COUNTRIES)})`),
    check('users_plan_check', sql`${table.plan} in (${inList(PLANS)})`),
  ],
);

export const sessions = pgTable(
  'sessions',
  {
    id: uuid('id').primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    token: text('token').notNull(),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    ipAddress: text('ip_address'),
    userAgent: text('user_agent'),
    ...timestamps,
  },
  (table) => [
    uniqueIndex('sessions_token_unique').on(table.token),
    index('sessions_user_id_idx').on(table.userId),
  ],
);

export const accounts = pgTable(
  'accounts',
  {
    id: uuid('id').primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    providerId: text('provider_id').notNull(),
    accountId: text('account_id').notNull(),
    /** OAuth tokens are encrypted by Better Auth (`encryptOAuthTokens`). */
    accessToken: text('access_token'),
    refreshToken: text('refresh_token'),
    idToken: text('id_token'),
    accessTokenExpiresAt: timestamp('access_token_expires_at', { withTimezone: true }),
    refreshTokenExpiresAt: timestamp('refresh_token_expires_at', { withTimezone: true }),
    scope: text('scope'),
    password: text('password'),
    ...timestamps,
  },
  (table) => [
    uniqueIndex('accounts_provider_account_unique').on(table.providerId, table.accountId),
    index('accounts_user_id_idx').on(table.userId),
  ],
);

export const verifications = pgTable(
  'verifications',
  {
    id: uuid('id').primaryKey(),
    identifier: text('identifier').notNull(),
    value: text('value').notNull(),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    ...timestamps,
  },
  (table) => [index('verifications_identifier_idx').on(table.identifier)],
);

export const jobs = pgTable(
  'jobs',
  {
    id: uuid('id').primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    source: text('source', { enum: JOB_SOURCES }).notNull(),
    url: text('url'),
    /** SHA-256 of the normalized URL; null when the job has no URL. */
    urlHash: text('url_hash'),
    title: text('title').notNull(),
    company: text('company').notNull(),
    location: text('location'),
    salaryText: text('salary_text'),
    expText: text('exp_text'),
    description: text('description'),
    notes: text('notes'),
    stage: text('stage', { enum: JOB_STAGES }).notNull(),
    position: orderKey('position').notNull(),
    appliedAt: timestamp('applied_at', { withTimezone: true }),
    archivedAt: timestamp('archived_at', { withTimezone: true }),
    ...timestamps,
  },
  (table) => [
    uniqueIndex('jobs_user_url_hash_unique').on(table.userId, table.urlHash),
    index('jobs_user_stage_position_idx').on(table.userId, table.stage, table.position),
    index('jobs_user_updated_idx').on(table.userId, table.updatedAt.desc(), table.id.desc()),
    index('jobs_user_created_idx').on(table.userId, table.createdAt.desc(), table.id.desc()),
    check('jobs_stage_check', sql`${table.stage} in (${inList(JOB_STAGES)})`),
    check('jobs_source_check', sql`${table.source} in (${inList(JOB_SOURCES)})`),
    check('jobs_url_hash_check', sql`(${table.url} is null) = (${table.urlHash} is null)`),
    check(
      'jobs_archived_check',
      sql`(${table.stage} = 'archived') = (${table.archivedAt} is not null)`,
    ),
  ],
);

export const JOB_EVENT_TYPES = ['created', 'stage-changed', 'edited', 'reminder-sent'] as const;

export const jobEvents = pgTable(
  'job_events',
  {
    id: uuid('id').primaryKey(),
    jobId: uuid('job_id')
      .notNull()
      .references(() => jobs.id, { onDelete: 'cascade' }),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    type: text('type', { enum: JOB_EVENT_TYPES }).notNull(),
    payload: jsonb('payload').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index('job_events_job_created_idx').on(table.jobId, table.createdAt),
    index('job_events_user_id_idx').on(table.userId),
    check('job_events_type_check', sql`${table.type} in (${inList(JOB_EVENT_TYPES)})`),
  ],
);

export const EXTENSION_TOKEN_KINDS = ['access', 'refresh'] as const;

/**
 * Extension access and refresh tokens (ADR 0011). Only SHA-256 hashes are stored. A family is one
 * extension sign-in; rotating a refresh token keeps the family, and reusing a spent one revokes it.
 */
export const extensionTokens = pgTable(
  'extension_tokens',
  {
    id: uuid('id').primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    familyId: uuid('family_id').notNull(),
    kind: text('kind', { enum: EXTENSION_TOKEN_KINDS }).notNull(),
    tokenHash: text('token_hash').notNull(),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    /** Set when a refresh token is rotated; presenting it again revokes the family. */
    usedAt: timestamp('used_at', { withTimezone: true }),
    revokedAt: timestamp('revoked_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex('extension_tokens_hash_unique').on(table.tokenHash),
    index('extension_tokens_user_id_idx').on(table.userId),
    index('extension_tokens_family_idx').on(table.familyId),
    check('extension_tokens_kind_check', sql`${table.kind} in (${inList(EXTENSION_TOKEN_KINDS)})`),
  ],
);

/**
 * The autofill profile (PROMPT.md §3.2), one row per user. Country lives on `users`. Columns named
 * `*_encrypted` hold AES-256-GCM ciphertext written with key `key_version` (ADR 0014); every save
 * re-encrypts them all with the current key. The résumé object is in private storage (ADR 0015).
 */
export const profiles = pgTable(
  'profiles',
  {
    userId: uuid('user_id')
      .primaryKey()
      .references(() => users.id, { onDelete: 'cascade' }),
    fullName: text('full_name'),
    email: text('email'),
    phone: text('phone'),
    city: text('city'),
    linkedinUrl: text('linkedin_url'),
    githubUrl: text('github_url'),
    portfolioUrl: text('portfolio_url'),
    yearsOfExperience: doublePrecision('years_of_experience'),
    skills: text('skills')
      .array()
      .notNull()
      .default(sql`'{}'::text[]`),
    noticePeriodDays: integer('notice_period_days'),
    preferredCities: text('preferred_cities')
      .array()
      .notNull()
      .default(sql`'{}'::text[]`),
    workAuthorization: text('work_authorization', { enum: WORK_AUTHORIZATIONS }),
    needsSponsorship: boolean('needs_sponsorship'),
    willingToRelocate: boolean('willing_to_relocate'),
    currentCtcEncrypted: text('current_ctc_encrypted'),
    expectedCtcEncrypted: text('expected_ctc_encrypted'),
    desiredSalaryEncrypted: text('desired_salary_encrypted'),
    selfIdEncrypted: text('self_id_encrypted'),
    keyVersion: integer('key_version').notNull(),
    resumeKey: text('resume_key'),
    resumeFileName: text('resume_file_name'),
    resumeSizeBytes: integer('resume_size_bytes'),
    resumeUploadedAt: timestamp('resume_uploaded_at', { withTimezone: true }),
    ...timestamps,
  },
  (table) => [
    check(
      'profiles_work_authorization_check',
      sql`${table.workAuthorization} in (${inList(WORK_AUTHORIZATIONS)})`,
    ),
    check(
      'profiles_resume_complete_check',
      sql`(${table.resumeKey} is null) = (${table.resumeFileName} is null)`,
    ),
  ],
);

/**
 * Follow-up reminders (ADR 0017). The row is the source of truth; a BullMQ delayed job only wakes
 * the worker at `due_at`. At most one reminder per job is pending or being sent.
 */
export const reminders = pgTable(
  'reminders',
  {
    id: uuid('id').primaryKey(),
    jobId: uuid('job_id')
      .notNull()
      .references(() => jobs.id, { onDelete: 'cascade' }),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    /** The local date the user chose (YYYY-MM-DD). */
    dueDate: text('due_date').notNull(),
    /** The zone `due_at` was computed in. */
    timeZone: text('time_zone').notNull(),
    /** 9:00 on `due_date` in `time_zone`, in UTC. */
    dueAt: timestamp('due_at', { withTimezone: true }).notNull(),
    note: text('note'),
    status: text('status', { enum: REMINDER_STATUSES }).notNull(),
    /** When the worker claimed it; used to recover sends stuck after a crash. */
    claimedAt: timestamp('claimed_at', { withTimezone: true }),
    sentAt: timestamp('sent_at', { withTimezone: true }),
    /** Null when the reminder fired without an email (kill switch, quota or the user's setting). */
    emailSentAt: timestamp('email_sent_at', { withTimezone: true }),
    /** When the extension showed the Chrome notification (ADR 0019). */
    notifiedAt: timestamp('notified_at', { withTimezone: true }),
    queueJobId: text('queue_job_id'),
    ...timestamps,
  },
  (table) => [
    uniqueIndex('reminders_one_active_per_job')
      .on(table.jobId)
      .where(sql`${table.status} in ('pending', 'sending')`),
    index('reminders_status_due_idx').on(table.status, table.dueAt),
    index('reminders_user_id_idx').on(table.userId),
    index('reminders_user_sent_idx').on(table.userId, table.sentAt),
    check('reminders_status_check', sql`${table.status} in (${inList(REMINDER_STATUSES)})`),
    check('reminders_note_length_check', sql`char_length(${table.note}) <= 200`),
    check('reminders_sent_check', sql`(${table.status} = 'sent') = (${table.sentAt} is not null)`),
  ],
);

/**
 * What pays for Pro (ADR 0020): one row per provider subscription or pass. A user is Pro while
 * any row's `current_period_end` is in the future. Written by verified webhooks (ADR 0022); the
 * checkout endpoint only inserts the `created` row, which grants nothing.
 */
export const subscriptions = pgTable(
  'subscriptions',
  {
    id: uuid('id').primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    provider: text('provider').notNull(),
    /** The provider's id: a Razorpay subscription or payment link id. */
    providerRef: text('provider_ref').notNull(),
    kind: text('kind', { enum: SUBSCRIPTION_KINDS }).notNull(),
    /** Null for a pass. */
    interval: text('interval', { enum: SUBSCRIPTION_INTERVALS }),
    status: text('status', { enum: SUBSCRIPTION_STATUSES }).notNull(),
    /** End of the paid period; null until money was taken. */
    currentPeriodEnd: timestamp('current_period_end', { withTimezone: true }),
    cancelAtPeriodEnd: boolean('cancel_at_period_end').notNull().default(false),
    /** When the newest event applied to this row happened; older events are ignored. */
    lastEventAt: timestamp('last_event_at', { withTimezone: true }),
    ...timestamps,
  },
  (table) => [
    uniqueIndex('subscriptions_provider_ref_unique').on(table.provider, table.providerRef),
    index('subscriptions_user_period_idx').on(table.userId, table.currentPeriodEnd),
    check('subscriptions_kind_check', sql`${table.kind} in (${inList(SUBSCRIPTION_KINDS)})`),
    check('subscriptions_status_check', sql`${table.status} in (${inList(SUBSCRIPTION_STATUSES)})`),
    check(
      'subscriptions_interval_check',
      sql`(${table.kind} = 'pass') = (${table.interval} is null)`,
    ),
  ],
);

/** Every verified payment webhook, recorded once (ADR 0022). */
export const webhookEvents = pgTable(
  'webhook_events',
  {
    id: uuid('id').primaryKey(),
    provider: text('provider').notNull(),
    eventId: text('event_id').notNull(),
    type: text('type').notNull(),
    payload: jsonb('payload').notNull(),
    receivedAt: timestamp('received_at', { withTimezone: true }).notNull(),
    processedAt: timestamp('processed_at', { withTimezone: true }),
  },
  (table) => [
    uniqueIndex('webhook_events_provider_event_unique').on(table.provider, table.eventId),
  ],
);
