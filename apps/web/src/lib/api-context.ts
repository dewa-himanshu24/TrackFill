import { createContext, use } from 'react';

import { type Api, api as defaultApi } from './api.ts';

export const ApiContext = createContext<Api>(defaultApi);

export function useApi(): Api {
  return use(ApiContext);
}
