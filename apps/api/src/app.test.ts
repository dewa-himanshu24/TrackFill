import type { FastifyInstance } from 'fastify';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { buildApp } from './app.ts';
import { createLogger } from './logger.ts';

let app: FastifyInstance;

beforeEach(() => {
  app = buildApp({ logger: createLogger({ level: 'silent', service: 'api-test' }) });
});

afterEach(async () => {
  await app.close();
});

describe('GET /healthz', () => {
  it('reports the process is alive and returns a request id', async () => {
    const response = await app.inject({ method: 'GET', url: '/healthz' });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ status: 'ok' });
    expect(response.headers['x-request-id']).toMatch(/^[0-9a-f-]{36}$/u);
  });

  it('echoes an incoming request id', async () => {
    const response = await app.inject({
      method: 'GET',
      url: '/healthz',
      headers: { 'x-request-id': 'req-123' },
    });

    expect(response.headers['x-request-id']).toBe('req-123');
  });
});
