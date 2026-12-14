/**
 * Scores a form control against every profile field and picks the best one above a threshold
 * (PROMPT.md §7.4). Below the threshold, or when two fields score the same, the control is left
 * alone: a wrong fill is worse than an empty field.
 */
import type { Profile } from '@trackfill/shared';

import type { ControlDescriptor, ControlKind, TextSource } from './descriptors.ts';
import { containsPhrase } from './normalize.ts';
import { FILL_FIELDS, type FillField, NOT_PROFILE, SYNONYMS, synonymsFor } from './synonyms.ts';

export const MATCH_THRESHOLD = 60;
const AUTOCOMPLETE_SCORE = 100;

const SOURCE_WEIGHT: Readonly<Record<TextSource, number>> = {
  label: 1,
  question: 1,
  aria: 1,
  placeholder: 0.85,
  attribute: 0.8,
  nearby: 0.65,
};

const TEXT_KINDS: readonly ControlKind[] = ['text', 'textarea'];
const NUMBER_KINDS: readonly ControlKind[] = ['text', 'number', 'select'];
const CHOICE_KINDS: readonly ControlKind[] = ['select', 'radio', 'text'];

/** Which kinds of control each field may fill. */
const ACCEPTS: Readonly<Record<FillField, readonly ControlKind[]>> = {
  fullName: ['text'],
  firstName: ['text'],
  lastName: ['text'],
  email: ['text'],
  phone: ['text', 'number'],
  city: ['text', 'select'],
  linkedinUrl: ['text'],
  githubUrl: ['text'],
  portfolioUrl: ['text'],
  yearsOfExperience: NUMBER_KINDS,
  skills: TEXT_KINDS,
  currentCtc: NUMBER_KINDS,
  expectedCtc: NUMBER_KINDS,
  noticePeriod: NUMBER_KINDS,
  preferredCities: ['text', 'textarea', 'select'],
  desiredSalary: NUMBER_KINDS,
  workAuthorization: CHOICE_KINDS,
  needsSponsorship: [...CHOICE_KINDS, 'checkbox'],
  willingToRelocate: [...CHOICE_KINDS, 'checkbox'],
  gender: CHOICE_KINDS,
  ethnicity: CHOICE_KINDS,
  veteran: CHOICE_KINDS,
  disability: CHOICE_KINDS,
  resume: ['file'],
};

/** How well one phrase describes one text: an exact match beats a longer text containing it. */
function phraseScore(text: string, phrase: string): number {
  if (text === phrase) return 100;
  if (containsPhrase(text, phrase)) return 70 + Math.min(20, phrase.length);
  return 0;
}

function textScore(descriptor: ControlDescriptor, phrases: readonly string[]): number {
  let best = 0;
  for (const { source, text } of descriptor.texts) {
    for (const phrase of phrases) {
      best = Math.max(best, phraseScore(text, phrase) * SOURCE_WEIGHT[source]);
    }
  }
  return best;
}

export function fieldScore(
  descriptor: ControlDescriptor,
  field: FillField,
  country: Profile['country'],
): number {
  if (!ACCEPTS[field].includes(descriptor.kind)) return 0;
  const tokens = SYNONYMS[field].autocomplete ?? [];
  if (descriptor.autocomplete.some((token) => tokens.includes(token))) return AUTOCOMPLETE_SCORE;
  return textScore(descriptor, synonymsFor(field, country));
}

/** A control about someone else, or a code or password, is never filled. */
export function isNotProfile(descriptor: ControlDescriptor): boolean {
  return descriptor.texts.some(
    ({ source, text }) =>
      source !== 'nearby' && NOT_PROFILE.some((word) => containsPhrase(text, word)),
  );
}

export interface FieldMatch {
  readonly field: FillField;
  readonly score: number;
}

export function matchControl(
  descriptor: ControlDescriptor,
  country: Profile['country'],
): FieldMatch | null {
  if (isNotProfile(descriptor)) return null;
  let best: FieldMatch | null = null;
  let tied = false;
  for (const field of FILL_FIELDS) {
    const score = fieldScore(descriptor, field, country);
    if (best === null || score > best.score) {
      best = { field, score };
      tied = false;
    } else if (score === best.score) {
      tied = true;
    }
  }
  if (best === null || best.score < MATCH_THRESHOLD || tied) return null;
  return best;
}
