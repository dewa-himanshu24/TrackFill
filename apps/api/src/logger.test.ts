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
        profile: {
          fullName: 'Asha Rao',
          currentCtc: { amountMinor: '180000000' },
          desiredSalary: 150_000,
          selfId: { gender: 'female' },
        },
        resume: { fileName: 'Asha_Rao_CV.pdf' },
        req: { headers: { authorization: 'Bearer abc.def', cookie: 'session=xyz' } },
      },
      'request',
    );

    const output = lines();
    expect(output).not.toContain('someone@example.com');
    expect(output).not.toContain('98765');
    expect(output).not.toContain('2500000');
    for (const value of ['Asha', '180000000', '150000', 'female']) {
      expect(output).not.toContain(value);
    }
    expect(output).not.toContain('Bearer abc.def');
    expect(output).not.toContain('session=xyz');
    expect(output).toContain('[redacted]');
  });
});
