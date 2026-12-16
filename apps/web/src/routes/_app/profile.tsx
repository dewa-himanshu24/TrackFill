import { useQuery } from '@tanstack/react-query';
import { createFileRoute } from '@tanstack/react-router';
import type { Profile } from '@trackfill/shared';
import { type SyntheticEvent, useState } from 'react';

import { Button } from '../../components/Button.tsx';
import { ErrorState, LoadingState } from '../../components/states.tsx';
import { AccountCard } from '../../features/account/AccountCard.tsx';
import { meQuery } from '../../features/auth/queries.ts';
import { useToasts } from '../../components/toast-context.ts';
import type { FieldName } from '../../features/profile/fields.tsx';
import {
  ContactSection,
  CountryChoice,
  ExperienceSection,
  IndiaSection,
  UsSection,
} from '../../features/profile/ProfileForm.tsx';
import {
  type ProfileFormErrors,
  type ProfileFormValues,
  toFormValues,
  toProfileInput,
} from '../../features/profile/profile-form-model.ts';
import { profileQuery, useSaveProfile } from '../../features/profile/queries.ts';
import { ResumeCard } from '../../features/profile/ResumeCard.tsx';
import { messages } from '../../i18n/messages.ts';
import { useApi } from '../../lib/api-context.ts';

export const Route = createFileRoute('/_app/profile')({ component: ProfilePage });

function ProfilePage() {
  const api = useApi();
  const profile = useQuery(profileQuery(api));
  const me = useQuery(meQuery(api));
  return (
    <main className="mx-auto w-full max-w-3xl overflow-y-auto p-6">
      <h1 className="text-2xl font-bold tracking-tight text-ink">{messages.profile.title}</h1>
      <p className="mt-2 text-slate-600">{messages.profile.lead}</p>
      {profile.isPending ? (
        <LoadingState />
      ) : profile.isError ? (
        <ErrorState onRetry={() => void profile.refetch()} />
      ) : (
        <ProfileEditor key={profile.data.updatedAt ?? 'new'} profile={profile.data} />
      )}
      {me.data === undefined ? null : (
        <div className="mt-6">
          <AccountCard user={me.data} />
        </div>
      )}
    </main>
  );
}

function ProfileEditor({ profile }: { profile: Profile }) {
  const toasts = useToasts();
  const save = useSaveProfile();
  const [values, setValues] = useState<ProfileFormValues>(() => toFormValues(profile));
  const [errors, setErrors] = useState<ProfileFormErrors>({});

  function onChange(name: FieldName, value: string) {
    setValues((current) => ({ ...current, [name]: value }));
    setErrors((current) => ({ ...current, [name]: undefined }));
  }

  function submit(event: SyntheticEvent) {
    event.preventDefault();
    const result = toProfileInput(values);
    if (!result.ok) {
      setErrors(result.errors);
      toasts.show(messages.profile.fixErrors, 'error');
      return;
    }
    save.mutate(result.input, {
      onSuccess: () => {
        toasts.show(messages.profile.saved);
      },
      onError: () => {
        toasts.show(messages.profile.saveFailed, 'error');
      },
    });
  }

  const props = { values, errors, onChange };
  return (
    <div className="mt-6 flex flex-col gap-6">
      <ResumeCard resume={profile.resume} />
      <form
        noValidate
        onSubmit={submit}
        className="flex flex-col gap-6"
        aria-label={messages.profile.title}
      >
        <ContactSection {...props} />
        <ExperienceSection {...props} />
        <CountryChoice {...props} />
        {values.country === 'IN' ? <IndiaSection {...props} /> : <UsSection {...props} />}
        <div>
          <Button type="submit" variant="primary" disabled={save.isPending}>
            {save.isPending ? messages.profile.saving : messages.profile.save}
          </Button>
        </div>
      </form>
    </div>
  );
}
