import { z } from 'zod';

import { COUNTRIES } from './users.ts';

/**
 * The autofill profile (PROMPT.md §3.2). Both country sections are kept whatever the country, so
 * switching country loses nothing; the country decides which section the UI shows and autofill
 * uses. Money is `{ amountMinor, currency }`; sensitive values are encrypted at rest (ADR 0014).
 */

export const PROFILE_LIMITS = {
  fullName: 200,
  email: 254,
  phone: 30,
  city: 100,
  url: 2048,
  skills: 50,
  skill: 60,
  preferredCities: 10,
  noticePeriodDays: 365,
  yearsOfExperience: 60,
  resumeBytes: 5 * 1024 * 1024,
  resumeFileName: 200,
} as const;

export const CURRENCIES = ['INR', 'USD'] as const;

/** An amount in the currency's minor unit (paise, cents), as a digit string so it fits a bigint. */
export const moneySchema = z.object({
  amountMinor: z
    .string()
    .regex(/^\d{1,15}$/u, 'a whole number of minor units')
    .describe('Amount in minor units (paise or cents)'),
  currency: z.enum(CURRENCIES),
});
export type Money = z.infer<typeof moneySchema>;

export const WORK_AUTHORIZATIONS = ['citizen', 'permanent-resident', 'visa', 'none'] as const;

/** US voluntary self-identification (EEO) answers; each defaults to "Decline to answer". */
export const SELF_ID_OPTIONS = {
  gender: ['male', 'female', 'non-binary', 'decline'],
  ethnicity: [
    'hispanic-latino',
    'white',
    'black',
    'asian',
    'native-american',
    'pacific-islander',
    'two-or-more',
    'decline',
  ],
  veteran: ['veteran', 'not-veteran', 'decline'],
  disability: ['yes', 'no', 'decline'],
} as const;

export const selfIdSchema = z.object({
  gender: z.enum(SELF_ID_OPTIONS.gender).default('decline'),
  ethnicity: z.enum(SELF_ID_OPTIONS.ethnicity).default('decline'),
  veteran: z.enum(SELF_ID_OPTIONS.veteran).default('decline'),
  disability: z.enum(SELF_ID_OPTIONS.disability).default('decline'),
});
export type SelfId = z.infer<typeof selfIdSchema>;

export const DECLINED_SELF_ID: SelfId = {
  gender: 'decline',
  ethnicity: 'decline',
  veteran: 'decline',
  disability: 'decline',
};

const text = (max: number) => z.string().trim().max(max).nullable();
const link = z
  .url({ protocol: /^https?$/u })
  .max(PROFILE_LIMITS.url)
  .nullable();
const names = (count: number, max: number) =>
  z
    .array(z.string().trim().min(1).max(max))
    .max(count)
    .refine(
      (values) => new Set(values.map((value) => value.toLowerCase())).size === values.length,
      {
        message: 'Each entry may appear only once',
      },
    );

export const indiaProfileSchema = z.object({
  currentCtc: moneySchema.nullable(),
  expectedCtc: moneySchema.nullable(),
  noticePeriodDays: z.int().min(0).max(PROFILE_LIMITS.noticePeriodDays).nullable(),
  preferredCities: names(PROFILE_LIMITS.preferredCities, PROFILE_LIMITS.city),
});

export const usProfileSchema = z.object({
  desiredSalary: moneySchema.nullable(),
  workAuthorization: z.enum(WORK_AUTHORIZATIONS).nullable(),
  needsSponsorship: z.boolean().nullable(),
  willingToRelocate: z.boolean().nullable(),
  selfId: selfIdSchema,
});

/** What the user edits (PUT /api/v1/profile replaces it whole). */
export const profileInputSchema = z.object({
  country: z.enum(COUNTRIES),
  fullName: text(PROFILE_LIMITS.fullName),
  email: z.email().max(PROFILE_LIMITS.email).nullable(),
  phone: z
    .string()
    .trim()
    .regex(/^\+?[\d\s()-]{6,30}$/u, 'digits, spaces, dashes and an optional leading +')
    .nullable(),
  city: text(PROFILE_LIMITS.city),
  linkedinUrl: link,
  githubUrl: link,
  portfolioUrl: link,
  yearsOfExperience: z
    .number()
    .min(0)
    .max(PROFILE_LIMITS.yearsOfExperience)
    .multipleOf(0.5)
    .nullable(),
  skills: names(PROFILE_LIMITS.skills, PROFILE_LIMITS.skill),
  india: indiaProfileSchema,
  us: usProfileSchema,
});
export type ProfileInput = z.infer<typeof profileInputSchema>;

export const resumeInfoSchema = z.object({
  fileName: z.string(),
  sizeBytes: z.int(),
  uploadedAt: z.iso.datetime(),
});
export type ResumeInfo = z.infer<typeof resumeInfoSchema>;

/** The profile as GET /api/v1/profile returns it (decrypted for its owner only). */
export const profileSchema = profileInputSchema.extend({
  resume: resumeInfoSchema.nullable(),
  updatedAt: z.iso.datetime().nullable(),
});
export type Profile = z.infer<typeof profileSchema>;

/** A short-lived link to download the résumé (ADR 0015). */
export const resumeLinkSchema = z.object({ url: z.url(), expiresAt: z.iso.datetime() });
export type ResumeLink = z.infer<typeof resumeLinkSchema>;

/** Lakhs per annum (what Indian forms ask for) ↔ paise. 1 lakh = ₹1,00,000 = 1,00,00,000 paise. */
const PAISE_PER_LAKH = 10_000_000n;

export function lakhsToMoney(lakhs: number): Money {
  const paise = BigInt(Math.round(lakhs * 100)) * (PAISE_PER_LAKH / 100n);
  return { amountMinor: paise.toString(), currency: 'INR' };
}

export function moneyToLakhs(money: Money): number {
  return Number((BigInt(money.amountMinor) * 100n) / PAISE_PER_LAKH) / 100;
}

/** Whole currency units (dollars) ↔ cents. */
export function unitsToMoney(units: number, currency: Money['currency']): Money {
  return { amountMinor: (BigInt(Math.round(units)) * 100n).toString(), currency };
}

export function moneyToUnits(money: Money): number {
  return Number(BigInt(money.amountMinor) / 100n);
}

/** An empty profile for a user who hasn't saved one. */
export function emptyProfile(country: Profile['country']): Profile {
  return {
    country,
    fullName: null,
    email: null,
    phone: null,
    city: null,
    linkedinUrl: null,
    githubUrl: null,
    portfolioUrl: null,
    yearsOfExperience: null,
    skills: [],
    india: { currentCtc: null, expectedCtc: null, noticePeriodDays: null, preferredCities: [] },
    us: {
      desiredSalary: null,
      workAuthorization: null,
      needsSponsorship: null,
      willingToRelocate: null,
      selfId: DECLINED_SELF_ID,
    },
    resume: null,
    updatedAt: null,
  };
}
