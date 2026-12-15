import { describe, expect, it } from 'vitest';
import type { Browser } from 'wxt/browser';

import {
  FILL_BUTTON_SCRIPT_ID,
  fillButtonSites,
  forgetFillButtonSites,
  type ScriptingPort,
  setFillButtonSite,
} from './fill-sites.ts';

function fakeScripting() {
  let registered: Browser.scripting.RegisteredContentScript | undefined;
  const calls: string[] = [];
  const port: ScriptingPort = {
    getRegisteredContentScripts: () =>
      Promise.resolve(registered === undefined ? [] : [registered]),
    registerContentScripts: ([script]) => {
      calls.push('register');
      registered = script;
      return Promise.resolve();
    },
    updateContentScripts: ([script]) => {
      calls.push('update');
      registered = script;
      return Promise.resolve();
    },
    unregisterContentScripts: () => {
      calls.push('unregister');
      registered = undefined;
      return Promise.resolve();
    },
  };
  return { port, calls, script: () => registered };
}

describe('fill button sites', () => {
  it('registers one persistent script and keeps its match list', async () => {
    const fake = fakeScripting();
    await setFillButtonSite(fake.port, 'https://careers.acme.example', true);
    await setFillButtonSite(fake.port, 'https://jobs.lever.co', true);
    await setFillButtonSite(fake.port, 'https://jobs.lever.co', true);
    expect(fake.script()).toMatchObject({
      id: FILL_BUTTON_SCRIPT_ID,
      matches: ['https://careers.acme.example/*', 'https://jobs.lever.co/*'],
      js: ['content-scripts/fill-button.js'],
      persistAcrossSessions: true,
    });
    await setFillButtonSite(fake.port, 'https://careers.acme.example', false);
    expect(await fillButtonSites(fake.port)).toEqual(['https://jobs.lever.co']);
    await setFillButtonSite(fake.port, 'https://jobs.lever.co', false);
    expect(fake.script()).toBeUndefined();
    expect(fake.calls).toEqual(['register', 'update', 'update', 'update', 'unregister']);
  });

  it('never registers on LinkedIn or a non-web origin', async () => {
    const fake = fakeScripting();
    await expect(setFillButtonSite(fake.port, 'https://www.linkedin.com', true)).rejects.toThrow();
    await expect(setFillButtonSite(fake.port, 'chrome://extensions', true)).rejects.toThrow();
    expect(fake.calls).toEqual([]);
  });

  it('forgets sites whose permission was removed', async () => {
    const fake = fakeScripting();
    await setFillButtonSite(fake.port, 'https://a.example', true);
    await setFillButtonSite(fake.port, 'https://b.example', true);
    await forgetFillButtonSites(fake.port, ['https://c.example/*']);
    expect(fake.calls).toHaveLength(2);
    await forgetFillButtonSites(fake.port, ['https://a.example/*', 'https://b.example/*']);
    expect(fake.script()).toBeUndefined();
  });
});
