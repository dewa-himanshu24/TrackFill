import { REDACTED_LOG_PATHS } from '@trackfill/shared';
import { pino, type DestinationStream, type Logger, type LevelWithSilent } from 'pino';

interface LoggerOptions {
  readonly level: LevelWithSilent;
  readonly service: string;
  /** Where logs go; stdout when omitted (twelve-factor). Tests pass a memory stream. */
  readonly destination?: DestinationStream;
}

export function createLogger(options: LoggerOptions): Logger {
  return pino(
    {
      level: options.level,
      base: { service: options.service },
      redact: { paths: [...REDACTED_LOG_PATHS], censor: '[redacted]' },
    },
    options.destination,
  );
}
