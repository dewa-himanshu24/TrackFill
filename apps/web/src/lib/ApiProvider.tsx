import type { ReactNode } from 'react';

import type { Api } from './api.ts';
import { ApiContext } from './api-context.ts';

/** Tests wrap the app in a provider with an Api built on a fake fetch. */
export function ApiProvider({ api, children }: { api: Api; children: ReactNode }) {
  return <ApiContext value={api}>{children}</ApiContext>;
}
