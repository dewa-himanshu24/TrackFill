import { REDACTED_LOG_PATHS } from '@trackfill/shared';
import { pino, type DestinationStream, type Logger, type LevelWithSilent } from 'pino';

interface LoggerOptions {
  readonly level: LevelWithSilent;
  /** Where logs go; stdout when omitted. Tests pass a memory stream. */
  readonly destination?: DestinationStream;
}

export function createLogger(options: LoggerOptions): Logger {
  return pino(
    {
      level: options.level,
      base: { service: 'worker' },
      redact: { paths: [...REDACTED_LOG_PATHS], censor: '[redacted]' },
    },
    options.destination,
  );
}
