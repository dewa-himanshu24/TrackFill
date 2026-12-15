import { emptyProfile, lakhsToMoney, type Profile, unitsToMoney } from '@trackfill/shared';
import { describe, expect, it } from 'vitest';

import { fillValue } from './values.ts';

const profile: Profile = {
  ...emptyProfile('IN'),
  fullName: 'Asha Kumari Rao',
  email: 'asha@example.com',
  yearsOfExperience: 4.5,
  skills: ['React', 'Go'],
  india: {
    currentCtc: lakhsToMoney(18.5),
    expectedCtc: lakhsToMoney(26),
    noticePeriodDays: 60,
    preferredCities: ['Pune', 'Remote'],
  },
  us: {
    desiredSalary: unitsToMoney(150000, 'USD'),
    workAuthorization: 'visa',
    needsSponsorship: true,
    willingToRelocate: false,
    selfId: {
      gender: 'female',
      ethnicity: 'decline',
      veteran: 'not-veteran',
      disability: 'decline',
    },
  },
  resume: { fileName: 'cv.pdf', sizeBytes: 10, uploadedAt: '2026-12-14T10:00:00.000Z' },
};

describe('fillValue', () => {
  it('splits the name and joins lists', () => {
    expect(fillValue('firstName', profile)).toEqual({ kind: 'text', text: 'Asha' });
    expect(fillValue('lastName', profile)).toEqual({ kind: 'text', text: 'Kumari Rao' });
    expect(fillValue('lastName', { ...profile, fullName: 'Asha' })).toBeNull();
    expect(fillValue('skills', profile)).toEqual({ kind: 'text', text: 'React, Go' });
    expect(fillValue('preferredCities', profile)).toEqual({ kind: 'text', text: 'Pune, Remote' });
    expect(fillValue('resume', profile)).toEqual({ kind: 'file' });
  });

  it('writes CTC in lakhs unless the question asks for rupees', () => {
    expect(fillValue('currentCtc', profile, 'current ctc in lpa')).toMatchObject({
      value: 18.5,
      text: '18.5',
      unit: 'lakhs',
    });
    expect(fillValue('currentCtc', profile, 'current ctc')).toMatchObject({ text: '18.5' });
    expect(fillValue('expectedCtc', profile, 'expected ctc in inr')).toMatchObject({
      text: '2600000',
      unit: 'units',
    });
    expect(fillValue('expectedCtc', profile, 'expected ctc lakhs inr')).toMatchObject({
      text: '26',
    });
  });

  it('writes the notice period in days or months', () => {
    expect(fillValue('noticePeriod', profile, 'notice period days')).toMatchObject({ text: '60' });
    expect(fillValue('noticePeriod', profile, 'notice period in months')).toMatchObject({
      text: '2',
      value: 60,
      unit: 'days',
    });
  });

  it('answers US questions', () => {
    expect(fillValue('desiredSalary', profile)).toMatchObject({ text: '150000' });
    expect(fillValue('workAuthorization', profile)).toMatchObject({
      answers: ['work visa', 'visa', 'yes'],
    });
    expect(fillValue('needsSponsorship', profile)).toEqual({
      kind: 'choice',
      answers: ['yes'],
      text: 'Yes',
      checked: true,
    });
    expect(fillValue('willingToRelocate', profile)).toMatchObject({
      answers: ['no'],
      checked: false,
    });
    expect(fillValue('gender', profile)).toMatchObject({ answers: ['female', 'woman'] });
    expect(fillValue('ethnicity', profile)).toMatchObject({ text: 'Decline to answer' });
    expect(fillValue('veteran', profile)).toMatchObject({
      answers: expect.arrayContaining(['no']) as string[],
    });
  });

  it('leaves out what the profile does not have', () => {
    const empty = emptyProfile('US');
    for (const field of [
      'email',
      'currentCtc',
      'noticePeriod',
      'desiredSalary',
      'workAuthorization',
      'needsSponsorship',
      'resume',
      'skills',
    ] as const) {
      expect(fillValue(field, empty), field).toBeNull();
    }
    expect(fillValue('gender', empty)).toMatchObject({ text: 'Decline to answer' });
  });
});

describe('amounts and split experience', () => {
  it('writes rupees for salary, per-annum and ₹ questions', () => {
    for (const question of [
      'expected salary',
      'current ctc fixed component per annum',
      'ctc current ₹',
    ]) {
      expect(fillValue('currentCtc', profile, question)).toMatchObject({ unit: 'units' });
    }
    expect(fillValue('currentCtc', profile, 'expected salary lpa')).toMatchObject({
      unit: 'lakhs',
    });
  });

  it('answers a months box with the months left over', () => {
    expect(fillValue('yearsOfExperience', profile, 'work experience months')).toMatchObject({
      value: 6,
      text: '6',
    });
    expect(fillValue('yearsOfExperience', profile, 'experience in years')).toMatchObject({
      text: '4.5',
    });
  });
});
