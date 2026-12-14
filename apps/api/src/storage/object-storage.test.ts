import { describe, expect, it } from 'vitest';

import { attachmentHeader, createMemoryStorage } from './object-storage.ts';

describe('attachmentHeader', () => {
  it('keeps ASCII names and encodes others', () => {
    expect(attachmentHeader('cv.pdf')).toBe(
      `attachment; filename="cv.pdf"; filename*=UTF-8''cv.pdf`,
    );
    expect(attachmentHeader('Résumé "final".pdf')).toBe(
      `attachment; filename="R_sum_ _final_.pdf"; filename*=UTF-8''R%C3%A9sum%C3%A9%20%22final%22.pdf`,
    );
  });
});

describe('memory storage', () => {
  it('stores, reads, signs and deletes objects', async () => {
    const storage = createMemoryStorage();
    await storage.put('a/b.pdf', new Uint8Array([1, 2]), 'application/pdf');
    expect(await storage.get('a/b.pdf')).toEqual({
      bytes: new Uint8Array([1, 2]),
      contentType: 'application/pdf',
    });
    expect(await storage.signedUrl('a/b.pdf', { expiresInSeconds: 300, fileName: 'b.pdf' })).toBe(
      'https://storage.test/a/b.pdf?expires=300',
    );
    await storage.delete('a/b.pdf');
    await storage.delete('a/b.pdf');
    expect(await storage.get('a/b.pdf')).toBeUndefined();
  });
});
