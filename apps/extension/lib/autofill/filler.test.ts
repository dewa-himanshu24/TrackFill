import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { emptyProfile, lakhsToMoney, type Profile } from '@trackfill/shared';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { FILLED_ATTRIBUTE, fillDocument, type FillPayload } from './filler.ts';

const always = () => true;

const india: Profile = {
  ...emptyProfile('IN'),
  fullName: 'Asha Rao',
  email: 'asha@example.com',
  phone: '+91 90000 00000',
  yearsOfExperience: 4,
  india: {
    currentCtc: lakhsToMoney(12.5),
    expectedCtc: lakhsToMoney(18),
    noticePeriodDays: 30,
    preferredCities: ['Pune'],
  },
  us: { ...emptyProfile('IN').us, willingToRelocate: true },
};

function page(html: string): Document {
  document.body.innerHTML = html;
  return document;
}

afterEach(() => {
  document.body.innerHTML = '';
  vi.unstubAllGlobals();
});

const indianForm = `
<form id="apply">
  <label for="name">Full Name*</label><input id="name">
  <label for="email">Email</label><input id="email" type="email" value="typed@example.com">
  <label for="mobile">Mobile Number</label><input id="mobile" type="tel">
  <label for="ref">Referrer's email</label><input id="ref">
  <label for="exp">Total experience</label>
  <select id="exp"><option value="">Select</option><option value="a">0-2 years</option><option value="b">3-5 years</option></select>
  <label for="ctc">Current CTC (in LPA)</label><input id="ctc" type="number">
  <label for="ectc">Expected CTC (INR)</label><input id="ectc">
  <label for="np">Notice period</label>
  <select id="np"><option value="">Select</option><option value="i">Immediate</option><option value="30">1 month</option></select>
  <fieldset><legend>Willing to relocate?</legend>
    <label><input type="radio" name="rel" value="1"> Yes</label>
    <label><input type="radio" name="rel" value="0"> No</label>
  </fieldset>
  <label for="cover">Why us?</label><textarea id="cover"></textarea>
  <button type="submit">Submit application</button>
</form>`;

