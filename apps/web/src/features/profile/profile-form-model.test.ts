import { emptyProfile, lakhsToMoney, unitsToMoney } from '@trackfill/shared';
import { describe, expect, it } from 'vitest';

import { splitList, toFormValues, toProfileInput } from './profile-form-model.ts';

describe('profile form model', () => {
  it('round-trips an empty profile', () => {
    const values = toFormValues(emptyProfile('IN'));
    expect(values).toMatchObject({
      country: 'IN',
      fullName: '',
      currentCtcLakhs: '',
      gender: 'decline',
    });
    const result = toProfileInput(values);
    expect(result.ok && result.input.india.currentCtc).toBeNull();
  });

  it('reads lakhs, dollars, lists and yes/no answers', () => {
    const values = {
      ...toFormValues(emptyProfile('US')),
      fullName: ' Asha Rao ',
      currentCtcLakhs: '12.5',
      expectedCtcLakhs: '1,800',
      desiredSalaryUsd: '150,000',
      skills: 'React, Go, , react',
      needsSponsorship: 'yes' as const,
      willingToRelocate: 'no' as const,
      workAuthorization: 'visa' as const,
    };
    const result = toProfileInput(values);
    if (!result.ok) throw new Error(JSON.stringify(result.errors));
    expect(result.input).toMatchObject({
      fullName: 'Asha Rao',
      skills: ['React', 'Go'],
      india: { currentCtc: lakhsToMoney(12.5), expectedCtc: lakhsToMoney(1800) },
      us: {
        desiredSalary: unitsToMoney(150000, 'USD'),
        needsSponsorship: true,
        willingToRelocate: false,
        workAuthorization: 'visa',
      },
    });
    expect(
      toFormValues({ ...emptyProfile('US'), ...result.input, resume: null, updatedAt: null }),
    ).toMatchObject({
      currentCtcLakhs: '12.5',
      desiredSalaryUsd: '150000',
      skills: 'React, Go',
      needsSponsorship: 'yes',
    });
  });

  it('puts errors on the fields people typed into', () => {
    const base = toFormValues(emptyProfile('IN'));
    expect(toProfileInput({ ...base, currentCtcLakhs: 'twelve', noticePeriodDays: '-1' })).toEqual({
      ok: false,
      errors: {
        currentCtcLakhs: expect.any(String) as string,
        noticePeriodDays: expect.any(String) as string,
      },
    });
    const invalid = toProfileInput({
      ...base,
      email: 'nope',
      linkedinUrl: 'linkedin.com/in/x',
      noticePeriodDays: '400',
      yearsOfExperience: '3.2',
    });
    expect(invalid.ok).toBe(false);
    if (invalid.ok) return;
    expect(Object.keys(invalid.errors).sort()).toEqual([
      'email',
      'linkedinUrl',
      'noticePeriodDays',
      'yearsOfExperience',
    ]);
    expect(invalid.errors.linkedinUrl).toContain('https://');
  });

  it('splits comma lists without blanks or repeats', () => {
    expect(splitList(' Pune,Mumbai , pune,, ')).toEqual(['Pune', 'Mumbai']);
    expect(splitList('')).toEqual([]);
  });
});
