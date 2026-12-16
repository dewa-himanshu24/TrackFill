import { useQuery, useQueryClient } from '@tanstack/react-query';
import { createFileRoute, Link, Outlet, redirect, useNavigate } from '@tanstack/react-router';

import { useDetectTimeZone } from '../features/account/useDetectTimeZone.ts';
import { meQuery } from '../features/auth/queries.ts';
import { messages } from '../i18n/messages.ts';
import { useApi } from '../lib/api-context.ts';
import { ApiError } from '../lib/api-client.ts';

/** Every route under here needs a signed-in user; anyone else goes to /sign-in. */
export const Route = createFileRoute('/_app')({
  beforeLoad: async ({ context, location }) => {
    try {
      await context.queryClient.query(meQuery(context.api));
    } catch (error) {
      if (error instanceof ApiError && error.isUnauthenticated) {
        throw redirect({ to: '/sign-in', search: { redirect: location.href } });
      }
      throw error;
    }
  },
  component: AppLayout,
});

const navLink =
  'rounded-md px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-teal-700';

const NAV = [
  { to: '/board', label: messages.nav.board },
  { to: '/jobs', label: messages.nav.list },
  { to: '/profile', label: messages.nav.profile },
  { to: '/connect-extension', label: messages.nav.extension },
  { to: '/billing', label: messages.nav.billing },
] as const;

function AppLayout() {
  const api = useApi();
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const me = useQuery(meQuery(api));
  useDetectTimeZone(me.data);

  async function signOut() {
    await api.signOut();
    queryClient.clear();
    await navigate({ to: '/sign-in' });
  }

  return (
    <div className="flex h-screen flex-col">
      <header className="flex items-center gap-4 border-b border-slate-200 px-4 py-2">
        <span className="font-semibold text-teal-800">{messages.appName}</span>
        <nav aria-label={messages.nav.main} className="flex gap-1">
          {NAV.map(({ to, label }) => (
            <Link
              key={to}
              to={to}
              className={navLink}
              activeProps={{ 'aria-current': 'page', className: 'bg-slate-100' }}
            >
              {label}
            </Link>
          ))}
        </nav>
        <div className="ml-auto flex items-center gap-3 text-sm text-slate-600">
          <span>{me.data?.name}</span>
          <button type="button" onClick={() => void signOut()} className={navLink}>
            {messages.nav.signOut}
          </button>
        </div>
      </header>
      <Outlet />
    </div>
  );
}
