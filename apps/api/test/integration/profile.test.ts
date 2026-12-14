import { lakhsToMoney, profileSchema, resumeLinkSchema, unitsToMoney } from '@trackfill/shared';
import { sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { type Api, connectExtension, signIn, type SignedInUser, startApi } from './harness.ts';

let api: Api;
let user: SignedInUser;

beforeAll(async () => {
  api = await startApi();
  user = await signIn(api, 'Profile User');
});

afterAll(async () => {
  await api.close();
});

const body = {
  country: 'US',
  fullName: 'Profile User',
  email: 'profile.user@example.com',
  phone: '+1 415 555 0100',
  city: 'Austin',
  linkedinUrl: 'https://www.linkedin.com/in/test-user',
  githubUrl: null,
  portfolioUrl: null,
  yearsOfExperience: 6.5,
  skills: ['TypeScript', 'Postgres'],
  india: {
    currentCtc: lakhsToMoney(31.25),
    expectedCtc: lakhsToMoney(42),
    noticePeriodDays: 60,
    preferredCities: ['Pune', 'Bengaluru'],
  },
  us: {
    desiredSalary: unitsToMoney(185000, 'USD'),
    workAuthorization: 'visa',
    needsSponsorship: true,
    willingToRelocate: false,
    selfId: { gender: 'female', ethnicity: 'asian', veteran: 'decline', disability: 'decline' },
  },
};

describe('profile', () => {
  it('saves, reads back and sets the account country', async () => {
    const saved = await api.app.inject({
      method: 'PUT',
      url: '/api/v1/profile',
      headers: user.headers,
      payload: body,
    });
    expect(saved.statusCode).toBe(200);
    const profile = profileSchema.parse(saved.json());
    expect(profile).toMatchObject(body);

    const again = await api.app.inject({
      method: 'GET',
      url: '/api/v1/profile',
      headers: user.headers,
    });
    expect(profileSchema.parse(again.json())).toEqual(profile);
    const me = await api.app.inject({ method: 'GET', url: '/api/v1/me', headers: user.headers });
    expect(me.json()).toMatchObject({ country: 'US' });
  });

  it('stores salaries and self-identification only as ciphertext', async () => {
    const result = await api.database.db.execute(
      sql`select * from profiles where user_id = ${user.userId}`,
    );
    const row = result.rows[0];
    expect(row).toBeDefined();
    const stored = JSON.stringify(row);
    for (const secret of ['312500000', '420000000', '18500000', 'female', 'asian']) {
      expect(stored).not.toContain(secret);
    }
    expect(row).toMatchObject({ key_version: 1, city: 'Austin' });
  });

  it('is readable by the connected extension, with its résumé', async () => {
    const extension = await connectExtension(api, user);
    const pdf = Buffer.concat([Buffer.from('%PDF-1.4\n'), Buffer.alloc(128, 0x41)]);
    const upload = await api.app.inject({
      method: 'PUT',
      url: '/api/v1/profile/resume',
      headers: { ...user.headers, 'content-type': 'application/pdf', 'x-file-name': 'cv.pdf' },
      payload: pdf,
    });
    expect(upload.statusCode).toBe(200);

    const profile = await api.app.inject({
      method: 'GET',
      url: '/api/v1/profile',
      headers: extension.headers,
    });
    expect(profileSchema.parse(profile.json()).resume).toMatchObject({ fileName: 'cv.pdf' });
    const file = await api.app.inject({
      method: 'GET',
      url: '/api/v1/profile/resume/file',
      headers: extension.headers,
    });
    expect(file.rawPayload.equals(pdf)).toBe(true);
    const link = await api.app.inject({
      method: 'GET',
      url: '/api/v1/profile/resume',
      headers: user.headers,
    });
    expect(resumeLinkSchema.safeParse(link.json()).success).toBe(true);
  });

  it('is deleted with its user', async () => {
    const other = await signIn(api, 'Deleted User');
    await api.app.inject({
      method: 'PUT',
      url: '/api/v1/profile',
      headers: other.headers,
      payload: body,
    });
    await api.database.db.execute(sql`delete from users where id = ${other.userId}`);
    const result = await api.database.db.execute(
      sql`select 1 from profiles where user_id = ${other.userId}`,
    );
    expect(result.rows).toHaveLength(0);
  });
});
