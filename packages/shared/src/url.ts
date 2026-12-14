/**
 * Normalizes a job posting URL so the same posting saved twice gets the same `url_hash`
 * (PROMPT.md §3.3, duplicate check by `(user_id, url_hash)`).
 *
 * Lower-cases the host, drops the fragment, default ports, trailing slashes and tracking
 * parameters, and sorts the remaining query parameters. Other parameters are kept, because many
 * boards put the job id in the query string.
 */
const TRACKING_PARAMS = new Set([
  'fbclid',
  'gclid',
  'mc_cid',
  'mc_eid',
  'ref',
  'refid',
  'referrer',
  'source',
  'src',
  'trk',
  'trackingid',
]);

function isTrackingParam(name: string): boolean {
  const lower = name.toLowerCase();
  return lower.startsWith('utm_') || TRACKING_PARAMS.has(lower);
}

export function normalizeJobUrl(input: string): string {
  const url = new URL(input);
  url.hash = '';
  url.hostname = url.hostname.toLowerCase().replace(/^www\./u, '');
  const kept = [...url.searchParams.entries()]
    .filter(([name]) => !isTrackingParam(name))
    .sort(([a, aValue], [b, bValue]) => a.localeCompare(b) || aValue.localeCompare(bValue));
  url.search = new URLSearchParams(kept).toString();
  if (url.pathname.length > 1) url.pathname = url.pathname.replace(/\/+$/u, '');
  return url.toString();
}
