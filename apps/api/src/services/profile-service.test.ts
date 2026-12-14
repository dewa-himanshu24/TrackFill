import { emptyProfile, lakhsToMoney, profileInputSchema, unitsToMoney } from '@trackfill/shared';
import { describe, expect, it } from 'vitest';

import { createFieldCipher, parseKeyring } from '../crypto/field-cipher.ts';
import { createHarness, TEST_PROFILE_KEYS, userId } from '../testing/fakes.ts';
import { cleanFileName, createProfileService, RESUME_LINK_SECONDS } from './profile-service.ts';

const alice = userId(1);
const bob = userId(2);
const pdf = (size = 32) => {
  const bytes = Buffer.alloc(size, 0x20);
  bytes.write('%PDF-1.7');
  return bytes;
};

function setup() {
  const harness = createHarness();
  harness.profiles.users.set(alice, 'IN');
  harness.profiles.users.set(bob, 'US');
  return harness;
}

const input = () =>
  profileInputSchema.parse({
    ...emptyProfile('IN'),
    fullName: 'Asha Rao',
    email: 'asha@example.com',
    india: {
      currentCtc: lakhsToMoney(18),
      expectedCtc: lakhsToMoney(26.5),
      noticePeriodDays: 30,
      preferredCities: ['Pune'],
    },
    us: { ...emptyProfile('IN').us, desiredSalary: unitsToMoney(150000, 'USD') },
  });

describe('profile service', () => {
  it('returns an empty profile in the user country before anything is saved', async () => {
    const { profile } = setup();
    expect(await profile.get(bob)).toEqual(emptyProfile('US'));
  });

  it('refuses users that do not exist', async () => {
    const { profile } = setup();
    await expect(profile.get(userId(9))).rejects.toThrow('Sign in');
  });

  it('encrypts salaries and self-identification, and reads them back', async () => {
    const { profile, profiles } = setup();
    const saved = await profile.save(alice, { ...input(), country: 'US' });
    expect(saved.india.expectedCtc).toEqual(lakhsToMoney(26.5));
    expect(saved.country).toBe('US');
    expect(profiles.users.get(alice)).toBe('US');

    const row = profiles.rows.get(alice);
    const stored = JSON.stringify(row);
    expect(stored).not.toContain('180000000');
    expect(stored).not.toContain('decline');
    expect(row?.keyVersion).toBe(1);
    expect(row?.currentCtcEncrypted).toMatch(/^[A-Za-z0-9+/]+=*$/u);
    expect(await profile.get(alice)).toEqual(saved);
  });

  it('binds each ciphertext to its user and field', async () => {
    const { profile, profiles } = setup();
    await profile.save(alice, input());
    await profile.save(bob, input());
    const aliceRow = profiles.rows.get(alice);
    const bobRow = profiles.rows.get(bob);
    if (aliceRow === undefined || bobRow === undefined) throw new Error('rows missing');
    profiles.rows.set(bob, { ...bobRow, currentCtcEncrypted: aliceRow.currentCtcEncrypted });
    await expect(profile.get(bob)).rejects.toThrow('authentication');
    profiles.rows.set(alice, { ...aliceRow, expectedCtcEncrypted: aliceRow.currentCtcEncrypted });
    await expect(profile.get(alice)).rejects.toThrow('authentication');
  });

  it('re-encrypts with the newest key on save after rotation', async () => {
    const harness = setup();
    await harness.profile.save(alice, input());
    const rotated = createProfileService({
      repository: harness.profiles.repository,
      cipher: createFieldCipher(
        parseKeyring(`${TEST_PROFILE_KEYS},2:${Buffer.alloc(32, 9).toString('base64')}`),
      ),
      storage: harness.storage,
      clock: harness.clock,
      generateId: () => 'id',
    });
    const before = await rotated.get(alice);
    expect(before.india.currentCtc).toEqual(lakhsToMoney(18));
    await rotated.save(alice, input());
    expect(harness.profiles.rows.get(alice)?.keyVersion).toBe(2);
    expect((await rotated.get(alice)).india.currentCtc).toEqual(lakhsToMoney(18));
  });
});

