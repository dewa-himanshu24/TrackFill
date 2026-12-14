import type { QueryClient } from '@tanstack/react-query';
import { createBrowserHistory, createRouter, type RouterHistory } from '@tanstack/react-router';
import { type Api, api as defaultApi } from './lib/api.ts';
import { routeTree } from './routeTree.gen.ts';

export function createAppRouter(
  queryClient: QueryClient,
  history: RouterHistory = createBrowserHistory(),
  api: Api = defaultApi,
) {
  return createRouter({
    routeTree,
    history,
    context: { queryClient, api },
    defaultPreload: 'intent',
  });
}

declare module '@tanstack/react-router' {
  interface Register {
    router: ReturnType<typeof createAppRouter>;
  }
}
