/**
 * Plans an autofill: which controls on the page match which profile field, and with what value.
 * Reads the DOM only. Radios sharing a name are one question. Controls that already have a value,
 * are disabled or read-only, or that the caller says are hidden, are left out (ADR 0016).
 */
import type { Profile } from '@trackfill/shared';

import { type ControlDescriptor, describeControl } from './descriptors.ts';
import { matchControl } from './matcher.ts';
import type { FillField } from './synonyms.ts';
import { fillValue, type FillValue, wholeYears } from './values.ts';

export type FormControl = HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement;

export interface FillItem {
  readonly field: FillField;
  readonly value: FillValue;
  /** One control, or every radio in the group. */
  readonly controls: readonly FormControl[];
}

export interface FillPlan {
  readonly items: readonly FillItem[];
  /** Questions on the page that could be filled (visible, enabled, empty), matched or not. */
  readonly fillable: number;
}

const CONTROLS = 'input, select, textarea';

function hasValue(control: FormControl, group: readonly FormControl[]): boolean {
  if (control instanceof HTMLSelectElement) {
    const selected = control.selectedOptions[0];
    return selected !== undefined && selected.value !== '' && control.selectedIndex > 0;
  }
  if (control instanceof HTMLTextAreaElement) return control.value.trim() !== '';
  if (control.type === 'radio') return group.some((radio) => (radio as HTMLInputElement).checked);
  if (control.type === 'checkbox') return control.checked;
  if (control.type === 'file') return (control.files?.length ?? 0) > 0;
  return control.value.trim() !== '';
}

/** One entry per question: a radio group collapses to its first radio. */
function questions(root: ParentNode): { control: FormControl; group: FormControl[] }[] {
  const seen = new Set<string>();
  const result: { control: FormControl; group: FormControl[] }[] = [];
  for (const control of root.querySelectorAll<FormControl>(CONTROLS)) {
    if (control instanceof HTMLInputElement && control.type === 'radio' && control.name !== '') {
      const key = `${control.form?.id ?? ''}:${control.name}`;
      if (seen.has(key)) continue;
      seen.add(key);
      const scope = control.form ?? root;
      const group = [...scope.querySelectorAll<HTMLInputElement>('input[type="radio"]')].filter(
        (radio) => radio.name === control.name,
      );
      result.push({ control, group });
    } else {
      result.push({ control, group: [control] });
    }
  }
  return result;
}

function usable(control: FormControl, isVisible: (element: Element) => boolean): boolean {
  if (control.disabled) return false;
  if (!(control instanceof HTMLSelectElement) && control.readOnly) return false;
  // File inputs are often hidden behind a styled button; their label or wrapper is what shows.
  if (control instanceof HTMLInputElement && control.type === 'file') return true;
  return isVisible(control);
}

const questionText = (descriptor: ControlDescriptor) =>
  descriptor.texts.map((entry) => entry.text).join(' ');

export function planFill(
  root: ParentNode,
  profile: Profile,
  isVisible: (element: Element) => boolean = () => true,
): FillPlan {
  const items: FillItem[] = [];
  let fillable = 0;
  for (const { control, group } of questions(root)) {
    const descriptor = describeControl(control);
    if (descriptor === null || !usable(control, isVisible) || hasValue(control, group)) continue;
    fillable += 1;
    const match = matchControl(descriptor, profile.country);
    if (match === null) continue;
    const value = fillValue(match.field, profile, questionText(descriptor));
    if (value !== null) items.push({ field: match.field, value, controls: group });
  }
  return { items: splitExperience(items), fillable };
}

/** When a form asks experience as years plus months, the years box gets whole years only. */
function splitExperience(items: FillItem[]): FillItem[] {
  const experience = items.filter((item) => item.field === 'yearsOfExperience');
  if (!experience.some((item) => item.value.kind === 'number' && item.value.unit === 'units')) {
    return items;
  }
  return items.map((item) =>
    item.field === 'yearsOfExperience' ? { ...item, value: wholeYears(item.value) } : item,
  );
}

const MIN_FORM_FIELDS = 3;

/**
 * Whether the page has something worth filling: at least three empty, visible controls that match a
 * profile field for either country. Decides whether the per-site Fill button shows (ADR 0016).
 */
export function looksLikeApplicationForm(
  root: ParentNode,
  isVisible: (element: Element) => boolean = () => true,
): boolean {
  let matched = 0;
  for (const { control, group } of questions(root)) {
    const descriptor = describeControl(control);
    if (descriptor === null || !usable(control, isVisible) || hasValue(control, group)) continue;
    if (matchControl(descriptor, 'IN') !== null || matchControl(descriptor, 'US') !== null)
      matched += 1;
    if (matched >= MIN_FORM_FIELDS) return true;
  }
  return false;
}
