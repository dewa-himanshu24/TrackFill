import { describe, expect, it } from 'vitest';

import { htmlDocument } from '../testing/dom.ts';
import { describeControl } from './descriptors.ts';
import { matchControl } from './matcher.ts';

function match(html: string, country: 'IN' | 'US' = 'IN') {
  const control = htmlDocument(html).getElementById('c');
  const descriptor = control === null ? null : describeControl(control);
  return descriptor === null ? null : (matchControl(descriptor, country)?.field ?? null);
}

describe('matchControl', () => {
  it('reads labels, aria, placeholders, names and nearby text', () => {
    expect(match('<label>Email address <input id="c" type="email"></label>')).toBe('email');
    expect(match('<span id="l">Mobile Number</span><input id="c" aria-labelledby="l">')).toBe(
      'phone',
    );
    expect(match('<input id="c" aria-label="LinkedIn profile URL">')).toBe('linkedinUrl');
    expect(match('<input id="c" placeholder="Current CTC (in LPA)">')).toBe('currentCtc');
    expect(match('<input id="c" name="candidate_firstName">')).toBe('firstName');
    expect(match('<div><p>Notice period</p><div><input id="c"></div></div>')).toBe('noticePeriod');
  });

  it('prefers the more specific field', () => {
    expect(match('<label for="c">First name</label><input id="c">')).toBe('firstName');
    expect(match('<label for="c">Expected CTC</label><input id="c">')).toBe('expectedCtc');
    expect(match('<label for="c">Preferred location</label><input id="c">')).toBe(
      'preferredCities',
    );
  });

  it('trusts autocomplete over the label', () => {
    expect(
      match('<label for="c">Contact</label><input id="c" autocomplete="section-a email">'),
    ).toBe('email');
  });

  it('only asks country questions for the profile country', () => {
    expect(match('<label for="c">Current CTC</label><input id="c">', 'US')).toBeNull();
    expect(match('<label for="c">Desired salary</label><input id="c">', 'IN')).toBeNull();
  });

  it('leaves alone controls about other people, codes and passwords', () => {
    for (const label of [
      'Referrer email',
      'Emergency contact phone',
      'Phone country code',
      'Company name',
      'Name of your college',
      'Enter OTP',
    ]) {
      expect(match(`<label for="c">${label}</label><input id="c">`), label).toBeNull();
    }
    expect(match('<label for="c">Email</label><input id="c" type="password">')).toBeNull();
  });

  it('leaves unknown, ambiguous and mismatched controls alone', () => {
    expect(match('<label for="c">Favourite colour</label><input id="c">')).toBeNull();
    expect(match('<label for="c">Email or phone</label><input id="c">')).toBeNull();
    expect(
      match('<label for="c">Describe your work experience</label><textarea id="c"></textarea>'),
    ).toBeNull();
    expect(match('<label for="c">Cover letter</label><input id="c" type="file">')).toBeNull();
    expect(match('<label for="c">Resume/CV</label><input id="c" type="file">')).toBe('resume');
    expect(match('<label for="c">Resume/CV</label><input id="c" type="text">')).toBeNull();
    expect(match('<button id="c">Email</button>')).toBeNull();
  });
});

describe('labels beside the field, and questions about something else', () => {
  it('reads a row label that is not linked to the input (Zoho Recruit)', () => {
    expect(
      match(`
        <div class="row"><label><span>CTC | Expected</span> *</label>
          <div><label>₹</label><div><span><input id="c"></span></div></div></div>`),
    ).toBe('expectedCtc');
    expect(
      match(`
        <div class="row"><label>Experience | Total</label><div><div><input id="c"></div></div></div>`),
    ).toBe('yearsOfExperience');
  });

  it('does not borrow a label when the row holds more than one question', () => {
    // Both labels belong to other questions; nothing before the input says what it asks.
    expect(
      match('<div><div><input id="c"></div><label>Email</label><label>Phone</label></div>'),
    ).toBeNull();
  });

  it('reads a checkbox question when its own label is an empty wrapper', () => {
    expect(
      match(
        `<div><label>Willing to relocate?</label><div><label><input id="c" type="checkbox"><span></span></label></div></div>`,
        'US',
      ),
    ).toBe('willingToRelocate');
  });

  it('leaves middle names, currencies and joining-day questions to the right fields', () => {
    expect(match('<label for="c">Middle Name</label><input id="c">')).toBeNull();
    expect(match('<input id="c" name="expectedSalary.currency">')).toBeNull();
    expect(
      match('<label for="c">Available to join (in days)</label><input id="c" type="number">'),
    ).toBe('noticePeriod');
  });
});
