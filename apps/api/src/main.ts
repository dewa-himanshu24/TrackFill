import { buildApp } from './app.ts';
import { createContainer } from './container.ts';
import { loadApiEnv } from './env.ts';
import { createLogger } from './logger.ts';

const env = loadApiEnv(process.env);
const logger = createLogger({ level: env.LOG_LEVEL, service: 'api' });
const container = createContainer(env, logger);
const app = await buildApp(container.deps);

const shutdown = async (signal: NodeJS.Signals): Promise<void> => {
  logger.info({ signal }, 'shutting down');
  await app.close();
  await container.close();
  process.exit(0);
};

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.once(signal, (received) => void shutdown(received));
}

await app.listen({ host: env.API_HOST, port: env.API_PORT });
