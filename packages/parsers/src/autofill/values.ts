/**
 * What to put in a matched control, from the profile. Values are plain data; the extension's
 * filler decides how to set them on each kind of control.
 */
import {
  moneyToLakhs,
  moneyToUnits,
  type Money,
  type Profile,
  type SelfId,
} from '@trackfill/shared';

import { containsPhrase } from './normalize.ts';
import type { RangeUnit } from './options.ts';
import type { FillField } from './synonyms.ts';

export type FillValue =
  | { readonly kind: 'text'; readonly text: string }
  | {
      readonly kind: 'number';
      readonly value: number;
      readonly unit: RangeUnit;
      readonly text: string;
    }
  | {
      readonly kind: 'choice';
      readonly answers: readonly string[];
      readonly text: string;
      readonly checked?: boolean;
    }
  | { readonly kind: 'file' };

const DECLINE = [
  'decline to answer',
  'decline to self identify',
  'i dont wish to answer',
  'i do not wish to answer',
  'i dont want to answer',
  'prefer not to say',
  'prefer not to answer',
  'prefer not to disclose',
  'decline',
];

const SELF_ID_ANSWERS: {
  readonly [K in keyof SelfId]: Readonly<Record<SelfId[K], readonly string[]>>;
} = {
  gender: {
    male: ['male', 'man'],
    female: ['female', 'woman'],
    'non-binary': ['non binary', 'nonbinary'],
    decline: DECLINE,
  },
  ethnicity: {
    'hispanic-latino': ['hispanic or latino', 'hispanic', 'latino', 'yes'],
    white: ['white'],
    black: ['black or african american', 'black'],
    asian: ['asian'],
    'native-american': ['american indian or alaska native', 'native american'],
    'pacific-islander': ['native hawaiian or other pacific islander', 'pacific islander'],
    'two-or-more': ['two or more races', 'two or more'],
    decline: DECLINE,
  },
  veteran: {
    veteran: [
      'i identify as one or more of the classifications of protected veteran',
      'protected veteran',
      'yes',
    ],
    'not-veteran': ['i am not a protected veteran', 'not a protected veteran', 'no'],
    decline: DECLINE,
  },
  disability: {
    yes: ['yes i have a disability or have had one in the past', 'yes i have a disability', 'yes'],
    no: [
      'no i dont have a disability and have not had one in the past',
      'no i dont have a disability',
      'no',
    ],
    decline: DECLINE,
  },
};

const WORK_AUTHORIZATION_ANSWERS: Readonly<Record<string, readonly string[]>> = {
  citizen: ['us citizen', 'citizen', 'yes'],
  'permanent-resident': ['permanent resident', 'green card', 'yes'],
  visa: ['work visa', 'visa', 'yes'],
  none: ['not authorized', 'no'],
};

const text = (value: string | null): FillValue | null =>
  value === null || value === '' ? null : { kind: 'text', text: value };

const number = (value: number | null, unit: RangeUnit): FillValue | null =>
  value === null ? null : { kind: 'number', value, unit, text: String(value) };

const yesNo = (value: boolean | null): FillValue | null =>
  value === null
    ? null
    : {
        kind: 'choice',
        answers: [value ? 'yes' : 'no'],
        text: value ? 'Yes' : 'No',
        checked: value,
      };

function choice(answers: readonly string[]): FillValue {
  const first = answers[0] ?? '';
  return { kind: 'choice', answers, text: first.charAt(0).toUpperCase() + first.slice(1) };
}

/**
 * CTC in lakhs, as "Expected CTC" usually means, unless the question asks for an amount: rupees
 * ("Current CTC (INR)", a "₹" beside the box), "per annum", or "salary" (Keka's "Expected Salary"
 * sits next to a currency box). A question that says lakhs or LPA always gets lakhs.
 */
const RUPEE_WORDING = /\b(?:inr|rupees|rs|per annum|annual|annum|salary)\b|₹/u;

function ctc(money: Money | null, question: string): FillValue | null {
  if (money === null) return null;
  const lakhs = moneyToLakhs(money);
  const inRupees = !/\b(?:lakhs?|lacs?|lpa)\b/u.test(question) && RUPEE_WORDING.test(question);
  return inRupees ? number(Math.round(lakhs * 100_000), 'units') : number(lakhs, 'lakhs');
}

