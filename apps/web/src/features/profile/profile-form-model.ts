/**
 * The profile form works on strings; this converts between them and the API contract. Salaries are
 * typed the way people quote them: lakhs per annum in India, whole dollars in the US.
 */
import {
  lakhsToMoney,
  type Money,
  moneyToLakhs,
  moneyToUnits,
  type Profile,
  type ProfileInput,
  profileInputSchema,
  type SelfId,
  unitsToMoney,
  type WORK_AUTHORIZATIONS,
} from '@trackfill/shared';

import { messages } from '../../i18n/messages.ts';

type YesNo = '' | 'yes' | 'no';

export interface ProfileFormValues {
  country: Profile['country'];
  fullName: string;
  email: string;
  phone: string;
  city: string;
  linkedinUrl: string;
  githubUrl: string;
  portfolioUrl: string;
  yearsOfExperience: string;
  skills: string;
  currentCtcLakhs: string;
  expectedCtcLakhs: string;
  noticePeriodDays: string;
  preferredCities: string;
  desiredSalaryUsd: string;
  workAuthorization: '' | (typeof WORK_AUTHORIZATIONS)[number];
  needsSponsorship: YesNo;
  willingToRelocate: YesNo;
  gender: SelfId['gender'];
  ethnicity: SelfId['ethnicity'];
  veteran: SelfId['veteran'];
  disability: SelfId['disability'];
}

export type ProfileFormErrors = Partial<Record<keyof ProfileFormValues, string>>;

const text = (value: string | null) => value ?? '';
const number = (value: number | null) => (value === null ? '' : value.toString());
const yesNo = (value: boolean | null): YesNo => (value === null ? '' : value ? 'yes' : 'no');
const list = (values: readonly string[]) => values.join(', ');
const money = (value: Money | null, convert: (money: Money) => number) =>
  value === null ? '' : convert(value).toString();

export function toFormValues(profile: Profile): ProfileFormValues {
  return {
    country: profile.country,
    fullName: text(profile.fullName),
    email: text(profile.email),
    phone: text(profile.phone),
    city: text(profile.city),
    linkedinUrl: text(profile.linkedinUrl),
    githubUrl: text(profile.githubUrl),
    portfolioUrl: text(profile.portfolioUrl),
    yearsOfExperience: number(profile.yearsOfExperience),
    skills: list(profile.skills),
    currentCtcLakhs: money(profile.india.currentCtc, moneyToLakhs),
    expectedCtcLakhs: money(profile.india.expectedCtc, moneyToLakhs),
    noticePeriodDays: number(profile.india.noticePeriodDays),
    preferredCities: list(profile.india.preferredCities),
    desiredSalaryUsd: money(profile.us.desiredSalary, moneyToUnits),
    workAuthorization: profile.us.workAuthorization ?? '',
    needsSponsorship: yesNo(profile.us.needsSponsorship),
    willingToRelocate: yesNo(profile.us.willingToRelocate),
    ...profile.us.selfId,
  };
}

/** Splits "React, Go,  ,react" into unique, trimmed entries (first spelling wins). */
export function splitList(value: string): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const entry of value.split(',').map((part) => part.trim())) {
    if (entry === '' || seen.has(entry.toLowerCase())) continue;
    seen.add(entry.toLowerCase());
    result.push(entry);
  }
  return result;
}

const blankToNull = (value: string) => (value.trim() === '' ? null : value.trim());
const fromYesNo = (value: YesNo) => (value === '' ? null : value === 'yes');

type NumberFields =
  | 'yearsOfExperience'
  | 'currentCtcLakhs'
  | 'expectedCtcLakhs'
  | 'noticePeriodDays'
  | 'desiredSalaryUsd';
const NUMBER_FIELDS: readonly NumberFields[] = [
  'yearsOfExperience',
  'currentCtcLakhs',
  'expectedCtcLakhs',
  'noticePeriodDays',
  'desiredSalaryUsd',
];

