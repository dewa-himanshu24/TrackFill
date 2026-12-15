import { describe, expect, it, vi } from 'vitest';

import { createFillButton } from './fill-button.ts';

describe('in-page Fill button', () => {
  it('asks the background to fill this tab and shows the count', async () => {
    const send = vi.fn().mockResolvedValue({ kind: 'filled', filled: 4, fillable: 6, blocked: [] });
    const { button, status } = createFillButton({ document, send });
    button.click();
    await vi.waitFor(() => {
      expect(status.textContent).toBe('Filled 4 of 6');
    });
    expect(send).toHaveBeenCalledWith({ type: 'fill-form' });
    expect(button.disabled).toBe(false);
  });

  it('says so when filling fails or the reply is unexpected', async () => {
    for (const send of [
      vi.fn().mockResolvedValue({ kind: 'error', reason: 'not-connected' }),
      vi.fn().mockRejectedValue(new Error('Extension context invalidated')),
    ]) {
      const { button, status } = createFillButton({ document, send });
      button.click();
      await vi.waitFor(() => {
        expect(status.textContent).toMatch(/Couldn’t fill/u);
      });
    }
  });
});
