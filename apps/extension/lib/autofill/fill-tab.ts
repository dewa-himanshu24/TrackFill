/**
 * "Fill this form" for one tab (ADR 0016): fetches the profile (and résumé, if there is one), runs
 * the filler in every frame the extension may reach, and adds up what each frame reports. The
 * browser calls are behind `FillPorts` so this runs in tests without Chrome.
 */
import type { ExtensionApi } from '../api.ts';
import { failureReason } from '../failure.ts';
import type { FillReply } from '../protocol.ts';
import type { FillPayload, FrameReport } from './filler.ts';

export interface FillPorts {
  /** Runs the filler in every reachable frame of the tab; one report per frame that answered. */
  run(tabId: number, payload: FillPayload): Promise<readonly (FrameReport | null)[]>;
  /** Whether the extension may already reach this origin. */
  canReach(origin: string): Promise<boolean>;
}

const LINKEDIN = /(?:^|\.)linkedin\.com$/u;

/** Only ordinary web pages, and never LinkedIn (PROMPT.md §1: nothing is injected there). */
export function fillableUrl(url: string | undefined): boolean {
  if (url === undefined) return false;
  try {
    const parsed = new URL(url);
    return (
      (parsed.protocol === 'https:' || parsed.protocol === 'http:') &&
      !LINKEDIN.test(parsed.hostname)
    );
  } catch {
    return false;
  }
}

async function payloadFor(
  api: Pick<ExtensionApi, 'profile' | 'resumeBase64'>,
): Promise<FillPayload> {
  const profile = await api.profile();
  const resume =
    profile.resume === null
      ? null
      : { fileName: profile.resume.fileName, base64: await api.resumeBase64() };
  return { profile, resume };
}

async function blockedOrigins(
  ports: FillPorts,
  reports: readonly FrameReport[],
): Promise<string[]> {
  const origins = new Set(reports.flatMap((report) => report.frameOrigins));
  const blocked: string[] = [];
  for (const origin of origins) {
    if (!LINKEDIN.test(new URL(origin).hostname) && !(await ports.canReach(origin)))
      blocked.push(origin);
  }
  return blocked;
}

export async function fillTab(
  deps: { readonly api: Pick<ExtensionApi, 'profile' | 'resumeBase64'>; readonly ports: FillPorts },
  tab: { readonly id: number; readonly url: string | undefined },
): Promise<FillReply> {
  if (!fillableUrl(tab.url)) return { kind: 'unsupported' };
  let payload: FillPayload;
  try {
    payload = await payloadFor(deps.api);
  } catch (error) {
    return { kind: 'error', reason: failureReason(error) };
  }
  const reports = (await deps.ports.run(tab.id, payload)).filter((report) => report !== null);
  return {
    kind: 'filled',
    filled: reports.reduce((sum, report) => sum + report.filled, 0),
    fillable: reports.reduce((sum, report) => sum + report.fillable, 0),
    blocked: await blockedOrigins(deps.ports, reports),
  };
}
