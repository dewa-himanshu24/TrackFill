import { describe, expect, it } from 'vitest';

import { optionByAnswer, optionByNumber, optionRange } from './options.ts';

const options = (...texts: string[]) =>
  texts.map((text, index) => ({ text, value: String(index) }));

describe('optionByAnswer', () => {
  it('prefers exact wording, then whole-word matches, in answer order', () => {
    const genders = options('Select…', 'Female', 'Male', 'Decline To Self Identify');
    expect(optionByAnswer(genders, ['male', 'man'])).toBe(2);
    expect(optionByAnswer(genders, ['decline to answer', 'decline to self identify'])).toBe(3);
    const yesNo = options('Yes, I will', 'No');
    expect(optionByAnswer(yesNo, ['yes'])).toBe(0);
    expect(optionByAnswer(yesNo, ['maybe'])).toBe(-1);
  });

  it('falls back to the option value when the text is empty', () => {
    expect(optionByAnswer([{ text: '', value: 'YES' }], ['yes'])).toBe(0);
  });
});

describe('optionRange', () => {
  it('reads ranges, open ends and units', () => {
    expect(optionRange('3 - 5 years', 'years')).toEqual([3, 5]);
    expect(optionRange('10+ years', 'years')).toEqual([10, Number.POSITIVE_INFINITY]);
    expect(optionRange('Less than 1 year', 'years')).toEqual([0, 1]);
    expect(optionRange('Fresher', 'years')).toEqual([0, 0]);
    expect(optionRange('Immediate', 'days')).toEqual([0, 0]);
    expect(optionRange('1 month', 'days')).toEqual([30, 30]);
    expect(optionRange('2 weeks', 'days')).toEqual([14, 14]);
    expect(optionRange('More than 3 months', 'days')).toEqual([90, Number.POSITIVE_INFINITY]);
    expect(optionRange('1 - 1.5 Cr', 'lakhs')).toEqual([100, 150]);
    expect(optionRange('$100k - $150k', 'units')).toEqual([100_000, 150_000]);
    expect(optionRange('Select one', 'days')).toBeNull();
  });
});

describe('optionByNumber', () => {
  it('chooses the narrowest range that holds the value', () => {
    const years = options('Select', '0-2 years', '3-5 years', '5-10 years', '5+ years');
    expect(optionByNumber(years, 4, 'years')).toBe(2);
    expect(optionByNumber(years, 7, 'years')).toBe(3);
    expect(optionByNumber(years, 12, 'years')).toBe(4);
    const notice = options('Immediate', '15 days or less', '1 month', '2 months', '3 months');
    expect(optionByNumber(notice, 0, 'days')).toBe(0);
    expect(optionByNumber(notice, 30, 'days')).toBe(2);
    expect(optionByNumber(notice, 45, 'days')).toBe(-1);
  });
});
