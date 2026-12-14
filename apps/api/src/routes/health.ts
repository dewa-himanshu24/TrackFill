import type { FastifyInstance } from 'fastify';

/** Liveness only: the process is up. Readiness (`/readyz`, DB + Redis) arrives with the data layer in M1. */
export function registerHealthRoutes(app: FastifyInstance): void {
  app.get('/healthz', () => ({ status: 'ok' }));
}
