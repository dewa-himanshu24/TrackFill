import type { SiteEntry } from '../types.ts';
import { cutshort } from './cutshort.ts';
import { matchesDomain } from './domains.ts';
import { instahyre } from './instahyre.ts';
import { linkedin } from './linkedin.ts';
import { naukri } from './naukri.ts';
import { wellfound } from './wellfound.ts';

/** The site registry (PROMPT.md §3.3, ADR 0013). Adding a site: a file here and its fixtures. */
export const SITES: readonly SiteEntry[] = [linkedin, naukri, instahyre, wellfound, cutshort];

export function findSite(url: URL): SiteEntry | undefined {
  return SITES.find((site) => matchesDomain(url.hostname, site.domains));
}

/** Host match patterns for the manifest, e.g. `https://*.naukri.com/*`. */
export function hostPatterns(sites: readonly SiteEntry[]): string[] {
  return sites.flatMap((site) =>
    site.domains.flatMap((domain) => [`https://${domain}/*`, `https://*.${domain}/*`]),
  );
}
