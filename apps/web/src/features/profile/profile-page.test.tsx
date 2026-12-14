import { emptyProfile, lakhsToMoney } from '@trackfill/shared';
import { cleanup, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it } from 'vitest';

import { createFakeServer } from '../../testing/fake-server.ts';
import { renderApp } from '../../testing/render-app.tsx';

afterEach(cleanup);

describe('profile page', () => {
  it('shows India questions, saves salaries in lakhs and keeps them', async () => {
    const server = createFakeServer();
    renderApp(server, '/profile');
    const name = await screen.findByLabelText('Full name');
    await userEvent.type(name, 'Asha Rao');
    await userEvent.type(screen.getByLabelText('Current CTC (lakhs per annum)'), '12.5');
    await userEvent.type(screen.getByLabelText('Notice period (days)'), '30');
    expect(screen.queryByLabelText('Work authorization')).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: 'Save profile' }));
    await screen.findByText('Profile saved.');
    expect(server.profile).toMatchObject({
      fullName: 'Asha Rao',
      india: { currentCtc: lakhsToMoney(12.5), noticePeriodDays: 30 },
    });
  });

  it('switches to US questions with self-identification declined by default', async () => {
    const server = createFakeServer();
    renderApp(server, '/profile');
    await userEvent.click(await screen.findByRole('radio', { name: 'United States' }));
    expect(screen.queryByLabelText('Current CTC (lakhs per annum)')).toBeNull();
    expect(screen.getByLabelText<HTMLSelectElement>('Gender').value).toBe('decline');
    await userEvent.selectOptions(screen.getByLabelText('Will you need visa sponsorship?'), 'yes');
    await userEvent.click(screen.getByRole('button', { name: 'Save profile' }));
    await waitFor(() => {
      expect(server.profile).toMatchObject({ country: 'US', us: { needsSponsorship: true } });
    });
  });

  it('marks invalid fields and sends nothing', async () => {
    const server = createFakeServer();
    renderApp(server, '/profile');
    await userEvent.type(await screen.findByLabelText('LinkedIn URL'), 'linkedin.com/in/me');
    await userEvent.type(screen.getByLabelText('Expected CTC (lakhs per annum)'), 'a lot');
    await userEvent.click(screen.getByRole('button', { name: 'Save profile' }));
    expect(screen.getByLabelText('LinkedIn URL').getAttribute('aria-invalid')).toBe('true');
    expect(
      screen.getByLabelText('Expected CTC (lakhs per annum)').getAttribute('aria-invalid'),
    ).toBe('true');
    expect(server.requests).not.toContain('PUT /api/v1/profile');
  });

  it('says so when saving fails and keeps what was typed', async () => {
    const server = createFakeServer();
    server.failures.set('PUT /api/v1/profile', 500);
    renderApp(server, '/profile');
    await userEvent.type(await screen.findByLabelText('City'), 'Pune');
    await userEvent.click(screen.getByRole('button', { name: 'Save profile' }));
    await screen.findByText("Couldn't save your profile. Try again.");
    expect(screen.getByLabelText<HTMLInputElement>('City').value).toBe('Pune');
  });

  it('shows an error with retry when the profile cannot load', async () => {
    const server = createFakeServer();
    server.failures.set('GET /api/v1/profile', 500);
    renderApp(server, '/profile');
    await screen.findByRole('alert');
    server.failures.clear();
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByLabelText('Full name')).toBeDefined();
  });

  it('uploads, rejects non-PDFs and removes the résumé', async () => {
    const server = createFakeServer();
    renderApp(server, '/profile');
    const input = await screen.findByLabelText<HTMLInputElement>('Upload PDF');
    await userEvent.upload(input, new File(['hello'], 'notes.txt', { type: 'text/plain' }), {
      applyAccept: false,
    });
    await screen.findByText('Choose a PDF file.');
    await userEvent.upload(
      input,
      new File(['%PDF-1.7'], 'Asha CV.pdf', { type: 'application/pdf' }),
    );
    await screen.findByText(/Asha CV\.pdf/u);
    expect(server.profile.resume?.fileName).toBe('Asha CV.pdf');
    await userEvent.click(screen.getByRole('button', { name: 'Remove' }));
    await screen.findByText(/No résumé yet/u);
  });

  it('shows a saved résumé with its details', async () => {
    const server = createFakeServer({
      profile: {
        ...emptyProfile('IN'),
        resume: { fileName: 'cv.pdf', sizeBytes: 204_800, uploadedAt: '2026-12-01T10:00:00.000Z' },
      },
    });
    renderApp(server, '/profile');
    expect((await screen.findByText(/cv\.pdf/u)).textContent).toMatch(/200/u);
    expect(screen.getByRole('button', { name: 'Replace' })).toBeDefined();
  });
});
