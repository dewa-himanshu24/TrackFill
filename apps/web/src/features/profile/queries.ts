import { queryOptions, useMutation, useQueryClient } from '@tanstack/react-query';
import type { Profile, ProfileInput } from '@trackfill/shared';

import { useApi } from '../../lib/api-context.ts';
import type { Api } from '../../lib/api.ts';

const profileKey = ['profile'] as const;
const meKey = ['me'] as const;

export const profileQuery = (api: Api) =>
  queryOptions({ queryKey: profileKey, queryFn: ({ signal }) => api.profile(signal) });

/**
 * Saves the whole profile optimistically; on failure the cached profile is put back. The account
 * country is part of the profile, so the signed-in user is refetched afterwards.
 */
export function useSaveProfile() {
  const api = useApi();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: ProfileInput) => api.saveProfile(input),
    onMutate: async (input) => {
      await queryClient.cancelQueries({ queryKey: profileKey });
      const previous = queryClient.getQueryData<Profile>(profileKey);
      if (previous !== undefined)
        queryClient.setQueryData<Profile>(profileKey, { ...previous, ...input });
      return { previous };
    },
    onError: (_error, _input, context) => {
      if (context?.previous !== undefined) queryClient.setQueryData(profileKey, context.previous);
    },
    onSuccess: (profile) => {
      queryClient.setQueryData(profileKey, profile);
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: meKey }),
  });
}

/** Uploads or replaces the résumé; the server checks it is a PDF, so nothing is guessed first. */
export function useUploadResume() {
  const api = useApi();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (file: File) => api.uploadResume(file),
    onSuccess: (profile) => {
      queryClient.setQueryData(profileKey, profile);
    },
  });
}

/** Removes the résumé optimistically and puts it back if the request fails. */
export function useDeleteResume() {
  const api = useApi();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => api.deleteResume(),
    onMutate: async () => {
      await queryClient.cancelQueries({ queryKey: profileKey });
      const previous = queryClient.getQueryData<Profile>(profileKey);
      if (previous !== undefined)
        queryClient.setQueryData<Profile>(profileKey, { ...previous, resume: null });
      return { previous };
    },
    onError: (_error, _input, context) => {
      if (context?.previous !== undefined) queryClient.setQueryData(profileKey, context.previous);
    },
  });
}
