import { QueryClient } from '@tanstack/react-query';

import { ApiError } from './api-client.ts';

/**
 * The app's query defaults. The api client already retries transient read failures, so a query
 * is retried once more at most, and never for a 4xx answer.
 */
export function createQueryClient(): QueryClient {
  return new QueryClient({
    defaultOptions: {
      queries: {
        staleTime: 30_000,
        retry: (failureCount, error) =>
          !(error instanceof ApiError && error.status < 500) && failureCount < 1,
      },
    },
  });
}
