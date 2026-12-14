import { queryOptions } from '@tanstack/react-query';

import type { Api } from '../../lib/api.ts';

const authKeys = {
  me: ['me'] as const,
  providers: ['auth-providers'] as const,
};

export const meQuery = (api: Api) =>
  queryOptions({
    queryKey: authKeys.me,
    queryFn: ({ signal }) => api.me(signal),
    staleTime: 5 * 60 * 1000,
    retry: false,
  });

export const providersQuery = (api: Api) =>
  queryOptions({
    queryKey: authKeys.providers,
    queryFn: () => api.providers(),
    staleTime: Infinity,
  });