describe('résumé', () => {
  it('stores a PDF, replaces the old one and deletes it', async () => {
    const { profile, storage } = setup();
    const first = await profile.uploadResume(alice, { fileName: 'cv.pdf', bytes: pdf() });
    expect(first.resume).toEqual({
      fileName: 'cv.pdf',
      sizeBytes: 32,
      uploadedAt: '2026-12-14T10:00:00.000Z',
    });
    expect(storage.objects.size).toBe(1);
    await profile.uploadResume(alice, { fileName: 'cv-2.pdf', bytes: pdf(40) });
    expect([...storage.objects.keys()]).toEqual([
      expect.stringMatching(new RegExp(`^resumes/${alice}/.+\\.pdf$`, 'u')),
    ]);
    expect((await profile.resumeFile(alice)).fileName).toBe('cv-2.pdf');
    expect((await profile.resumeFile(alice)).bytes.length).toBe(40);
  });

  it('accepts only non-empty PDFs up to 5 MB', async () => {
    const { profile, storage } = setup();
    await expect(
      profile.uploadResume(alice, {
        fileName: 'a.pdf',
        bytes: Buffer.from('PK\u0003\u0004 a zip'),
      }),
    ).rejects.toThrow('must be a PDF');
    await expect(
      profile.uploadResume(alice, { fileName: 'a.pdf', bytes: Buffer.alloc(0) }),
    ).rejects.toThrow('empty');
    await expect(
      profile.uploadResume(alice, { fileName: 'a.pdf', bytes: pdf(5 * 1024 * 1024 + 1) }),
    ).rejects.toThrow('5 MB');
    expect(storage.objects.size).toBe(0);
  });

  it('removes the stored object when saving the row fails', async () => {
    const harness = setup();
    harness.profiles.repository.setResume = () => Promise.reject(new Error('database down'));
    await expect(
      harness.profile.uploadResume(alice, { fileName: 'cv.pdf', bytes: pdf() }),
    ).rejects.toThrow('database down');
    expect(harness.storage.objects.size).toBe(0);
  });

  it('gives a 5-minute link, and nothing once deleted', async () => {
    const { profile, storage } = setup();
    await expect(profile.resumeLink(alice)).rejects.toThrow('No résumé');
    await profile.uploadResume(alice, { fileName: 'cv.pdf', bytes: pdf() });
    expect(await profile.resumeLink(alice)).toEqual({
      url: expect.stringContaining(`expires=${RESUME_LINK_SECONDS.toString()}`) as string,
      expiresAt: '2026-12-14T10:05:00.000Z',
    });
    await profile.removeResume(alice);
    expect(storage.objects.size).toBe(0);
    expect((await profile.get(alice)).resume).toBeNull();
    await expect(profile.resumeFile(alice)).rejects.toThrow('No résumé');
    await profile.removeResume(alice);
  });

  it('reports a missing object as no résumé', async () => {
    const { profile, storage } = setup();
    await profile.uploadResume(alice, { fileName: 'cv.pdf', bytes: pdf() });
    storage.objects.clear();
    await expect(profile.resumeFile(alice)).rejects.toThrow('No résumé');
  });

  it("keeps one user's résumé away from another", async () => {
    const { profile } = setup();
    await profile.uploadResume(alice, { fileName: 'cv.pdf', bytes: pdf() });
    await expect(profile.resumeFile(bob)).rejects.toThrow('No résumé');
  });
});

describe('cleanFileName', () => {
  it('drops paths and control characters and keeps a .pdf name', () => {
    expect(cleanFileName('C:\\Users\\me\\CV final.pdf')).toBe('CV final.pdf');
    expect(cleanFileName('../../etc/passwd')).toBe('passwd.pdf');
    expect(cleanFileName('a\u0000b\u001f.PDF')).toBe('ab.PDF');
    expect(cleanFileName(undefined)).toBe('resume.pdf');
    expect(cleanFileName('   ')).toBe('resume.pdf');
    expect(cleanFileName('x'.repeat(500))).toHaveLength(200);
  });
});
