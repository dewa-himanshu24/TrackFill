/**
 * Log fields that must never be written in clear text (PROMPT.md §5.3).
 * Paths use pino's redaction syntax; every server process passes this list
 * to its logger, and each one has a test that asserts redaction.
 */
export const REDACTED_LOG_PATHS: readonly string[] = [
  'req.headers.authorization',
  'req.headers.cookie',
  'res.headers["set-cookie"]',
  '*.password',
  '*.token',
  '*.accessToken',
  '*.refreshToken',
  '*.email',
  '*.phone',
  '*.currentCtc',
  '*.expectedCtc',
  '*.desiredSalary',
  '*.selfId',
  '*.fullName',
  '*.fileName',
];
