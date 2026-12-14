import { describe, expect, it } from 'vitest';

import {
  emptyProfile,
  lakhsToMoney,
  moneyToLakhs,
  moneyToUnits,
  profileInputSchema,
  unitsToMoney,
} from './profile.ts';

const valid = () => profileInputSchema.parse(emptyProfile('IN'));

describe('profile contract', () => {
  it('accepts an empty profile and fills in self-identification defaults', () => {
    const input = valid();
    const parsed = profileInputSchema.parse({ ...input, us: { ...input.us, selfId: {} } });
    expect(parsed.us.selfId).toEqual({
      gender: 'decline',
      ethnicity: 'decline',
      veteran: 'decline',
      disability: 'decline',
    });
  });

  it('trims values and checks formats', () => {
    const parsed = profileInputSchema.parse({
      ...valid(),
      fullName: '  Test User ',
      phone: '+91 98765-43210',
      skills: ['React', 'Go'],
      yearsOfExperience: 4.5,
    });
    expect(parsed.fullName).toBe('Test User');
    expect(parsed.skills).toEqual(['React', 'Go']);
    for (const bad of [
      { phone: 'call me' },
      { linkedinUrl: 'javascript:alert(1)' },
      { yearsOfExperience: 4.3 },
      { email: 'not-an-email' },
      { skills: ['React', 'react'] },
      { india: { ...valid().india, noticePeriodDays: 400 } },
      { india: { ...valid().india, currentCtc: { amountMinor: '-1', currency: 'INR' } } },
    ]) {
      expect(profileInputSchema.safeParse({ ...valid(), ...bad }).success).toBe(false);
    }
  });
});

describe('money helpers', () => {
  it('converts lakhs per annum to paise and back', () => {
    expect(lakhsToMoney(12.5)).toEqual({ amountMinor: '125000000', currency: 'INR' });
    expect(moneyToLakhs({ amountMinor: '125000000', currency: 'INR' })).toBe(12.5);
    expect(moneyToLakhs(lakhsToMoney(0.07))).toBe(0.07);
  });

  it('converts whole dollars to cents and back', () => {
    expect(unitsToMoney(150000, 'USD')).toEqual({ amountMinor: '15000000', currency: 'USD' });
    expect(moneyToUnits({ amountMinor: '15000000', currency: 'USD' })).toBe(150000);
  });
});
