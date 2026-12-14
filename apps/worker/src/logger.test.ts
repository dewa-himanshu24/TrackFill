import { Writable } from 'node:stream';
import { describe, expect, it } from 'vitest';
import { createLogger } from './logger.ts';

describe('createLogger', () => {
  it('redacts sensitive fields', () => {
    const chunks: string[] = [];
    const destination = new Writable({
      write(chunk: Buffer, _encoding, callback) {
        chunks.push(chunk.toString());
        callback();
      },
    });

    createLogger({ level: 'info', destination }).info(
      { reminder: { email: 'someone@example.com', token: 'secret-token' } },
      'sending reminder',
    );

    const output = chunks.join('');
    expect(output).not.toContain('someone@example.com');
    expect(output).not.toContain('secret-token');
  });
});
