/**
 * Local demo data (`pnpm db:seed`): one demo user with fake jobs across every stage.
 * Sign in as that user with the test sign-in (NODE_ENV=test, TEST_AUTH=true). Re-running replaces
 * the demo user's jobs. Refuses to run against a non-local database (PROMPT.md §0.1).
 */
import type { CreateJobInput, JobStage, UserId } from '@trackfill/shared';
import { userIdSchema } from '@trackfill/shared';
import { eq } from 'drizzle-orm';

import { systemClock } from '../clock.ts';
import { createEventBus } from '../events.ts';
import { generateId } from '../ids.ts';
import { createLogger } from '../logger.ts';
import { createJobsUnitOfWork } from '../repositories/jobs-repository.ts';
import { createJobsService } from '../services/jobs-service.ts';
import { createDatabase } from '@trackfill/db';
import { assertLocalDatabase } from './local-only.ts';
import { jobs, users } from '@trackfill/db';

export const DEMO_EMAIL = 'demo@example.com';

const COMPANIES = [
  'Acme Analytics',
  'Bluefin Labs',
  'Cedar Systems',
  'Dhruva Fintech',
  'Everest Health',
  'Falcon Logistics',
  'Ganga Retail',
  'Hilltop Software',
  'Indigo Mobility',
  'Juniper Cloud',
];
const TITLES = [
  'Backend Engineer',
  'Frontend Engineer',
  'Full Stack Developer',
  'Data Analyst',
  'Product Designer',
  'SDE II',
  'Platform Engineer',
  'QA Automation Engineer',
];
const LOCATIONS = ['Bengaluru', 'Pune', 'Hyderabad', 'Remote (India)', 'Gurugram', 'Chennai'];
const STAGES: JobStage[] = [
  'saved',
  'saved',
  'saved',
  'applied',
  'applied',
  'assessment',
  'interview',
  'offer',
  'rejected',
  'archived',
];
const SOURCES = [
  'naukri',
  'linkedin',
  'instahyre',
  'wellfound',
  'cutshort',
  'career-page',
  'manual',
] as const;

function pick<T>(items: readonly T[], index: number): T {
  const item = items[index % items.length];
  if (item === undefined) throw new Error('empty list');
  return item;
}

function demoJob(index: number): CreateJobInput {
  const company = pick(COMPANIES, index);
  return {
    title: pick(TITLES, index * 3),
    company,
    url: `https://careers.example.com/${company.toLowerCase().replaceAll(' ', '-')}/jobs/${String(1000 + index)}`,
    source: pick(SOURCES, index),
    location: pick(LOCATIONS, index),
    salaryText:
      index % 3 === 0
        ? `₹${String(12 + (index % 10) * 2)}–${String(18 + (index % 10) * 2)} LPA`
        : null,
    expText: `${String(1 + (index % 5))}–${String(4 + (index % 5))} years`,
    description:
      'Fake posting for local development. Build and run services used by thousands of users.',
    notes: index % 4 === 0 ? 'Fake note: follow up with the recruiter next week.' : null,
    stage: pick(STAGES, index),
  };
}

const databaseUrl = process.env['DATABASE_URL'];
if (databaseUrl === undefined || databaseUrl === '') {
  throw new Error('DATABASE_URL is not set. Copy .env.example to .env.');
}
assertLocalDatabase(databaseUrl, false);

const handle = createDatabase(databaseUrl);
try {
  const [existing] = await handle.db.select().from(users).where(eq(users.email, DEMO_EMAIL));
  const userId: UserId = userIdSchema.parse(existing?.id ?? generateId());
  if (existing === undefined) {
    await handle.db
      .insert(users)
      .values({ id: userId, name: 'Demo User', email: DEMO_EMAIL, emailVerified: true });
  }
  await handle.db.delete(jobs).where(eq(jobs.userId, userId));

  const service = createJobsService({
    unitOfWork: createJobsUnitOfWork(handle.db),
    idempotency: {
      reserve: () => Promise.resolve({ status: 'new' }),
      complete: () => Promise.resolve(),
      release: () => Promise.resolve(),
    },
    events: createEventBus(createLogger({ level: 'silent', service: 'seed' })),
    clock: systemClock,
    generateId,
  });
  const total = 40;
  for (let index = 0; index < total; index += 1) await service.create(userId, demoJob(index));
  process.stdout.write(`Seeded ${String(total)} jobs for ${DEMO_EMAIL}.\n`);
} finally {
  await handle.close();
}
