import { emptyProfile, lakhsToMoney, type Profile } from '@trackfill/shared';
import { describe, expect, it } from 'vitest';

import { htmlDocument } from '../testing/dom.ts';
import { looksLikeApplicationForm, planFill } from './plan.ts';

const profile: Profile = {
  ...emptyProfile('IN'),
  fullName: 'Asha Rao',
  email: 'asha@example.com',
  phone: '+91 90000 00000',
  india: {
    currentCtc: lakhsToMoney(12),
    expectedCtc: null,
    noticePeriodDays: 30,
    preferredCities: [],
  },
  us: { ...emptyProfile('IN').us, willingToRelocate: true },
};

const form = `
<form id="f">
  <label for="name">Full name *</label><input id="name" name="name">
  <label for="email">Email</label><input id="email" type="email" value="already@example.com">
  <label for="phone">Mobile</label><input id="phone" type="tel">
  <label for="ref">Referrer email</label><input id="ref">
  <label for="ctc">Current CTC (LPA)</label><input id="ctc">
  <label for="exp">Expected CTC (LPA)</label><input id="exp">
  <label for="np">Notice period</label><select id="np"><option value="">Select</option><option>15 days</option><option>1 month</option></select>
  <fieldset><legend>Are you willing to relocate?</legend>
    <label><input type="radio" name="rel" value="y"> Yes</label>
    <label><input type="radio" name="rel" value="n"> No</label>
  </fieldset>
  <label for="cv">Resume</label><input id="cv" type="file">
  <label for="why">Why do you want to join?</label><textarea id="why"></textarea>
  <label for="off">City</label><input id="off" disabled>
  <input type="hidden" name="token" value="x">
  <button type="submit">Apply</button>
</form>`;

describe('planFill', () => {
  it('plans what it can and counts every open question', () => {
    const plan = planFill(htmlDocument(form), profile);
    const fields = plan.items.map((item) => item.field);
    expect(fields).toEqual([
      'fullName',
      'phone',
      'currentCtc',
      'noticePeriod',
      'willingToRelocate',
    ]);
    // name, phone, referrer, ctc, expected ctc, notice, relocate (one group), resume, why.
    expect(plan.fillable).toBe(9);
    expect(plan.items.find((item) => item.field === 'willingToRelocate')?.controls).toHaveLength(2);
  });

  it('skips controls the caller says are hidden, and answered radio groups', () => {
    const document = htmlDocument(form);
    const radio = document.querySelector<HTMLInputElement>('input[name="rel"]');
    if (radio === null) throw new Error('no radio');
    radio.checked = true;
    const plan = planFill(document, profile, (element) => element.id !== 'phone');
    expect(plan.items.map((item) => item.field)).toEqual([
      'fullName',
      'currentCtc',
      'noticePeriod',
    ]);
  });

  it('plans the résumé when there is one', () => {
    const withResume = {
      ...profile,
      resume: { fileName: 'cv.pdf', sizeBytes: 1, uploadedAt: '2026-12-14T10:00:00.000Z' },
    };
    expect(planFill(htmlDocument(form), withResume).items.map((item) => item.field)).toContain(
      'resume',
    );
  });
});

describe('looksLikeApplicationForm', () => {
  it('needs three empty fields that mean something', () => {
    expect(looksLikeApplicationForm(htmlDocument(form))).toBe(true);
    expect(
      looksLikeApplicationForm(
        htmlDocument(
          '<form><label>Search <input></label><label>Email <input type="email"></label></form>',
        ),
      ),
    ).toBe(false);
  });
});

describe('controls that are not questions', () => {
  it('leaves out custom dropdown search boxes and the site search', () => {
    const plan = planFill(
      htmlDocument(`
        <input aria-label="Search for a job title">
        <input type="search" name="q">
        <form>
          <label for="loc">Location</label><input id="loc" role="combobox" aria-autocomplete="list">
          <label for="ph">Phone</label><input id="ph" type="tel">
        </form>`),
      { ...emptyProfile('IN'), phone: '+91 00000 00000', city: 'Pune' },
      () => true,
    );
    expect(plan.fillable).toBe(1);
    expect(plan.items.map((item) => item.field)).toEqual(['phone']);
  });
});
