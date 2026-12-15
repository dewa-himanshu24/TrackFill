import { createContext, useContext } from 'react';

import type { ExtensionApi } from '../lib/api.ts';
import type { PageRead } from '../lib/page-reader.ts';
import type { ExtensionRequest, FillReply } from '../lib/protocol.ts';

/** What the popup and side panel need from the browser; tests pass fakes. */
export interface Services {
  readonly api: Pick<ExtensionApi, 'lookup' | 'createJob' | 'markApplied'>;
  readPage(): Promise<PageRead>;
  /** "Fill this form" on the tab the user is looking at (ADR 0016). */
  fillForm(): Promise<FillReply>;
  /** The floating Fill button for the site in front: null where it can't be offered. */
  readonly fillButton: {
    site(): Promise<{ readonly origin: string; readonly enabled: boolean } | null>;
    /** Turning it on asks for the site's permission; call from a click. False if refused. */
    set(origin: string, enabled: boolean): Promise<boolean>;
  };
  allowSite(origin: string): Promise<boolean>;
  background(request: ExtensionRequest): Promise<unknown>;
  openTab(url: string): Promise<void>;
  /** Present in the popup only. */
  openSidePanel?: (() => Promise<void>) | undefined;
  readonly webOrigin: string;
}

export const ServicesContext = createContext<Services | null>(null);

export function useServices(): Services {
  const services = useContext(ServicesContext);
  if (services === null) throw new Error('ServicesContext is missing');
  return services;
}
