import { useQuery, useQueryClient } from '@tanstack/react-query';
import { createFileRoute, Link, Outlet, redirect, useNavigate } from '@tanstack/react-router';

import { BrandMark } from '../components/BrandMark.tsx';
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
  'rounded-lg px-3 py-1.5 text-sm font-medium text-ink-muted transition-colors hover:bg-ink-raised hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-300';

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
      <AppHeader name={me.data?.name} onSignOut={() => void signOut()} />
      <Outlet />
    </div>
  );
}

function initials(name: string | undefined): string {
  if (name === undefined) return '';
  const parts = name.trim().split(/\s+/u);
  return parts
    .slice(0, 2)
    .map((part) => part.charAt(0).toUpperCase())
    .join('');
}

function AppHeader({ name, onSignOut }: { name: string | undefined; onSignOut: () => void }) {
  return (
    <header className="flex items-center gap-6 bg-ink px-6 py-2.5 text-white">
      <span className="flex items-center gap-2.5 text-[17px] font-bold tracking-tight">
        <BrandMark />
        {messages.appName}
      </span>
      <nav aria-label={messages.nav.main} className="flex gap-1">
        {NAV.map(({ to, label }) => (
          <Link
            key={to}
            to={to}
            className={navLink}
            activeProps={{ 'aria-current': 'page', className: 'bg-ink-raised text-white' }}
          >
            {label}
          </Link>
        ))}
      </nav>
      <div className="ml-auto flex items-center gap-3 text-sm">
        <span className="flex items-center gap-2 text-ink-muted">
          <span
            aria-hidden="true"
            className="grid size-8 place-items-center rounded-full bg-brand-600 text-xs font-semibold text-white"
          >
            {initials(name)}
          </span>
          {name}
        </span>
        <button type="button" onClick={onSignOut} className={navLink}>
          {messages.nav.signOut}
        </button>
      </div>
    </header>
  );
}
