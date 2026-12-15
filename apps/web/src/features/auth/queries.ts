import { queryOptions, useMutation, useQueryClient } from '@tanstack/react-query';
import type { CurrentUser, UpdateMeInput } from '@trackfill/shared';

import { useApi } from '../../lib/api-context.ts';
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

/** Saves the time zone or the reminder email setting (ADRs 0017, 0018). */
export function useUpdateMe() {
  const api = useApi();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: UpdateMeInput) => api.updateMe(input),
    onSuccess: async (user) => {
      const before = queryClient.getQueryData<CurrentUser>(authKeys.me);
      queryClient.setQueryData(authKeys.me, user);
      // Pending reminders moved to the new zone. Refetch only then: a refetch re-renders the
      // board, which would interrupt a drag in progress.
      if (before !== undefined && before.timezone !== user.timezone) {
        await queryClient.invalidateQueries({ queryKey: ['jobs'] });
      }
    },
  });
}
