import { COUNTRIES } from '@trackfill/shared';
import { describe, expect, it } from 'vitest';

import { htmlDocument } from '../testing/dom.ts';
import { describeControl } from './descriptors.ts';
import { matchControl } from './matcher.ts';
import { normalizeLabel } from './normalize.ts';
import { FILL_FIELDS, type FillField, SYNONYMS } from './synonyms.ts';

const CHOICE_FIELDS = new Set<FillField>([
  'workAuthorization',
  'needsSponsorship',
  'willingToRelocate',
  'gender',
  'ethnicity',
  'veteran',
  'disability',
]);

/** A labelled control of a kind the field accepts. */
function controlFor(field: FillField, label: string): Element {
  const html =
    field === 'resume'
      ? `<label for="c">${label}</label><input id="c" type="file">`
      : CHOICE_FIELDS.has(field)
        ? `<fieldset><legend>${label}</legend><label><input type="radio" name="q" id="c"> Yes</label></fieldset>`
        : `<label for="c">${label}</label><input id="c" type="text">`;
  const control = htmlDocument(html).getElementById('c');
  if (control === null) throw new Error('no control');
  return control;
}

const cases = FILL_FIELDS.flatMap((field) =>
  (['common', ...COUNTRIES] as const).flatMap((scope) =>
    (SYNONYMS[field][scope] ?? []).map((phrase) => [field, scope, phrase] as const),
  ),
);

describe('synonyms', () => {
  it('are written normalized, so they can match', () => {
    for (const [, , phrase] of cases) expect(normalizeLabel(phrase), phrase).toBe(phrase);
  });

  it.each(cases)('%s (%s): "%s" matches', (field, scope, phrase) => {
    const countries = scope === 'common' ? COUNTRIES : [scope];
    for (const country of countries) {
      const descriptor = describeControl(controlFor(field, `${phrase} *`));
      expect(descriptor === null ? null : matchControl(descriptor, country)?.field).toBe(field);
    }
  });

  it.each(
    FILL_FIELDS.flatMap((field) =>
      (SYNONYMS[field].autocomplete ?? []).map((token) => [field, token] as const),
    ),
  )('%s: autocomplete="%s" matches', (field, token) => {
    const control = htmlDocument(`<input id="c" autocomplete="${token}" name="x1">`).getElementById(
      'c',
    );
    const descriptor = control === null ? null : describeControl(control);
    expect(descriptor === null ? null : matchControl(descriptor, 'IN')?.field).toBe(field);
  });
});
