/**
 * What application forms call each profile field (PROMPT.md §7.4). Data only: the matcher scores a
 * form control's label, name, id, placeholder and nearby text against these. Phrases are written
 * normalized (lower case, single spaces, no punctuation); `common` applies everywhere, `IN` and `US`
 * only when the profile's country is that country. Every phrase has a test in synonyms.test.ts.
 */
import type { Profile } from '@trackfill/shared';

export const FILL_FIELDS = [
  'fullName',
  'firstName',
  'lastName',
  'email',
  'phone',
  'city',
  'linkedinUrl',
  'githubUrl',
  'portfolioUrl',
  'yearsOfExperience',
  'skills',
  'currentCtc',
  'expectedCtc',
  'noticePeriod',
  'preferredCities',
  'desiredSalary',
  'workAuthorization',
  'needsSponsorship',
  'willingToRelocate',
  'gender',
  'ethnicity',
  'veteran',
  'disability',
  'resume',
] as const;
export type FillField = (typeof FILL_FIELDS)[number];

export interface FieldSynonyms {
  /** HTML `autocomplete` tokens that mean this field; the strongest signal there is. */
  readonly autocomplete?: readonly string[];
  readonly common?: readonly string[];
  readonly IN?: readonly string[];
  readonly US?: readonly string[];
}

export const SYNONYMS: Readonly<Record<FillField, FieldSynonyms>> = {
  fullName: {
    autocomplete: ['name'],
    common: ['full name', 'name', 'candidate name', 'applicant name', 'legal name'],
  },
  firstName: {
    autocomplete: ['given-name'],
    common: ['first name', 'given name', 'forename', 'fname'],
  },
  lastName: {
    autocomplete: ['family-name'],
    common: ['last name', 'surname', 'family name', 'lname'],
  },
  email: {
    autocomplete: ['email'],
    common: ['email', 'email address', 'e mail', 'email id', 'mail id'],
  },
  phone: {
    autocomplete: ['tel', 'tel-national'],
    common: [
      'phone',
      'phone number',
      'mobile',
      'mobile number',
      'contact number',
      'telephone',
      'cell phone',
    ],
    IN: ['mobile no', 'whatsapp number'],
  },
  city: {
    autocomplete: ['address-level2'],
    common: ['city', 'current city', 'current location', 'location', 'town'],
  },
  linkedinUrl: { common: ['linkedin', 'linkedin url', 'linkedin profile', 'linkedin profile url'] },
  githubUrl: { common: ['github', 'github url', 'github profile'] },
  portfolioUrl: {
    autocomplete: ['url'],
    common: ['portfolio', 'portfolio url', 'website', 'personal website', 'personal site', 'blog'],
  },
  yearsOfExperience: {
    common: [
      'years of experience',
      'total experience',
      'experience in years',
      'total years of experience',
      'work experience',
      'how many years of experience',
      'experience total',
    ],
    IN: ['total exp', 'experience yrs', 'relevant experience'],
  },
  skills: { common: ['skills', 'key skills', 'technical skills', 'skill set', 'primary skills'] },
  currentCtc: {
    IN: [
      'current ctc',
      'current salary',
      'present ctc',
      'current annual ctc',
      'current compensation',
      'ctc current',
      'ctc',
    ],
  },
  expectedCtc: {
    IN: [
      'expected ctc',
      'expected salary',
      'expected annual ctc',
      'salary expectation',
      'expected compensation',
      'ctc expected',
    ],
  },
  noticePeriod: {
    IN: [
      'notice period',
      'notice period in days',
      'notice period days',
      'how soon can you join',
      'joining time',
      'available to join',
      'available to join in days',
      'days to join',
      'when can you join',
    ],
    US: ['notice period'],
  },
  preferredCities: {
    IN: [
      'preferred location',
      'preferred locations',
      'preferred city',
      'preferred cities',
      'location preference',
    ],
  },
  desiredSalary: {
    US: [
      'desired salary',
      'salary expectations',
      'expected salary',
      'desired compensation',
      'salary requirements',
      'desired pay',
    ],
  },
  workAuthorization: {
    US: [
      'work authorization',
      'authorized to work',
      'legally authorized to work',
      'work authorization status',
      'are you legally authorized to work in the united states',
    ],
  },
  needsSponsorship: {
    US: [
      'sponsorship',
      'visa sponsorship',
      'require sponsorship',
      'need sponsorship',
      'will you now or in the future require sponsorship',
      'require visa sponsorship',
    ],
  },
  willingToRelocate: {
    common: [
      'willing to relocate',
      'open to relocation',
      'relocate',
      'relocation',
      'are you willing to relocate',
    ],
  },
  gender: { US: ['gender', 'gender identity', 'sex'] },
  ethnicity: {
    US: ['race', 'ethnicity', 'race ethnicity', 'hispanic or latino', 'race or ethnicity'],
  },
  veteran: { US: ['veteran', 'veteran status', 'protected veteran', 'military service'] },
  disability: { US: ['disability', 'disability status', 'do you have a disability'] },
  resume: {
    common: [
      'resume',
      'cv',
      'resume cv',
      'curriculum vitae',
      'upload resume',
      'attach resume',
      'resume upload',
    ],
  },
};

/**
 * Words that mean a control is not about the applicant's own profile: someone else (a referrer, a
 * manager, a relative), or a code, password or captcha. Such controls are never filled.
 */
export const NOT_PROFILE = [
  'middle name',
  'currency',
  'country code',
  'dial code',
  'otp',
  'captcha',
  'verification code',
  'password',
  'referrer',
  'referred by',
  'referral',
  'reference',
  'emergency',
  'father',
  'mother',
  'spouse',
  'guardian',
  'manager',
  'recruiter',
  'company name',
  'employer',
  'college',
  'university',
  'school',
] as const;

export function synonymsFor(field: FillField, country: Profile['country']): readonly string[] {
  const entry = SYNONYMS[field];
  return [...(entry.common ?? []), ...(entry[country] ?? [])];
}
