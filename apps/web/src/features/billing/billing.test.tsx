import { cleanup, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { createFakeServer, FAKE_CHECKOUT_URL, fakeJob } from '../../testing/fake-server.ts';
import { renderApp } from '../../testing/render-app.tsx';
import { checkoutNavigation } from './queries.ts';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const proSubscription = {
  kind: 'subscription',
  interval: 'month',
  status: 'active',
  currentPeriodEnd: '2027-01-15T10:00:00.000Z',
  cancelAtPeriodEnd: false,
} as const;

describe('billing page', () => {
  it('shows a free user their usage and the Indian prices', async () => {
    const server = createFakeServer({ jobs: [fakeJob(), fakeJob({ stage: 'archived' })] });
    renderApp(server, '/billing');
    expect(await screen.findByRole('heading', { name: 'Current plan: Free' })).toBeTruthy();
    expect(screen.getByText('1 of 30 active jobs')).toBeTruthy();
    const plans = screen.getByRole('region', { name: 'Upgrade to Pro' });
    expect(within(plans).getByText(/₹249/u)).toBeTruthy();
    expect(within(plans).getByText(/₹599/u)).toBeTruthy();
    expect(within(plans).getByText(/₹1,499/u)).toBeTruthy();
  });

  it("sends the user to the provider's checkout", async () => {
    const leave = vi.spyOn(checkoutNavigation, 'leave').mockImplementation(() => undefined);
    const server = createFakeServer();
    renderApp(server, '/billing');
    await userEvent.click(await screen.findByRole('button', { name: 'Choose Yearly' }));
    await waitFor(() => {
      expect(leave).toHaveBeenCalledWith(FAKE_CHECKOUT_URL);
    });
    expect(server.requests).toContain('POST /api/v1/billing/checkout');
  });

  it('shows US users the price as coming soon, without checkout', async () => {
    const server = createFakeServer({ billing: { country: 'US' } });
    renderApp(server, '/billing');
    expect(await screen.findByText('Coming soon in your country.')).toBeTruthy();
    expect(screen.getByText(/\$9/u)).toBeTruthy();
    expect(screen.queryByRole('button', { name: /^Choose/u })).toBeNull();
  });

  it('waits for the payment to be confirmed after checkout', async () => {
    const server = createFakeServer();
    renderApp(server, '/billing?checkout=done');
    expect(await screen.findByText('Payment received. Activating Pro…')).toBeTruthy();
    server.billing = { ...server.billing, plan: 'pro', subscription: proSubscription };
    expect(
      await screen.findByText('Pro is active. Thank you!', {}, { timeout: 5000 }),
    ).toBeTruthy();
  });

  it('says when a payment failed', async () => {
    const server = createFakeServer();
    renderApp(server, '/billing?checkout=failed');
    expect(await screen.findByText(/The payment didn't go through/u)).toBeTruthy();
  });

  it('cancels renewal and keeps Pro until the period ends', async () => {
    const server = createFakeServer({ billing: { plan: 'pro', subscription: proSubscription } });
    server.invoices = [
      {
        id: 'inv_1',
        amount: { amountMinor: '24900', currency: 'INR' },
        issuedAt: '2026-12-15T10:00:00.000Z',
        url: null,
      },
    ];
    renderApp(server, '/billing');
    expect(await screen.findByText(/^Renews on/u)).toBeTruthy();
    expect(await screen.findByText(/₹249/u)).toBeTruthy();
    await userEvent.click(screen.getByRole('button', { name: 'Cancel renewal' }));
    const confirm = screen.getByRole('alertdialog', { name: 'Cancel renewal' });
    await userEvent.click(within(confirm).getByRole('button', { name: 'Cancel renewal' }));
    expect(await screen.findByText(/^Renewal cancelled\. Pro until/u)).toBeTruthy();
    expect(server.billing.subscription?.cancelAtPeriodEnd).toBe(true);
  });
});

describe('free-plan limits on the board', () => {
  it('locks read-only jobs and explains why', async () => {
    const jobs = [
      fakeJob({ title: 'Locked Role', readOnly: true }),
      fakeJob({ title: 'Open Role' }),
    ];
    const server = createFakeServer({ jobs });
    renderApp(server, '/board');
    const locked = (await screen.findByText('Locked Role')).closest('li');
    if (locked === null) throw new Error('no card');
    expect(within(locked).getByText('Read-only')).toBeTruthy();
    expect(within(locked).queryByRole('button', { name: /Move/u })).toBeNull();
    expect(screen.getByRole('button', { name: 'Move Open Role' })).toBeTruthy();
  });

  it('shows the limit banner and refuses a 31st job in the dialog', async () => {
    const jobs = Array.from({ length: 30 }, (_, index) =>
      fakeJob({ title: `Role ${String(index)}` }),
    );
    const server = createFakeServer({ jobs });
    renderApp(server, '/board');
    expect(await screen.findByText(/the free plan's limit/u)).toBeTruthy();
    await userEvent.click(screen.getByRole('button', { name: 'Add job' }));
    const dialog = await screen.findByRole('dialog', { name: 'Add a job' });
    await userEvent.type(within(dialog).getByLabelText(/Job title/u), 'One more');
    await userEvent.type(within(dialog).getByLabelText(/Company/u), 'Acme');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Add job' }));
    expect(await within(dialog).findByText(/keeps up to 30 active jobs/u)).toBeTruthy();
  });
});
