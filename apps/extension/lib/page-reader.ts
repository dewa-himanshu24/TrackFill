import { JOB_SOURCES } from '@trackfill/shared';
import { browser } from 'wxt/browser';
import { z } from 'zod';

/** The shape `entrypoints/extract.ts` returns (`ParseResult` from packages/parsers). */
const parseResultSchema = z.object({
  ok: z.boolean(),
  source: z.enum(JOB_SOURCES),
  fields: z.object({
    title: z.string().optional(),
    company: z.string().optional(),
    location: z.string().optional(),
    salaryText: z.string().optional(),
    expText: z.string().optional(),
    description: z.string().optional(),
    url: z.string(),
  }),
  missing: z.array(z.string()),
});
type PageParse = z.infer<typeof parseResultSchema>;

export type PageRead =
  | { readonly kind: 'parsed'; readonly parse: PageParse }
  /** No permission for this site yet (side panel on another tab): ask on a click. */
  | {
      readonly kind: 'no-access';
      readonly origin: string;
      readonly title: string;
      readonly url: string;
    }
  /** Browser pages, the Web Store, files: never readable. */
  | { readonly kind: 'unreadable'; readonly title: string; readonly url: string };

export interface TabInfo {
  readonly id?: number | undefined;
  readonly url?: string | undefined;
  readonly title?: string | undefined;
}

function webUrl(url: string | undefined): URL | undefined {
  if (url === undefined) return undefined;
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:' ? parsed : undefined;
  } catch {
    return undefined;
  }
}

/**
 * Reads the job on a tab once, after the user's click (PROMPT.md §1): runs the bundled parser in
 * the page's isolated world. It adds nothing to the page and leaves no listeners behind.
 */
export async function readTab(tab: TabInfo): Promise<PageRead> {
  const url = webUrl(tab.url);
  const title = tab.title ?? '';
  if (tab.id === undefined || url === undefined) {
    return { kind: 'unreadable', title, url: tab.url ?? '' };
  }
  try {
    const [injection] = await browser.scripting.executeScript({
      target: { tabId: tab.id },
      files: ['/extract.js'],
    });
    const parsed = parseResultSchema.safeParse(injection?.result);
    if (parsed.success) return { kind: 'parsed', parse: parsed.data };
  } catch {
    const granted = await browser.permissions.contains({ origins: [`${url.origin}/*`] });
    if (!granted) return { kind: 'no-access', origin: url.origin, title, url: url.href };
  }
  return { kind: 'unreadable', title, url: url.href };
}

/** The tab the user is looking at in this window. */
export async function activeTab(): Promise<TabInfo> {
  const [tab] = await browser.tabs.query({ active: true, currentWindow: true });
  return tab ?? {};
}

/** Asks Chrome for access to one site; must be called from a click. */
export function allowSite(origin: string): Promise<boolean> {
  return browser.permissions.request({ origins: [`${origin}/*`] });
}
