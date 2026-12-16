import { useQuery } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';

import { messages } from '../../i18n/messages.ts';
import { useApi } from '../../lib/api-context.ts';
import { billingQuery } from './queries.ts';

/** On the board and list: the free limit is reached, or jobs went read-only after a downgrade. */
export function PlanBanner() {
  const api = useApi();
  const summary = useQuery(billingQuery(api));
  const usage = summary.data?.activeJobs ?? null;
  if (usage === null || usage.count < usage.limit) return null;
  const text =
    usage.count > usage.limit
      ? messages.billing.readOnlyBanner(usage.count - usage.limit)
      : messages.billing.limitBanner(usage.limit);
  return (
    <div
      role="status"
      className="mx-6 mt-4 flex flex-wrap items-center gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-2.5 text-sm text-amber-900"
    >
      <p>{text}</p>
      <Link to="/billing" className="font-medium underline">
        {messages.billing.upgrade}
      </Link>
    </div>
  );
}
