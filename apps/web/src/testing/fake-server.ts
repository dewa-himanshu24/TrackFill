/**
 * An in-memory stand-in for the API, served through a fake `fetch`, so component tests run the
 * real api client, query hooks and router without a network. It follows the API's contracts
 * (shared zod schemas) but none of its storage rules beyond what the UI needs.
 */
import {
  type BillingSummary,
  type CurrentUser,
  type Invoice,
  emptyProfile,
  type Job,
  type JobEvent,
  type JobStage,
  orderKeyBetween,
  PLAN_LIMITS,
  PROBLEM_TYPES,
  type Profile,
} from '@trackfill/shared';

export interface FakeServer {
  readonly fetch: typeof fetch;
  readonly jobs: Job[];
  profile: Profile;
  /** The signed-in user, as GET /api/v1/me returns it. */
  me: CurrentUser;
  readonly requests: string[];
  signedIn: boolean;
  /** Paths (method + path prefix, e.g. "POST /api/v1/jobs/") that answer with this status. */
  readonly failures: Map<string, number>;
  /** What GET /api/v1/billing returns; a free user's usage is counted from `jobs`. */
  billing: Omit<BillingSummary, 'activeJobs'>;
  invoices: Invoice[];
}

/** Where the fake checkout "redirects"; tests stub navigation. */
export const FAKE_CHECKOUT_URL = 'https://checkout.test/pay/sub_fake1';

function billingOf(server: FakeServer): BillingSummary {
  const limit = PLAN_LIMITS.free.activeJobs ?? 0;
  const count = server.jobs.filter((job) => job.stage !== 'archived').length;
  return {
    ...server.billing,
    activeJobs: server.billing.plan === 'pro' ? null : { count, limit },
  };
}

const NOW = '2026-12-01T10:00:00.000Z';
let counter = 0;

/** A job that passes `jobSchema`; ids are valid UUIDs. */
export function fakeJob(overrides: Partial<Job> = {}): Job {
  counter += 1;
  const suffix = counter.toString(16).padStart(12, '0');
  return {
    id: `0190a000-0000-7000-8000-${suffix}`,
    source: 'manual',
    url: null,
    title: `Engineer ${String(counter)}`,
    company: `Company ${String(counter)}`,
    location: null,
    salaryText: null,
    expText: null,
    description: null,
    notes: null,
    stage: 'saved',
    position: `a${String(counter)}`,
    appliedAt: null,
    archivedAt: null,
    createdAt: NOW,
    updatedAt: NOW,
    reminder: null,
    readOnly: false,
    ...overrides,
  } as Job;
}

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': status >= 400 ? 'application/problem+json' : 'application/json' },
  });

const problem = (status: number, title: string) =>
  json(status, {
    type: status === 401 ? PROBLEM_TYPES.unauthenticated : PROBLEM_TYPES.notFound,
    title,
    status,
  });

const ME = {
  id: '0190a000-0000-7000-8000-ffffffffffff',
  email: 'demo@example.com',
  name: 'Demo User',
  image: null,
  country: 'IN',
  timezone: 'Asia/Kolkata',
  timezoneSet: true,
  reminderEmails: true,
  plan: 'free',
} as CurrentUser;

type Handler = (
  server: FakeServer,
  match: RegExpMatchArray,
  body: unknown,
  init: RequestInit | undefined,
) => Response;

function findJob(server: FakeServer, id: string | undefined): Job | undefined {
  return server.jobs.find((job) => job.id === id);
}

function moveJob(server: FakeServer, job: Job, body: { stage: JobStage; afterId: string | null }) {
  const column = server.jobs
    .filter((item) => item.stage === body.stage && item.id !== job.id)
    .sort((a, b) => (a.position < b.position ? -1 : 1));
  const index = body.afterId === null ? -1 : column.findIndex((item) => item.id === body.afterId);
  const before = column[index]?.position ?? null;
  const after = column[index + 1]?.position ?? null;
  Object.assign(job, {
    stage: body.stage,
    position: orderKeyBetween(index === -1 ? null : before, after),
    updatedAt: new Date().toISOString(),
  });
  return json(200, job);
}

