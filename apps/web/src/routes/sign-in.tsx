import { useQuery } from '@tanstack/react-query';
import { createFileRoute, useNavigate } from '@tanstack/react-router';
import { useState } from 'react';
import { z } from 'zod';

import { Button } from '../components/Button.tsx';
import { ErrorState, LoadingState } from '../components/states.tsx';
import { providersQuery } from '../features/auth/queries.ts';
import { messages } from '../i18n/messages.ts';
import { useApi } from '../lib/api-context.ts';

const DEMO_USER = { email: 'demo@example.com', name: 'Demo User' };

/** Only same-app paths are allowed as the post-sign-in destination (no open redirects). */
const searchSchema = z.object({
  redirect: z
    .string()
    .regex(/^\/(?!\/)/u)
    .optional()
    .catch(undefined),
  error: z.string().optional().catch(undefined),
});

export const Route = createFileRoute('/sign-in')({
  validateSearch: (search) => searchSchema.parse(search),
  component: SignInPage,
});

function useSignInAction() {
  const [working, setWorking] = useState(false);
  const [failed, setFailed] = useState(false);
  async function run(action: () => Promise<void>) {
    setWorking(true);
    setFailed(false);
    try {
      await action();
    } catch {
      setFailed(true);
      setWorking(false);
    }
  }
  return { working, failed, run };
}

function Providers({ next, signIn }: { next: string; signIn: ReturnType<typeof useSignInAction> }) {
  const api = useApi();
  const navigate = useNavigate();
  const providers = useQuery(providersQuery(api));
  if (providers.isPending) return <LoadingState />;
  if (providers.isError) return <ErrorState onRetry={() => void providers.refetch()} />;
  const { google, testSignIn } = providers.data;
  return (
    <>
      <Button
        variant="primary"
        className="w-full"
        disabled={!google || signIn.working}
        onClick={() =>
          void signIn.run(async () => {
            window.location.assign(await api.startGoogleSignIn(next));
          })
        }
      >
        {signIn.working ? messages.signIn.working : messages.signIn.google}
      </Button>
      {google ? null : <p className="text-sm text-slate-600">{messages.signIn.googleMissing}</p>}
      {testSignIn ? (
        <div className="rounded-md border border-amber-300 bg-amber-50 p-3">
          <Button
            className="w-full"
            disabled={signIn.working}
            onClick={() =>
              void signIn.run(async () => {
                await api.testSignIn(DEMO_USER.email, DEMO_USER.name);
                await navigate({ to: next });
              })
            }
          >
            {messages.signIn.testSignIn}
          </Button>
          <p className="mt-2 text-xs text-amber-900">{messages.signIn.testNote}</p>
        </div>
      ) : null}
    </>
  );
}

function SignInPage() {
  const { redirect: next = '/board', error } = Route.useSearch();
  const signIn = useSignInAction();
  return (
    <main className="mx-auto flex min-h-screen max-w-sm flex-col justify-center p-6">
      <h1 className="text-2xl font-bold tracking-tight text-ink">{messages.signIn.title}</h1>
      <p className="mt-2 text-slate-600">{messages.signIn.lead}</p>
      {error === undefined && !signIn.failed ? null : (
        <p role="alert" className="mt-4 rounded-md bg-red-50 p-3 text-sm text-red-900">
          {messages.signIn.googleFailed}
        </p>
      )}
      <div className="mt-6 space-y-3">
        <Providers next={next} signIn={signIn} />
      </div>
    </main>
  );
}
