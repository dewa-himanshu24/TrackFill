import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createMemoryHistory, RouterProvider } from '@tanstack/react-router';
import { render } from '@testing-library/react';

import { createApi } from '../lib/api.ts';
import { createApiClient } from '../lib/api-client.ts';
import { ApiProvider } from '../lib/ApiProvider.tsx';
import { createAppRouter } from '../router.ts';
import type { FakeServer } from './fake-server.ts';

/** Renders the whole app at `path`, talking to the fake server. */
export function renderApp(server: FakeServer, path: string) {
  const api = createApi(createApiClient(server.fetch, 0));
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  const router = createAppRouter(queryClient, createMemoryHistory({ initialEntries: [path] }), api);
  const view = render(
    <ApiProvider api={api}>
      <QueryClientProvider client={queryClient}>
        <RouterProvider router={router} />
      </QueryClientProvider>
    </ApiProvider>,
  );
  return { ...view, router, queryClient };
}