/** Notice period in days, or months when the question asks in months. */
function notice(days: number | null, question: string): FillValue | null {
  if (days === null) return null;
  return containsPhrase(question, 'months') || containsPhrase(question, 'month')
    ? { kind: 'number', value: days, unit: 'days', text: String(Math.round(days / 30)) }
    : number(days, 'days');
}

/**
 * Years of experience, or the months left over when the question asks in months: forms that split
 * experience into a years box and a months box (Keka) get 4 and 6 for 4.5 years, through
 * `wholeYears` in the plan.
 */
function experience(years: number | null, question: string): FillValue | null {
  if (years === null) return null;
  if (!containsPhrase(question, 'months') && !containsPhrase(question, 'month')) {
    return number(years, 'years');
  }
  const months = Math.round((years % 1) * 12);
  return { kind: 'number', value: months, unit: 'units', text: String(months) };
}

/** The years box of a split years-and-months question: whole years only. */
export function wholeYears(value: FillValue): FillValue {
  if (value.kind !== 'number' || value.unit !== 'years') return value;
  const years = Math.floor(value.value);
  return { ...value, value: years, text: String(years) };
}

function nameParts(fullName: string | null): { first: string | null; last: string | null } {
  const parts = (fullName ?? '').trim().split(/\s+/u).filter(Boolean);
  if (parts.length === 0) return { first: null, last: null };
  return { first: parts[0] ?? null, last: parts.length > 1 ? parts.slice(1).join(' ') : null };
}

const list = (values: readonly string[]) => (values.length === 0 ? null : values.join(', '));

function contactValue(field: FillField, profile: Profile): FillValue | null | undefined {
  const name = nameParts(profile.fullName);
  const values: Partial<Record<FillField, FillValue | null>> = {
    fullName: text(profile.fullName),
    firstName: text(name.first),
    lastName: text(name.last),
    email: text(profile.email),
    phone: text(profile.phone),
    city: text(profile.city),
    linkedinUrl: text(profile.linkedinUrl),
    githubUrl: text(profile.githubUrl),
    portfolioUrl: text(profile.portfolioUrl),
    skills: text(list(profile.skills)),
    resume: profile.resume === null ? null : { kind: 'file' },
  };
  return values[field];
}

function selfIdAnswers(field: keyof SelfId, selfId: SelfId): readonly string[] {
  const answers: Readonly<Record<string, readonly string[] | undefined>> = SELF_ID_ANSWERS[field];
  return answers[selfId[field]] ?? DECLINE;
}

function countryValue(field: FillField, profile: Profile, question: string): FillValue | null {
  const { india, us } = profile;
  const authorization = us.workAuthorization;
  const values: Partial<Record<FillField, () => FillValue | null>> = {
    currentCtc: () => ctc(india.currentCtc, question),
    expectedCtc: () => ctc(india.expectedCtc, question),
    noticePeriod: () => notice(india.noticePeriodDays, question),
    preferredCities: () => text(list(india.preferredCities)),
    desiredSalary: () =>
      us.desiredSalary === null ? null : number(moneyToUnits(us.desiredSalary), 'units'),
    workAuthorization: () =>
      authorization === null ? null : choice(WORK_AUTHORIZATION_ANSWERS[authorization] ?? []),
    needsSponsorship: () => yesNo(us.needsSponsorship),
    willingToRelocate: () => yesNo(us.willingToRelocate),
    gender: () => choice(selfIdAnswers('gender', us.selfId)),
    ethnicity: () => choice(selfIdAnswers('ethnicity', us.selfId)),
    veteran: () => choice(selfIdAnswers('veteran', us.selfId)),
    disability: () => choice(selfIdAnswers('disability', us.selfId)),
  };
  return values[field]?.() ?? null;
}

/**
 * The value for `field`, or null when the profile has nothing for it. `question` is the control's
 * normalized label text, used where forms ask in different units.
 */
export function fillValue(field: FillField, profile: Profile, question = ''): FillValue | null {
  if (field === 'yearsOfExperience') return experience(profile.yearsOfExperience, question);
  const contact = contactValue(field, profile);
  return contact === undefined ? countryValue(field, profile, question) : contact;
}
