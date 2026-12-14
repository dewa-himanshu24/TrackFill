import { Writable } from 'node:stream';
import { describe, expect, it } from 'vitest';
import { createLogger } from './logger.ts';

function captureLogs(): { stream: Writable; lines: () => string } {
  const chunks: string[] = [];
  const stream = new Writable({
    write(chunk: Buffer, _encoding, callback) {
      chunks.push(chunk.toString());
      callback();
    },
  });
  return { stream, lines: () => chunks.join('') };
}

describe('createLogger', () => {
  it('redacts sensitive fields and auth headers', () => {
    const { stream, lines } = captureLogs();
    const logger = createLogger({ level: 'info', service: 'api-test', destination: stream });

    logger.info(
      {
        user: { email: 'someone@example.com', phone: '+91 98765 43210', expectedCtc: 2_500_000 },
        req: { headers: { authorization: 'Bearer abc.def', cookie: 'session=xyz' } },
      },
      'request',
    );

    const output = lines();
    expect(output).not.toContain('someone@example.com');
    expect(output).not.toContain('98765');
    expect(output).not.toContain('2500000');
    expect(output).not.toContain('Bearer abc.def');
    expect(output).not.toContain('session=xyz');
    expect(output).toContain('[redacted]');
  });
});