const routes: [string, RegExp, Handler][] = [
  ['GET', /^\/api\/v1\/auth\/providers$/u, () => json(200, { google: false, testSignIn: true })],
  [
    'POST',
    /^\/api\/v1\/test\/sign-in$/u,
    (server) => {
      server.signedIn = true;
      return json(200, server.me);
    },
  ],
  [
    'POST',
    /^\/api\/auth\/sign-out$/u,
    (server) => {
      server.signedIn = false;
      return json(200, { success: true });
    },
  ],
  ['GET', /^\/api\/v1\/me$/u, (server) => json(200, server.me)],
  [
    'GET',
    /^\/api\/v1\/jobs$/u,
    (server) =>
      json(200, {
        items: [...server.jobs].sort((a, b) => (a.position < b.position ? -1 : 1)),
        nextCursor: null,
      }),
  ],
  [
    'GET',
    /^\/api\/v1\/jobs\/([^/]+)\/events$/u,
    (server, match) => {
      const job = findJob(server, match[1]);
      if (job === undefined) return problem(404, 'Not found');
      const created: JobEvent = {
        id: '0190a000-0000-7000-9000-000000000001',
        type: 'created',
        payload: { stage: 'saved', source: job.source },
        createdAt: job.createdAt,
      } as JobEvent;
      return json(200, { items: [created] });
    },
  ],
  [
    'GET',
    /^\/api\/v1\/jobs\/([^/]+)$/u,
    (server, match) => {
      const job = findJob(server, match[1]);
      return job === undefined ? problem(404, 'Not found') : json(200, job);
    },
  ],
  [
    'POST',
    /^\/api\/v1\/jobs\/([^/]+)\/move$/u,
    (server, match, body) => {
      const job = findJob(server, match[1]);
      if (job === undefined) return problem(404, 'Not found');
      return moveJob(server, job, body as { stage: JobStage; afterId: string | null });
    },
  ],
  [
    'PATCH',
    /^\/api\/v1\/jobs\/([^/]+)$/u,
    (server, match, body) => {
      const job = findJob(server, match[1]);
      if (job === undefined) return problem(404, 'Not found');
      Object.assign(job, body, { updatedAt: new Date().toISOString() });
      return json(200, job);
    },
  ],
  [
    'DELETE',
    /^\/api\/v1\/jobs\/([^/]+)$/u,
    (server, match) => {
      const index = server.jobs.findIndex((job) => job.id === match[1]);
      if (index === -1) return problem(404, 'Not found');
      server.jobs.splice(index, 1);
      return new Response(null, { status: 204 });
    },
  ],
  [
    'POST',
    /^\/api\/v1\/jobs$/u,
    (server, _match, body) => {
      const usage = billingOf(server).activeJobs;
      if (usage !== null && usage.count >= usage.limit) {
        return json(403, {
          type: PROBLEM_TYPES.planLimit,
          title: 'Free plan limit reached',
          status: 403,
        });
      }
      const last = server.jobs.filter((job) => job.stage === 'saved').at(-1);
      const job = fakeJob({
        ...(body as Partial<Job>),
        position: orderKeyBetween(last?.position ?? null, null),
      });
      server.jobs.push(job);
      return json(201, { job, duplicate: false });
    },
  ],
];

routes.push([
  'POST',
  /^\/api\/v1\/extension\/codes$/u,
  () =>
    json(201, { code: FAKE_CONNECT_CODE, expiresAt: new Date(Date.now() + 60_000).toISOString() }),
]);

routes.push(
  ['GET', /^\/api\/v1\/profile$/u, (server) => json(200, server.profile)],
  [
    'PUT',
    /^\/api\/v1\/profile$/u,
    (server, _match, body) => {
      server.profile = { ...server.profile, ...(body as object), updatedAt: NOW };
      return json(200, server.profile);
    },
  ],
  [
    'PUT',
    /^\/api\/v1\/profile\/resume$/u,
    (server, _match, _body, init) => {
      const headers = new Headers(init?.headers);
      const file = init?.body instanceof Blob ? init.body : new Blob();
      server.profile = {
        ...server.profile,
        resume: {
          fileName: decodeURIComponent(headers.get('x-file-name') ?? 'resume.pdf'),
          sizeBytes: file.size,
          uploadedAt: NOW,
        },
      };
      return json(200, server.profile);
    },
  ],
  [
    'GET',
    /^\/api\/v1\/profile\/resume$/u,
    (server) =>
      server.profile.resume === null
        ? problem(404, 'No résumé uploaded')
        : json(200, { url: 'https://storage.test/resume.pdf', expiresAt: NOW }),
  ],
  [
    'DELETE',
    /^\/api\/v1\/profile\/resume$/u,
    (server) => {
      server.profile = { ...server.profile, resume: null };
      return new Response(null, { status: 204 });
    },
  ],
);