describe('fillDocument', () => {
  it('fills an Indian application form and reports the count', () => {
    const doc = page(indianForm);
    const submitted = vi.fn((event: Event) => {
      event.preventDefault();
    });
    doc.getElementById('apply')?.addEventListener('submit', submitted);
    const report = fillDocument(doc, { profile: india, resume: null }, always);

    const value = (id: string) => (doc.getElementById(id) as HTMLInputElement).value;
    expect(value('name')).toBe('Asha Rao');
    expect(value('email')).toBe('typed@example.com');
    expect(value('mobile')).toBe('+91 90000 00000');
    expect(value('ref')).toBe('');
    expect(value('exp')).toBe('b');
    expect(value('ctc')).toBe('12.5');
    expect(value('ectc')).toBe('1800000');
    expect(value('np')).toBe('30');
    expect(doc.querySelector<HTMLInputElement>('input[name="rel"][value="1"]')?.checked).toBe(true);
    expect(value('cover')).toBe('');

    // name, mobile, referrer, experience, CTC, expected CTC, notice, relocate, why us (email has a value).
    expect(report).toMatchObject({ filled: 7, fillable: 9, frameOrigins: [] });
    expect(doc.querySelectorAll(`[${FILLED_ATTRIBUTE}]`)).toHaveLength(7);
    expect(doc.getElementById('name')?.style.outline).toContain('solid');
    expect(submitted).not.toHaveBeenCalled();
  });

  it('gets past a React-style value tracker on the element', () => {
    const doc = page('<label for="c">Email</label><input id="c" type="email">');
    const input = doc.getElementById('c') as HTMLInputElement;
    let tracked = '';
    const prototypeValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value');
    Object.defineProperty(input, 'value', {
      configurable: true,
      get: () => prototypeValue?.get?.call(input) as string,
      set: (next: string) => {
        tracked = next;
        prototypeValue?.set?.call(input, next);
      },
    });
    const seen: string[] = [];
    input.addEventListener('input', () => seen.push(input.value));
    fillDocument(doc, { profile: india, resume: null }, always);
    expect(seen).toEqual(['asha@example.com']);
    expect(tracked).toBe('');
  });

  it('answers US questions with selects, radios and checkboxes', () => {
    const profile: Profile = {
      ...emptyProfile('US'),
      us: {
        desiredSalary: null,
        workAuthorization: 'citizen',
        needsSponsorship: false,
        willingToRelocate: true,
        selfId: {
          gender: 'decline',
          ethnicity: 'asian',
          veteran: 'decline',
          disability: 'decline',
        },
      },
    };
    const doc = page(`
      <label for="g">Gender</label>
      <select id="g"><option value="">Select…</option><option value="m">Male</option><option value="d">Decline To Self Identify</option></select>
      <label for="e">Race</label>
      <select id="e"><option value="">Select…</option><option value="as">Asian</option><option value="w">White</option></select>
      <fieldset><legend>Will you now or in the future require sponsorship?</legend>
        <label><input type="radio" name="sp" value="y">Yes</label><label><input type="radio" name="sp" value="n">No</label>
      </fieldset>
      <label><input type="checkbox" id="rel"> I am willing to relocate</label>
      <label for="auth">Are you legally authorized to work in the United States?</label>
      <select id="auth"><option value="">--</option><option value="yes">Yes</option><option value="no">No</option></select>`);
    const report = fillDocument(doc, { profile, resume: null }, always);
    const value = (id: string) => (doc.getElementById(id) as HTMLSelectElement).value;
    expect(value('g')).toBe('d');
    expect(value('e')).toBe('as');
    expect(value('auth')).toBe('yes');
    expect(doc.querySelector<HTMLInputElement>('input[value="n"]')?.checked).toBe(true);
    expect(doc.querySelector<HTMLInputElement>('#rel')?.checked).toBe(true);
    expect(report.filled).toBe(5);
  });

  it('attaches the résumé to the file field', () => {
    const added: File[] = [];
    vi.stubGlobal(
      'DataTransfer',
      class {
        readonly items = { add: (file: File) => added.push(file) };
        get files() {
          return added;
        }
      },
    );
    const doc = page('<label for="cv">Resume/CV</label><input id="cv" type="file">');
    const input = doc.getElementById('cv') as HTMLInputElement;
    let files: unknown;
    Object.defineProperty(input, 'files', {
      configurable: true,
      get: () => files,
      set: (next: unknown) => {
        files = next;
      },
    });
    const changed = vi.fn();
    input.addEventListener('change', changed);
    const payload: FillPayload = {
      profile: {
        ...india,
        resume: { fileName: 'Asha CV.pdf', sizeBytes: 8, uploadedAt: '2026-12-14T10:00:00.000Z' },
      },
      resume: { fileName: 'Asha CV.pdf', base64: btoa('%PDF-1.7') },
    };
    expect(fillDocument(doc, payload, always).fields).toEqual(['resume']);
    expect(added[0]?.name).toBe('Asha CV.pdf');
    expect(added[0]?.type).toBe('application/pdf');
    expect(changed).toHaveBeenCalledOnce();
  });

  it('skips a file field when the résumé was not sent, and lists other-origin frames', () => {
    const doc = page(`
      <label for="cv">Resume</label><input id="cv" type="file">
      <iframe src="https://boards.greenhouse.io/embed/job_app?for=acme"></iframe>
      <iframe src="/same-origin"></iframe><iframe src="javascript:void 0"></iframe>`);
    const profile = {
      ...india,
      resume: { fileName: 'cv.pdf', sizeBytes: 1, uploadedAt: '2026-12-14T10:00:00.000Z' },
    };
    const report = fillDocument(doc, { profile, resume: null }, always);
    expect(report.filled).toBe(0);
    expect(report.frameOrigins).toEqual(['https://boards.greenhouse.io']);
  });
});

describe('saved application forms', () => {
  it('fills the Greenhouse form you saved, and only the questions it can answer', () => {
    const html = readFileSync(
      join(import.meta.dirname, '../../../../fixtures/greenhouse/form-basic.html'),
      'utf8',
    );
    document.documentElement.innerHTML = new DOMParser().parseFromString(
      html,
      'text/html',
    ).documentElement.innerHTML;
    const report = fillDocument(document, { profile: india, resume: null }, always);
    const value = (id: string) => (document.getElementById(id) as HTMLInputElement).value;
    expect(value('first_name')).toBe('Asha');
    expect(value('last_name')).toBe('Rao');
    expect(value('phone')).toBe('+91 90000 00000');
    expect(value('question_35665154003')).toBe('18');
    // Signed in, Greenhouse locks the email field; custom dropdowns are left for the user.
    expect(value('email')).toBe('');
    expect(value('react-select-4-input')).toBe('');
    expect(report).toMatchObject({ filled: 4, fillable: 11 });
  });
});
