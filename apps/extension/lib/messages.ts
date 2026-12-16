/** Every user-facing string in the extension (i18n-ready, like the web app). */
import type { Job, JobStage } from '@trackfill/shared';

import { formatRelativeDay } from './format.ts';

const STAGES: Record<JobStage, string> = {
  saved: 'Saved',
  applied: 'Applied',
  assessment: 'Assessment',
  interview: 'Interview',
  offer: 'Offer',
  rejected: 'Rejected',
  archived: 'Archived',
};

/** "Applied 3 days ago": the stage and when the job got there (or was last touched). */
export function jobStatus(job: Job, now = new Date()): string {
  const at = job.stage === 'applied' && job.appliedAt !== null ? job.appliedAt : job.updatedAt;
  return `${STAGES[job.stage]} ${formatRelativeDay(at, now)}`;
}

export const messages = {
  appName: 'TrackFill',
  consent: {
    title: 'Before you start',
    body: 'TrackFill saves the job you are looking at to your private tracker. When you click Save, it sends that job’s title, company, location, salary and experience text, description and link to your TrackFill account.',
    never:
      'It reads a page only when you click, never browses on its own, never applies or submits for you, and never shares your jobs.',
    accept: 'I agree',
    decline: 'Not now',
    declined: 'Nothing is sent until you agree. You can come back to this at any time.',
  },
  connect: {
    title: 'Connect your account',
    body: 'Sign in to TrackFill in your browser and connect the extension. Your jobs then appear on your board.',
    button: 'Connect TrackFill',
    waiting: 'Waiting for you to connect in the tab that opened…',
  },
  save: {
    heading: 'Save this job',
    title: 'Job title',
    company: 'Company',
    location: 'Location',
    salary: 'Salary',
    experience: 'Experience',
    url: 'Link',
    description: 'Description',
    required: 'Required',
    save: 'Save job',
    saving: 'Saving…',
    saveAnyway: 'Save anyway',
    reading: 'Reading this page…',
    readPage: 'Read this page',
    missing: 'We couldn’t find every detail on this page. Check the fields before saving.',
    noAccess: 'TrackFill can’t read this page yet.',
    allowSite: 'Allow on this site',
    unreadable:
      'This page can’t be read (browser pages and the Web Store are off limits). Fill in the details yourself.',
    invalid: 'Fill in the job title and company.',
    planLimit:
      'The free plan keeps up to 30 active jobs. Archive one in TrackFill or upgrade to Pro to save more.',
    openBilling: 'Open Billing',
  },
  fill: {
    heading: 'Fill an application',
    button: 'Fill this form',
    filling: 'Filling…',
    result: (filled: number, fillable: number) =>
      fillable === 0
        ? 'No form fields found on this page.'
        : `Filled ${String(filled)} of ${String(fillable)} fields. Check them, then submit yourself.`,
    blocked: (host: string) => `This form is inside ${host}. Allow TrackFill there to fill it.`,
    allow: (host: string) => `Allow on ${host}`,
    unsupported: 'TrackFill doesn’t fill forms on this page.',
    noProfile: 'Add your details on the Profile page first.',
    openProfile: 'Open Profile',
    siteButton: (host: string) => `Show a Fill button on ${host}`,
    siteButtonHelp: 'It appears on application forms; nothing is filled until you click it.',
    inPage: 'Fill with TrackFill',
    inPageDone: (filled: number, fillable: number) =>
      `Filled ${String(filled)} of ${String(fillable)}`,
    inPageFailed: 'Couldn’t fill. Open TrackFill to check you’re connected.',
  },
  duplicate: {
    exact: (status: string) => `Already saved – ${status}`,
    similar: (title: string, company: string, status: string) =>
      `Looks like you saved ${title} at ${company} – ${status}`,
  },
  saved: {
    done: 'Saved to your board.',
    queued: 'You’re offline. The job is saved here and will sync when you’re back online.',
    markApplied: 'Mark as applied',
    marking: 'Marking…',
    applied: 'Marked as applied.',
    open: 'Open in TrackFill',
  },
  errors: {
    failed: 'Something went wrong. Try again.',
    notConnected: 'The extension was signed out. Connect it again.',
  },
  footer: {
    pending: (count: number) =>
      `${String(count)} ${count === 1 ? 'save' : 'saves'} waiting to sync`,
    syncNow: 'Sync now',
    sidePanel: 'Open side panel',
    disconnect: 'Disconnect',
  },
  board: {
    save: 'Save to TrackFill',
    saving: 'Saving…',
    saved: 'Saved to TrackFill',
    queued: 'Saved offline',
    exact: (status: string) => `Already saved · ${status}`,
    similar: 'Similar job saved · Save anyway?',
    connect: 'Connect TrackFill first (click the toolbar icon)',
    failed: 'Couldn’t save · Try again',
    planLimit: 'Free plan limit reached · Open TrackFill to upgrade',
    incomplete: 'Open the TrackFill popup to add the missing details',
    appliedPrompt: 'Applied? Mark it in TrackFill',
    applied: 'Marked as applied',
    dismiss: 'Dismiss',
  },
};