routes.push(
  [
    'PUT',
    /^\/api\/v1\/jobs\/([^/]+)\/reminder$/u,
    (server, match, body) => {
      const job = findJob(server, match[1]);
      if (job === undefined) return problem(404, 'Not found');
      const input = body as { dueDate: string; note?: string | null };
      job.reminder = {
        id: `0190a000-0000-7000-a000-${String((counter += 1)).padStart(12, '0')}`,
        jobId: job.id,
        dueDate: input.dueDate,
        timeZone: server.me.timezone,
        dueAt: `${input.dueDate}T03:30:00.000Z`,
        note: input.note ?? null,
        status: 'pending',
        sentAt: null,
      };
      return json(200, job.reminder);
    },
  ],
  [
    'DELETE',
    /^\/api\/v1\/jobs\/([^/]+)\/reminder$/u,
    (server, match) => {
      const job = findJob(server, match[1]);
      if (job === undefined) return problem(404, 'Not found');
      job.reminder = null;
      return new Response(null, { status: 204 });
    },
  ],
  [
    'PATCH',
    /^\/api\/v1\/me$/u,
    (server, _match, body) => {
      const input = body as {
        timezone?: string;
        timezoneSource?: string;
        reminderEmails?: boolean;
      };
      const zoneApplies =
        input.timezone !== undefined &&
        (input.timezoneSource !== 'browser' || !server.me.timezoneSet);
      server.me = {
        ...server.me,
        ...(zoneApplies ? { timezone: input.timezone, timezoneSet: true } : {}),
        ...(input.reminderEmails === undefined ? {} : { reminderEmails: input.reminderEmails }),
      };
      return json(200, server.me);
    },
  ],
);

routes.push(
  ['GET', /^\/api\/v1\/billing$/u, (server) => json(200, billingOf(server))],
  ['POST', /^\/api\/v1\/billing\/checkout$/u, () => json(201, { url: FAKE_CHECKOUT_URL })],
  [
    'POST',
    /^\/api\/v1\/billing\/cancel$/u,
    (server) => {
      const subscription = server.billing.subscription;
      if (subscription === null) return problem(409, 'Nothing to cancel');
      server.billing = {
        ...server.billing,
        subscription: { ...subscription, cancelAtPeriodEnd: true },
      };
      return json(200, billingOf(server));
    },
  ],
  ['GET', /^\/api\/v1\/billing\/invoices$/u, (server) => json(200, { items: server.invoices })],
);

const PUBLIC = new Set(['/api/v1/auth/providers', '/api/v1/test/sign-in']);

/** The one-time code the fake server hands out for connecting the extension. */
export const FAKE_CONNECT_CODE = 'c'.repeat(43);

function handle(
  server: FakeServer,
  method: string,
  path: string,
  body: unknown,
  init: RequestInit | undefined,
): Response {
  for (const [prefix, status] of server.failures) {
    if (`${method} ${path}`.startsWith(prefix)) return problem(status, 'Failed on purpose');
  }
  if (!server.signedIn && !PUBLIC.has(path)) return problem(401, 'Sign in required');
  for (const [routeMethod, pattern, handler] of routes) {
    const match = routeMethod === method ? path.match(pattern) : null;
    if (match !== null) return handler(server, match, body, init);
  }
  return problem(404, `No fake route for ${method} ${path}`);
}

export function createFakeServer(
  options: {
    jobs?: Job[];
    signedIn?: boolean;
    profile?: Profile;
    me?: Partial<CurrentUser>;
    billing?: Partial<FakeServer['billing']>;
  } = {},
): FakeServer {
  const server: FakeServer = {
    jobs: options.jobs ?? [],
    profile: options.profile ?? emptyProfile('IN'),
    me: { ...ME, ...options.me },
    requests: [],
    signedIn: options.signedIn ?? true,
    failures: new Map(),
    billing: { plan: 'free', country: 'IN', subscription: null, ...options.billing },
    invoices: [],
    fetch: (input, init) => {
      const href =
        typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
      const url = new URL(href, 'http://localhost');
      const method = init?.method ?? 'GET';
      server.requests.push(`${method} ${url.pathname}`);
      const body: unknown = typeof init?.body === 'string' ? JSON.parse(init.body) : undefined;
      return Promise.resolve(handle(server, method, url.pathname, body, init));
    },
  };
  return server;
}
