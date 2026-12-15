/**
 * Reads what a form control is called: its label, ARIA name, placeholder, name and id, the question
 * a radio group asks, and nearby text. Pure DOM reads; nothing is changed.
 */
import { normalizeLabel } from './normalize.ts';

export type ControlKind =
  'text' | 'number' | 'textarea' | 'select' | 'radio' | 'checkbox' | 'file' | 'date';

export type TextSource = 'label' | 'question' | 'aria' | 'placeholder' | 'attribute' | 'nearby';

export interface ControlDescriptor {
  readonly kind: ControlKind;
  readonly autocomplete: readonly string[];
  readonly texts: readonly { readonly source: TextSource; readonly text: string }[];
}

const SKIPPED_TYPES = new Set([
  'hidden',
  'submit',
  'button',
  'reset',
  'image',
  'password',
  'search',
  'range',
  'color',
]);
const NEARBY_LIMIT = 160;

const TAG_KINDS: Readonly<Record<string, ControlKind>> = { textarea: 'textarea', select: 'select' };
const INPUT_KINDS: Readonly<Record<string, ControlKind>> = {
  number: 'number',
  radio: 'radio',
  checkbox: 'checkbox',
  file: 'file',
  date: 'date',
  month: 'date',
};

function controlKind(element: Element): ControlKind | null {
  const tag = element.tagName.toLowerCase();
  if (tag !== 'input') return TAG_KINDS[tag] ?? null;
  const type = (element.getAttribute('type') ?? '').toLowerCase();
  if (SKIPPED_TYPES.has(type)) return null;
  // A custom dropdown's search box (react-select, intl-tel-input's country search): typing into
  // it only filters the list and chooses nothing, so it is neither filled nor counted.
  if (element.getAttribute('role') === 'combobox') return null;
  return INPUT_KINDS[type] ?? 'text';
}

const textOf = (element: Element | null | undefined) =>
  element === null || element === undefined ? '' : element.textContent.trim();

const ROW_DEPTH = 12;
const LETTER = /\p{L}/u;

/** A label that could be the question: has words (not just "₹"), and isn't the control's own. */
function questionLabel(label: Element, element: Element): boolean {
  return !label.contains(element) && LETTER.test(label.textContent);
}

/**
 * A label that sits beside the control's wrapper rather than around it or pointing at it
 * (`div.row > label + div > … > input`, as Zoho Recruit renders). Walking up, the first ancestor
 * holding a question label is the question's row, if that label is its only one and points at
 * nothing else.
 */
function rowLabel(element: Element): Element | null {
  let row = element.parentElement;
  for (let depth = 0; depth < ROW_DEPTH && row !== null; depth += 1) {
    const labels = [...row.querySelectorAll('label')].filter((label) =>
      questionLabel(label, element),
    );
    if (labels.length > 1) return null;
    const [label] = labels;
    if (label !== undefined) return label.hasAttribute('for') ? null : label;
    row = row.parentElement;
  }
  return null;
}

function labelText(element: Element): string {
  const document = element.ownerDocument;
  const id = element.getAttribute('id');
  const byFor =
    id === null || id === '' ? null : document.querySelector(`label[for="${CSS.escape(id)}"]`);
  // The first that says something: a checkbox's own label may be an empty styling wrapper.
  return (
    [byFor, element.closest('label'), rowLabel(element)]
      .map(textOf)
      .find((text) => LETTER.test(text)) ?? ''
  );
}

function ariaText(element: Element): string {
  const ids = element.getAttribute('aria-labelledby')?.split(/\s+/u) ?? [];
  const labelled = ids.map((id) => textOf(element.ownerDocument.getElementById(id))).join(' ');
  return `${labelled} ${element.getAttribute('aria-label') ?? ''}`.trim();
}

/** The question a radio or checkbox group asks: its fieldset legend or radiogroup's name. */
function questionText(element: Element): string {
  const group = element.closest('fieldset, [role="radiogroup"], [role="group"]');
  if (group === null) return '';
  const legend = group.querySelector(':scope > legend');
  return legend === null ? ariaText(group) : textOf(legend);
}

/** The closest text before the control, looking up a few levels; for forms without labels. */
function nearbyText(element: Element): string {
  let current: Element | null = element;
  for (let depth = 0; depth < 3 && current !== null; depth += 1) {
    let sibling = current.previousElementSibling;
    while (sibling !== null) {
      const text = textOf(sibling);
      if (text !== '' && sibling.querySelector('input, select, textarea') === null) {
        return text.slice(0, NEARBY_LIMIT);
      }
      sibling = sibling.previousElementSibling;
    }
    current = current.parentElement;
  }
  return '';
}

function autocompleteTokens(element: Element): string[] {
  return (element.getAttribute('autocomplete') ?? '')
    .toLowerCase()
    .split(/\s+/u)
    .filter(
      (token) => token !== '' && token !== 'on' && token !== 'off' && !token.startsWith('section-'),
    );
}

const SEARCH_WORD = /^search\b/u;
const OWN_TEXT: readonly TextSource[] = ['label', 'aria', 'placeholder'];

/** The site's own search box ("Search for a job title"): not a question, so not counted. */
function isSiteSearch(texts: readonly { source: TextSource; text: string }[]): boolean {
  return texts.some((entry) => OWN_TEXT.includes(entry.source) && SEARCH_WORD.test(entry.text));
}

/** Every text that might say what the control asks, with where it came from. */
function rawTexts(element: Element, kind: ControlKind): [TextSource, string][] {
  // A radio's own label is an answer ("Yes"); the question is its group's. A checkbox's label is
  // its question ("I am willing to relocate"), and it may sit in a group too.
  const radio = kind === 'radio';
  const grouped = radio || kind === 'checkbox';
  return [
    ['label', radio ? '' : labelText(element)],
    ['question', grouped ? questionText(element) : ''],
    ['aria', ariaText(element)],
    ['placeholder', element.getAttribute('placeholder') ?? ''],
    ['attribute', element.getAttribute('name') ?? ''],
    ['attribute', element.getAttribute('id') ?? ''],
    [
      'nearby',
      nearbyText(grouped ? (element.closest('fieldset, [role="radiogroup"]') ?? element) : element),
    ],
  ];
}

export function describeControl(element: Element): ControlDescriptor | null {
  const kind = controlKind(element);
  if (kind === null) return null;
  const raw = rawTexts(element, kind);
  const texts = raw
    .map(([source, text]) => ({
      source,
      text: normalizeLabel(text, { splitCamelCase: source === 'attribute' }),
    }))
    .filter((entry) => entry.text !== '');
  if (isSiteSearch(texts)) return null;
  return { kind, autocomplete: autocompleteTokens(element), texts };
}
