import type { CurrentUser } from '@trackfill/shared';
import { useEffect, useRef } from 'react';

import { useUpdateMe } from '../auth/queries.ts';
import { browserTimeZone } from './time-zones.ts';

/**
 * Saves the browser's time zone once, for a user who has never set one (ADR 0017). The server
 * ignores it if a zone was set meanwhile; failures are silent and retried on the next visit.
 */
export function useDetectTimeZone(user: CurrentUser | undefined): void {
  const update = useUpdateMe();
  const sent = useRef(false);
  useEffect(() => {
    if (user === undefined || user.timezoneSet || sent.current) return;
    const zone = browserTimeZone();
    if (zone === undefined) return;
    sent.current = true;
    update.mutate({ timezone: zone, timezoneSource: 'browser' });
  }, [user, update]);
}
