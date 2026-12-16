/**
 * Starts the stack the end-to-end tests run against: Postgres and Redis in Testcontainers (the
 * same images as compose.yaml), migrations, the API with NODE_ENV=test and TEST_AUTH, the Vite
 * dev server proxying /api to it, an extension build that talks to that web origin, and a static
 * server for the stand-in job pages. Returns a teardown that stops everything it started.
 */
import { type ChildProcess, spawn } from 'node:child_process';
import { once } from 'node:events';
import { readFile } from 'node:fs/promises';
import { createServer as createHttpServer, type Server } from 'node:http';
import { createServer } from 'node:net';
import { basename } from 'node:path';
import { fileURLToPath } from 'node:url';

import { PostgreSqlContainer } from '@testcontainers/postgresql';
import { RedisContainer } from '@testcontainers/redis';

import { API_PORT, PAGES_PORT, PAGES_URL, WEB_PORT, WEB_URL } from './stack.ts';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const API_URL = `http://127.0.0.1:${String(API_PORT)}`;
const START_TIMEOUT_MS = 60_000;
// Matches LOCAL_AUTH_SECRET in apps/api/src/env.ts; never valid in production.
const TEST_AUTH_SECRET = 'local-dev-secret-not-for-production-use-0000';

function start(command: string, args: string[], env: NodeJS.ProcessEnv, cwd = ROOT): ChildProcess {
  const child = spawn(command, args, {
    cwd,
    env: { ...process.env, ...env },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  const verbose = process.env['E2E_VERBOSE'] === 'true';
  child.stdout.on('data', (chunk: Buffer) => {
    if (verbose) process.stdout.write(chunk);
  });
  child.stderr.on('data', (chunk: Buffer) => process.stderr.write(chunk));
  return child;
}

async function run(
  command: string,
  args: string[],
  env: NodeJS.ProcessEnv,
  cwd = ROOT,
): Promise<void> {
  const child = start(command, args, env, cwd);
  const [code] = (await once(child, 'exit')) as [number | null];
  if (code !== 0) throw new Error(`${command} ${args.join(' ')} exited with ${String(code)}`);
}

async function waitForUrl(url: string): Promise<void> {
  const deadline = Date.now() + START_TIMEOUT_MS;
  while (Date.now() < deadline) {
    try {
      const response = await fetch(url);
      if (response.ok) return;
    } catch {
      // Not listening yet.
    }
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  throw new Error(`${url} did not become ready within ${String(START_TIMEOUT_MS / 1000)}s`);
}

/** Fails fast when a port is taken, so a leftover server never answers for this run. */
async function assertPortFree(port: number): Promise<void> {
  const server = createServer();
  try {
    server.listen(port, 'localhost');
    await once(server, 'listening');
  } catch {
    throw new Error(`Port ${String(port)} is in use; stop whatever is listening there first.`);
  } finally {
    server.close();
  }
}

async function stop(child: ChildProcess): Promise<void> {
  if (child.exitCode !== null || child.signalCode !== null) return;
  child.kill('SIGTERM');
  await once(child, 'exit');
}

/** Builds the extension for this stack: its web origin, plus read access to the pages server. */
function buildExtension(): Promise<void> {
  return run(
    'node',
    ['node_modules/wxt/bin/wxt.mjs', 'build'],
    { WXT_WEB_ORIGIN: WEB_URL, WXT_E2E_HOSTS: PAGES_URL },
    `${ROOT}apps/extension`,
  );
}

/** Serves `e2e/pages/*.html` by file name only, so nothing outside that folder is reachable. */
async function servePages(): Promise<Server> {
  const server = createHttpServer((request, response) => {
    const name = basename(new URL(request.url ?? '/', PAGES_URL).pathname);
    readFile(new URL(`pages/${name}`, import.meta.url))
      .then((body) => {
        response.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }).end(body);
      })
      .catch(() => {
        response.writeHead(404).end();
      });
  });
  server.listen(PAGES_PORT, 'localhost');
  await once(server, 'listening');
  return server;
}

export default async function globalSetup(): Promise<() => Promise<void>> {
  await Promise.all([API_PORT, WEB_PORT, PAGES_PORT].map(assertPortFree));
  const [postgres, redis] = await Promise.all([
    new PostgreSqlContainer('postgres:19.0-alpine').start(),
    new RedisContainer('redis:8.12-alpine').start(),
  ]);
  const children: ChildProcess[] = [];
  let pages: Server | undefined;
  const teardown = async () => {
    pages?.close();
    await Promise.all(children.map(stop));
    await Promise.all([postgres.stop(), redis.stop()]);
  };

  try {
    pages = await servePages();
    const databaseUrl = postgres.getConnectionUri();
    await buildExtension();
    await run('node', ['apps/api/src/db/migrate.ts'], { DATABASE_URL: databaseUrl });
    children.push(
      start('node', ['apps/api/src/main.ts'], {
        NODE_ENV: 'test',
        TEST_AUTH: 'true',
        LOG_LEVEL: 'warn',
        // Résumés in memory: the E2E stack starts no object storage.
        STORAGE_DRIVER: 'memory',
        // Checkout through the fake provider's page; no Razorpay account needed (ADR 0021).
        BILLING_DRIVER: 'fake',
        API_PORT: String(API_PORT),
        WEB_ORIGIN: WEB_URL,
        DATABASE_URL: databaseUrl,
        REDIS_URL: redis.getConnectionUrl(),
        BETTER_AUTH_SECRET: TEST_AUTH_SECRET,
        GOOGLE_CLIENT_ID: '',
        GOOGLE_CLIENT_SECRET: '',
      }),
      // Vite runs directly (not through pnpm) so teardown signals the server itself.
      start(
        'node',
        ['node_modules/vite/bin/vite.js', '--host', 'localhost'],
        { WEB_PORT: String(WEB_PORT), API_PROXY_TARGET: API_URL },
        `${ROOT}apps/web`,
      ),
    );
    await waitForUrl(`${API_URL}/readyz`);
    await waitForUrl(WEB_URL);
  } catch (error) {
    await teardown();
    throw error;
  }
  return teardown;
}
