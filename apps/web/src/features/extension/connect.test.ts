import { describe, expect, it, vi } from 'vitest';

import { loadWebEnv } from '../../env.ts';
import { externalRuntime, sendConnectCode } from './connect.ts';

const CODE = 'c'.repeat(43);

describe('externalRuntime', () => {
  it('is present only when an extension exposes chrome.runtime.sendMessage', () => {
    expect(externalRuntime({})).toBeUndefined();
    expect(externalRuntime({ chrome: { runtime: {} } })).toBeUndefined();
    const runtime = { sendMessage: vi.fn() };
    expect(externalRuntime({ chrome: { runtime } })).toBe(runtime);
  });
});

describe('sendConnectCode', () => {
  it('reports not-installed when no extension answers', async () => {
    expect(await sendConnectCode(undefined, ['a'], CODE)).toEqual({
      ok: false,
      reason: 'not-installed',
    });
    const runtime = {
      sendMessage: vi.fn().mockRejectedValue(new Error('Receiving end does not exist')),
    };
    expect(await sendConnectCode(runtime, ['a', 'b'], CODE)).toEqual({
      ok: false,
      reason: 'not-installed',
    });
    expect(runtime.sendMessage).toHaveBeenCalledTimes(2);
  });

  it('uses the first installed extension and returns its reply', async () => {
    const runtime = {
      sendMessage: vi
        .fn()
        .mockRejectedValueOnce(new Error('not installed'))
        .mockResolvedValueOnce({ ok: true }),
    };
    expect(await sendConnectCode(runtime, ['store', 'dev'], CODE)).toEqual({ ok: true });
    expect(runtime.sendMessage).toHaveBeenLastCalledWith('dev', {
      type: 'trackfill/connect',
      code: CODE,
    });
  });

  it('treats an unexpected reply as invalid', async () => {
    const runtime = { sendMessage: vi.fn().mockResolvedValue('hello') };
    expect(await sendConnectCode(runtime, ['a'], CODE)).toEqual({ ok: false, reason: 'invalid' });
  });
});

describe('loadWebEnv', () => {
  it('defaults to the development extension id and validates the list', () => {
    expect(loadWebEnv({}).VITE_EXTENSION_IDS).toEqual(['cbcbhidkkgngehlbjinaicfpimefjjnj']);
    expect(
      loadWebEnv({ VITE_EXTENSION_IDS: ` ${'a'.repeat(32)}, ${'b'.repeat(32)} ` })
        .VITE_EXTENSION_IDS,
    ).toEqual(['a'.repeat(32), 'b'.repeat(32)]);
    expect(() => loadWebEnv({ VITE_EXTENSION_IDS: 'not-an-id' })).toThrow();
  });
});
