import type { SiteEntry } from '@trackfill/parsers';
import { describe, expect, it, vi } from 'vitest';

import { fakeJob } from '../testing/fakes.ts';
import { createBoardButton } from './board-button.ts';

const site: SiteEntry = {
  id: 'naukri',
  name: 'Naukri',
  domains: ['naukri.com'],
  inPageUi: true,
  isJobPage: () => true,
  parse: () => ({}),
  applyButtonSelector: '.apply',
  fixtures: [],
};

function setup(replies: unknown[]) {
  document.body.innerHTML =
    '<h1>Platform Engineer</h1><button class="apply"><span>Apply</span></button>';
  const send = vi.fn(() => Promise.resolve(replies.shift()));
  const ui = createBoardButton({
    site,
    document,
    send,
    location: () => 'https://www.naukri.com/job-listings-platform-engineer-1',
  });
  document.body.append(ui.root);
  return { ui, send };
}

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

describe('board button', () => {
  it('reads the page only when clicked, and saves it', async () => {
    const { ui, send } = setup([{ kind: 'saved', job: fakeJob() }]);
    expect(ui.button.textContent).toBe('Save to TrackFill');
    expect(send).not.toHaveBeenCalled();
    ui.button.click();
    expect(ui.button.textContent).toBe('Saving…');
    await settle();
    expect(send).toHaveBeenCalledWith({
      type: 'save-from-page',
      fields: {
        title: 'Platform Engineer',
        url: 'https://www.naukri.com/job-listings-platform-engineer-1',
      },
      source: 'naukri',
      force: false,
    });
    expect(ui.button.textContent).toBe('Saved to TrackFill');
    ui.button.click(); // already saved: nothing more
    expect(send).toHaveBeenCalledTimes(1);
  });

  it('shows an existing job, and asks before saving a similar one', async () => {
    const exact = setup([
      { kind: 'exact', job: fakeJob({ stage: 'applied', appliedAt: new Date().toISOString() }) },
    ]);
    exact.ui.button.click();
    await settle();
    expect(exact.ui.button.textContent).toBe('Already saved · Applied today');

    const similar = setup([
      { kind: 'similar', job: fakeJob() },
      { kind: 'saved', job: fakeJob() },
    ]);
    similar.ui.button.click();
    await settle();
    expect(similar.ui.button.textContent).toBe('Similar job saved · Save anyway?');
    similar.ui.button.click();
    await settle();
    expect(similar.send).toHaveBeenLastCalledWith(expect.objectContaining({ force: true }));
  });

  it('explains failures and lets the user try again', async () => {
    const cases = [
      [
        { kind: 'error', reason: 'not-connected' },
        'Connect TrackFill first (click the toolbar icon)',
      ],
      [{ kind: 'error', reason: 'invalid' }, 'Open the TrackFill popup to add the missing details'],
      [{ kind: 'error', reason: 'failed' }, 'Couldn’t save · Try again'],
      [
        { kind: 'error', reason: 'plan-limit' },
        'Free plan limit reached · Open TrackFill to upgrade',
      ],
      ['garbage', 'Couldn’t save · Try again'],
    ] as const;
    for (const [reply, message] of cases) {
      const { ui } = setup([reply]);
      ui.button.click();
      await settle();
      expect(ui.status.textContent).toBe(message);
      expect(ui.button.textContent).toBe('Save to TrackFill');
    }
    const queued = setup([{ kind: 'queued' }]);
    queued.ui.button.click();
    await settle();
    expect(queued.ui.button.textContent).toBe('Saved offline');
  });

  it("offers Mark as applied after the board's own apply button, and only then", async () => {
    const job = fakeJob();
    const { ui, send } = setup([
      { kind: 'saved', job },
      { kind: 'applied', job },
    ]);
    const stop = ui.watchApplyButton();
    ui.button.click();
    await settle();
    expect(ui.prompt.hidden).toBe(true);
    document.querySelector<HTMLElement>('.apply span')?.click();
    expect(ui.prompt.hidden).toBe(false);
    const [mark] = ui.prompt.querySelectorAll('button');
    mark?.click();
    await settle();
    expect(send).toHaveBeenLastCalledWith({ type: 'mark-applied', jobId: job.id });
    expect(ui.button.textContent).toBe('Marked as applied');

    stop();
    document.querySelector<HTMLElement>('.apply')?.click();
    expect(ui.prompt.hidden).toBe(true);
  });

  it('saves straight to Applied when the job was not saved yet, and can be dismissed', async () => {
    const { ui, send } = setup([{ kind: 'saved', job: fakeJob({ stage: 'applied' }) }]);
    ui.watchApplyButton();
    document.querySelector<HTMLElement>('.apply')?.click();
    const [mark, dismiss] = ui.prompt.querySelectorAll('button');
    dismiss?.click();
    expect(ui.prompt.hidden).toBe(true);
    document.querySelector<HTMLElement>('.apply')?.click();
    mark?.click();
    const [markAgain] = ui.prompt.querySelectorAll('button');
    markAgain?.click();
    await settle();
    expect(send).toHaveBeenLastCalledWith(
      expect.objectContaining({ type: 'save-from-page', stage: 'applied' }),
    );
  });

  it('watches nothing on sites without a known apply button', () => {
    document.body.innerHTML = '';
    const ui = createBoardButton({
      site: { ...site, applyButtonSelector: null },
      document,
      send: vi.fn(),
      location: () => 'https://www.naukri.com/x',
    });
    expect(ui.watchApplyButton()).toBeTypeOf('function');
  });
});
