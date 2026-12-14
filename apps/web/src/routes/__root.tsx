import type { QueryClient } from '@tanstack/react-query';
import { createRootRouteWithContext, Outlet } from '@tanstack/react-router';

import { ToastProvider } from '../components/toasts.tsx';
import type { Api } from '../lib/api.ts';

export interface RouterContext {
  readonly queryClient: QueryClient;
  readonly api: Api;
}

export const Route = createRootRouteWithContext<RouterContext>()({
  component: RootLayout,
});

function RootLayout() {
  return (
    <ToastProvider>
      <div className="min-h-screen bg-white text-slate-900">
        <Outlet />
      </div>
    </ToastProvider>
  );
}
