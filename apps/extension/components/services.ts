import { createContext, useContext } from 'react';

import type { ExtensionApi } from '../lib/api.ts';
import type { PageRead } from '../lib/page-reader.ts';
import type { ExtensionRequest } from '../lib/protocol.ts';

/** What the popup and side panel need from the browser; tests pass fakes. */
export interface Services {
  readonly api: Pick<ExtensionApi, 'lookup' | 'createJob' | 'markApplied'>;
  readPage(): Promise<PageRead>;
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