/** Reads the number fields; anything that isn't a non-negative number is an error. */
function readNumbers(values: ProfileFormValues) {
  const numbers: Partial<Record<NumberFields, number | null>> = {};
  const errors: ProfileFormErrors = {};
  for (const field of NUMBER_FIELDS) {
    const raw = values[field].trim().replaceAll(',', '');
    const parsed = raw === '' ? null : Number(raw);
    if (parsed !== null && (!Number.isFinite(parsed) || parsed < 0)) {
      errors[field] = messages.profile.errors.number;
    } else {
      numbers[field] = parsed;
    }
  }
  return { numbers, errors };
}

/** Where each contract path is shown in the form. */
const PATH_TO_FIELD: Record<string, keyof ProfileFormValues> = {
  'india.currentCtc': 'currentCtcLakhs',
  'india.expectedCtc': 'expectedCtcLakhs',
  'india.noticePeriodDays': 'noticePeriodDays',
  'india.preferredCities': 'preferredCities',
  'us.desiredSalary': 'desiredSalaryUsd',
  'us.workAuthorization': 'workAuthorization',
};

function fieldFor(path: readonly PropertyKey[]): keyof ProfileFormValues {
  const [first, second] = path.map(String);
  const nested = PATH_TO_FIELD[`${first ?? ''}.${second ?? ''}`];
  return nested ?? (first as keyof ProfileFormValues);
}

function buildCandidate(
  values: ProfileFormValues,
  numbers: Partial<Record<NumberFields, number | null>>,
) {
  const at = (field: NumberFields) => numbers[field] ?? null;
  const lakhs = (field: NumberFields) => {
    const value = at(field);
    return value === null ? null : lakhsToMoney(value);
  };
  const usd = at('desiredSalaryUsd');
  return {
    country: values.country,
    fullName: blankToNull(values.fullName),
    email: blankToNull(values.email),
    phone: blankToNull(values.phone),
    city: blankToNull(values.city),
    linkedinUrl: blankToNull(values.linkedinUrl),
    githubUrl: blankToNull(values.githubUrl),
    portfolioUrl: blankToNull(values.portfolioUrl),
    yearsOfExperience: at('yearsOfExperience'),
    skills: splitList(values.skills),
    india: {
      currentCtc: lakhs('currentCtcLakhs'),
      expectedCtc: lakhs('expectedCtcLakhs'),
      noticePeriodDays: at('noticePeriodDays'),
      preferredCities: splitList(values.preferredCities),
    },
    us: {
      desiredSalary: usd === null ? null : unitsToMoney(usd, 'USD'),
      workAuthorization: values.workAuthorization === '' ? null : values.workAuthorization,
      needsSponsorship: fromYesNo(values.needsSponsorship),
      willingToRelocate: fromYesNo(values.willingToRelocate),
      selfId: {
        gender: values.gender,
        ethnicity: values.ethnicity,
        veteran: values.veteran,
        disability: values.disability,
      },
    },
  };
}

const FIELD_ERRORS: Readonly<Record<string, string | undefined>> = messages.profile.errors;
const errorText = (field: string) => FIELD_ERRORS[field];

export type FormResult =
  | { readonly ok: true; readonly input: ProfileInput }
  | { readonly ok: false; readonly errors: ProfileFormErrors };

export function toProfileInput(values: ProfileFormValues): FormResult {
  const { numbers, errors } = readNumbers(values);
  const parsed = profileInputSchema.safeParse(buildCandidate(values, numbers));
  if (parsed.success && Object.keys(errors).length === 0) return { ok: true, input: parsed.data };
  // Report every problem at once: bad numbers, then what the contract refuses.
  for (const issue of parsed.error?.issues ?? []) {
    const field = fieldFor(issue.path);
    errors[field] ??= errorText(field) ?? issue.message;
  }
  return { ok: false, errors };
}
