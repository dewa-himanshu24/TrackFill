import { emptyProfile, profileInputSchema } from '@trackfill/shared';
import type { FastifyInstance } from 'fastify';
import { afterEach, describe, expect, it } from 'vitest';

import { buildApp } from '../app.ts';
import { createHarness, fakeAppDependencies, userId } from '../testing/fakes.ts';

const ORIGIN = 'http://localhost:5173';
const alice = userId(1);
const signedIn = { cookie: `test-user=${alice}`, origin: ORIGIN };
let server: FastifyInstance | undefined;

async function start() {
  const harness = createHarness();
  harness.profiles.users.set(alice, 'IN');
  server = await buildApp(fakeAppDependencies({ profile: harness.profile }));
  return { server, harness };
}

afterEach(async () => {
  await server?.close();
  server = undefined;
});

const pdf = Buffer.concat([Buffer.from('%PDF-1.7\n'), Buffer.alloc(64, 0x20)]);

describe('profile routes', () => {
  it('needs a signed-in user', async () => {
    const { server } = await start();
    const response = await server.inject({ method: 'GET', url: '/api/v1/profile' });
    expect(response.statusCode).toBe(401);
  });

  it('reads and replaces the profile, never cached', async () => {
    const { server } = await start();
    const empty = await server.inject({ method: 'GET', url: '/api/v1/profile', headers: signedIn });
    expect(empty.json()).toEqual(emptyProfile('IN'));
    expect(empty.headers['cache-control']).toBe('no-store');

    const body = profileInputSchema.parse({ ...emptyProfile('US'), fullName: 'Asha Rao' });
    const saved = await server.inject({
      method: 'PUT',
      url: '/api/v1/profile',
      headers: signedIn,
      payload: body,
    });
    expect(saved.statusCode).toBe(200);
    expect(saved.json()).toMatchObject({ country: 'US', fullName: 'Asha Rao' });

    const invalid = await server.inject({
      method: 'PUT',
      url: '/api/v1/profile',
      headers: signedIn,
      payload: { ...body, linkedinUrl: 'javascript:alert(1)' },
    });
    expect(invalid.statusCode).toBe(400);
  });

  it('uploads, links, downloads and deletes the résumé', async () => {
    const { server } = await start();
    const upload = await server.inject({
      method: 'PUT',
      url: '/api/v1/profile/resume',
      headers: {
        ...signedIn,
        'content-type': 'application/pdf',
        'x-file-name': encodeURIComponent('Résumé.pdf'),
      },
      payload: pdf,
    });
    expect(upload.statusCode).toBe(200);
    expect(upload.json()).toMatchObject({
      resume: { fileName: 'Résumé.pdf', sizeBytes: pdf.length },
    });

    const link = await server.inject({
      method: 'GET',
      url: '/api/v1/profile/resume',
      headers: signedIn,
    });
    expect(link.json()).toMatchObject({ url: expect.stringContaining('https://') as string });

    const file = await server.inject({
      method: 'GET',
      url: '/api/v1/profile/resume/file',
      headers: signedIn,
    });
    expect(file.statusCode).toBe(200);
    expect(file.headers['content-type']).toBe('application/pdf');
    expect(file.headers['content-disposition']).toContain(`filename*=UTF-8''R%C3%A9sum%C3%A9.pdf`);
    expect(file.headers['cache-control']).toBe('no-store');
    expect(file.rawPayload.equals(pdf)).toBe(true);

    const removed = await server.inject({
      method: 'DELETE',
      url: '/api/v1/profile/resume',
      headers: signedIn,
    });
    expect(removed.statusCode).toBe(204);
    const gone = await server.inject({
      method: 'GET',
      url: '/api/v1/profile/resume',
      headers: signedIn,
    });
    expect(gone.statusCode).toBe(404);
  });

  it('refuses other content types, non-PDF bytes, bad names and oversized files', async () => {
    const { server } = await start();
    const send = (headers: Record<string, string>, payload: Buffer) =>
      server.inject({
        method: 'PUT',
        url: '/api/v1/profile/resume',
        headers: { ...signedIn, ...headers },
        payload,
      });
    expect((await send({ 'content-type': 'application/octet-stream' }, pdf)).statusCode).toBe(415);
    expect(
      (await send({ 'content-type': 'application/pdf' }, Buffer.from('GIF89a'))).statusCode,
    ).toBe(400);
    const badName = await send(
      { 'content-type': 'application/pdf', 'x-file-name': '%E0%A4%A' },
      pdf,
    );
    expect(badName.json()).toMatchObject({ resume: { fileName: 'resume.pdf' } });
    const big = Buffer.concat([pdf, Buffer.alloc(5 * 1024 * 1024)]);
    expect((await send({ 'content-type': 'application/pdf' }, big)).statusCode).toBe(413);
  });

  it('blocks cross-site uploads', async () => {
    const { server } = await start();
    const response = await server.inject({
      method: 'PUT',
      url: '/api/v1/profile/resume',
      headers: { ...signedIn, origin: 'https://evil.example', 'content-type': 'application/pdf' },
      payload: pdf,
    });
    expect(response.statusCode).toBe(403);
  });
});
