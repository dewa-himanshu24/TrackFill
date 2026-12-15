/**
 * Fills one frame's form from the profile (ADR 0016). Values go in through the native setter, then
 * `input` and `change` fire, so React and Angular see them. It never clicks a button and never
 * submits; it skips fields that already have a value; every field it fills is outlined.
 */
import {
  type FillField,
  type FillItem,
  type FillValue,
  type FormControl,
  normalizeLabel,
  optionByAnswer,
  optionByNumber,
  type OptionText,
  planFill,
} from '@trackfill/parsers';
import type { Profile } from '@trackfill/shared';

export interface FillPayload {
  readonly profile: Profile;
  /** The résumé as base64, when the profile has one. */
  readonly resume: { readonly fileName: string; readonly base64: string } | null;
}

export interface FrameReport {
  readonly filled: number;
  readonly fillable: number;
  readonly fields: readonly FillField[];
  /** Origins of frames inside this one, which may need their own permission. */
  readonly frameOrigins: readonly string[];
}

export const FILLED_ATTRIBUTE = 'data-trackfill-filled';

function setNativeValue(control: FormControl, value: string): void {
  // The prototype's setter, not the element's own: React replaces the element's to track changes,
  // and only a value set underneath it is reported by the input event.
  Reflect.set(Object.getPrototypeOf(control) as object, 'value', value, control);
  control.dispatchEvent(new Event('input', { bubbles: true }));
  control.dispatchEvent(new Event('change', { bubbles: true }));
}

function highlight(control: FormControl, field: FillField): void {
  control.setAttribute(FILLED_ATTRIBUTE, field);
  control.style.outline = '2px solid #0f766e';
  control.style.outlineOffset = '2px';
}

/** The option to choose for a value: by wording, or by numeric range. */
function chooseOption(options: readonly OptionText[], value: FillValue): number {
  if (value.kind === 'choice') return optionByAnswer(options, value.answers);
  if (value.kind === 'number') {
    const byRange = optionByNumber(options, value.value, value.unit);
    return byRange === -1 ? optionByAnswer(options, [normalizeLabel(value.text)]) : byRange;
  }
  if (value.kind === 'text') return optionByAnswer(options, [normalizeLabel(value.text)]);
  return -1;
}

function fillSelect(select: HTMLSelectElement, value: FillValue): boolean {
  const options = [...select.options].map((option) => ({ text: option.text, value: option.value }));
  const index = chooseOption(options, value);
  const option = options[index];
  if (option === undefined) return false;
  setNativeValue(select, option.value);
  return true;
}

function radioLabel(radio: HTMLInputElement): string {
  return radio.labels?.[0]?.textContent ?? radio.getAttribute('aria-label') ?? radio.value;
}

function fillRadios(
  radios: readonly HTMLInputElement[],
  value: FillValue,
): HTMLInputElement | null {
  const options = radios.map((radio) => ({ text: radioLabel(radio), value: radio.value }));
  const radio = radios[chooseOption(options, value)];
  if (radio === undefined) return null;
  // A click is how a person picks a radio, and how frameworks hear about it. Not a button.
  radio.click();
  if (!radio.checked) radio.checked = true;
  return radio;
}

function fillFile(input: HTMLInputElement, resume: FillPayload['resume']): boolean {
  if (resume === null) return false;
  const bytes = Uint8Array.from(atob(resume.base64), (char) => char.charCodeAt(0));
  const transfer = new DataTransfer();
  transfer.items.add(new File([bytes], resume.fileName, { type: 'application/pdf' }));
  input.files = transfer.files;
  input.dispatchEvent(new Event('input', { bubbles: true }));
  input.dispatchEvent(new Event('change', { bubbles: true }));
  return true;
}

function textOf(value: FillValue): string | null {
  return value.kind === 'file' ? null : value.text;
}

function fillCheckbox(checkbox: HTMLInputElement, value: FillValue): boolean {
  // Only a yes is ticked; a no leaves the box as it is.
  if (value.kind !== 'choice' || value.checked !== true) return false;
  checkbox.click();
  return true;
}

/** Radios, files and checkboxes; undefined for inputs that take text. */
function applyInput(
  input: HTMLInputElement,
  item: FillItem,
  resume: FillPayload['resume'],
): FormControl | null | undefined {
  if (input.type === 'radio') return fillRadios(item.controls as HTMLInputElement[], item.value);
  if (input.type === 'file') return fillFile(input, resume) ? input : null;
  if (input.type === 'checkbox') return fillCheckbox(input, item.value) ? input : null;
  return undefined;
}

/** Applies one planned item; returns the control it filled, or null. */
function apply(item: FillItem, resume: FillPayload['resume']): FormControl | null {
  const [control] = item.controls;
  if (control === undefined) return null;
  if (control instanceof HTMLSelectElement) return fillSelect(control, item.value) ? control : null;
  if (control instanceof HTMLInputElement) {
    const handled = applyInput(control, item, resume);
    if (handled !== undefined) return handled;
  }
  const text = textOf(item.value);
  if (text === null) return null;
  setNativeValue(control, text);
  return control;
}

export function isVisible(element: Element): boolean {
  if (element.getClientRects().length === 0) return false;
  const style = getComputedStyle(element);
  return style.visibility !== 'hidden' && style.display !== 'none';
}

function childFrameOrigins(document: Document): string[] {
  const own = document.location.origin;
  const origins = new Set<string>();
  for (const frame of document.querySelectorAll('iframe[src]')) {
    try {
      const origin = new URL(frame.getAttribute('src') ?? '', document.baseURI).origin;
      if (origin !== own && origin.startsWith('http')) origins.add(origin);
    } catch {
      // A src that isn't a URL can't hold a form we could reach.
    }
  }
  return [...origins];
}

export function fillDocument(
  document: Document,
  payload: FillPayload,
  visible: (element: Element) => boolean = isVisible,
): FrameReport {
  const plan = planFill(document, payload.profile, visible);
  const fields: FillField[] = [];
  for (const item of plan.items) {
    const control = apply(item, payload.resume);
    if (control === null) continue;
    highlight(control, item.field);
    fields.push(item.field);
  }
  return {
    filled: fields.length,
    fillable: plan.fillable,
    fields,
    frameOrigins: childFrameOrigins(document),
  };
}
