import { JOB_LIMITS } from '@trackfill/shared';

import { elementToText, shortText } from '../html-to-text.ts';
import type { JobField } from '../types.ts';

type ShortField = Exclude<JobField, 'description' | 'url'>;

/**
 * Helpers for site parsers. Boards ship hashed class names (`styles_jd-header-title__rZwM1`), so
 * parsers match the stable part with `[class*="jd-header-title__"]` (see `cls`).
 */

/** A selector for a CSS-module or styled class by its stable part, e.g. `cls('jhc__exp__')`. */
export function cls(part: string): string {
  return `[class*="${part}"]`;
}

/** Single-line text of an element, clamped to the field's limit. */
export function fieldText(
  element: Element | null | undefined,
  field: ShortField,
): string | undefined {
  return shortText(element?.textContent, JOB_LIMITS[field]);
}

/** The text of the first match, as a short field. */
export function textAt(root: ParentNode, selector: string, field: ShortField): string | undefined {
  return fieldText(root.querySelector(selector), field);
}

/** The texts of every match, de-duplicated and joined with commas (several locations, say). */
export function textsAt(root: ParentNode, selector: string, field: ShortField): string | undefined {
  const texts = [...root.querySelectorAll(selector)]
    .map((element) => shortText(element.textContent, JOB_LIMITS[field]))
    .filter((text): text is string => text !== undefined);
  return shortText([...new Set(texts)].join(', '), JOB_LIMITS[field]);
}

/** Multi-line plain text of an element (a description). */
export function blockText(element: Element | null | undefined): string | undefined {
  if (element === null || element === undefined) return undefined;
  const text = elementToText(element);
  return text === '' ? undefined : text;
}

/** Multi-line plain text of the first match. */
export function blockAt(root: ParentNode, selector: string): string | undefined {
  return blockText(root.querySelector(selector));
}

/** The `<dd>` next to the `<dt>` with this label, in a definition list. */
export function definition(root: ParentNode, label: string, field: ShortField): string | undefined {
  const term = [...root.querySelectorAll('dt')].find(
    (dt) => dt.textContent.trim().toLowerCase() === label.toLowerCase(),
  );
  const value = term?.nextElementSibling;
  return value?.tagName === 'DD' ? fieldText(value, field) : undefined;
}
