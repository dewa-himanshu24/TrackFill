/**
 * Sites where the user turned on the floating Fill button (ADR 0016). The registered content script
 * is the only record: Chrome keeps it across restarts, so nothing else can drift out of step.
 * Each site needs its host permission, asked for on the user's click; LinkedIn is never allowed.
 */
import type { Browser } from 'wxt/browser';

import { fillableUrl } from './fill-tab.ts';

export const FILL_BUTTON_SCRIPT_ID = 'trackfill-fill-button';
const SCRIPT_FILE = 'content-scripts/fill-button.js';

type RegisteredScript = Browser.scripting.RegisteredContentScript;

export interface ScriptingPort {
  getRegisteredContentScripts(filter: { ids: string[] }): Promise<RegisteredScript[]>;
  registerContentScripts(scripts: RegisteredScript[]): Promise<void>;
  updateContentScripts(scripts: RegisteredScript[]): Promise<void>;
  unregisterContentScripts(filter: { ids: string[] }): Promise<void>;
}

const patternOf = (origin: string) => `${origin}/*`;
const originOf = (pattern: string) => pattern.slice(0, -2);

export async function fillButtonSites(scripting: ScriptingPort): Promise<string[]> {
  const [script] = await scripting.getRegisteredContentScripts({ ids: [FILL_BUTTON_SCRIPT_ID] });
  return (script?.matches ?? []).map(originOf);
}

/** Writes the site list: registers, updates or removes the one content script. */
async function writeSites(scripting: ScriptingPort, before: string[], after: string[]) {
  if (after.length === 0) {
    if (before.length > 0)
      await scripting.unregisterContentScripts({ ids: [FILL_BUTTON_SCRIPT_ID] });
    return;
  }
  const script: RegisteredScript = {
    id: FILL_BUTTON_SCRIPT_ID,
    matches: after.map(patternOf),
    js: [SCRIPT_FILE],
    runAt: 'document_idle',
    persistAcrossSessions: true,
  };
  if (before.length === 0) await scripting.registerContentScripts([script]);
  else await scripting.updateContentScripts([script]);
}

/** Turns the button on or off for one origin; on needs the site's permission already granted. */
export async function setFillButtonSite(
  scripting: ScriptingPort,
  origin: string,
  enabled: boolean,
): Promise<string[]> {
  if (enabled && !fillableUrl(origin)) throw new Error('Autofill is not offered on this site');
  const before = await fillButtonSites(scripting);
  const others = before.filter((site) => site !== origin);
  const after = enabled ? [...others, origin] : others;
  await writeSites(scripting, before, after);
  return after;
}

/** Drops sites whose permission the user took away in Chrome's settings. */
export async function forgetFillButtonSites(
  scripting: ScriptingPort,
  removedOrigins: readonly string[],
): Promise<void> {
  const removed = new Set(removedOrigins.map((pattern) => pattern.replace(/\/\*$/u, '')));
  const before = await fillButtonSites(scripting);
  const after = before.filter((site) => !removed.has(site));
  if (after.length !== before.length) await writeSites(scripting, before, after);
}
