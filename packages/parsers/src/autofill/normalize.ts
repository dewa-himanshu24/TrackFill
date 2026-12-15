/** Normalizes label text and attribute values so they compare with the synonyms dictionary. */

const NOISE = /\b(?:required|optional|mandatory|please|enter|your|select|choose)\b/gu;

/**
 * Lower case, words only, keeping "₹" (it says an amount is in rupees). `splitCamelCase` is for attribute values (`firstName` → "first name"),
 * not for labels, where it would split brand names such as "LinkedIn" and "GitHub".
 */
export function normalizeLabel(
  value: string | null | undefined,
  options: { readonly splitCamelCase?: boolean } = {},
): string {
  if (value === null || value === undefined) return '';
  const words =
    options.splitCamelCase === true ? value.replace(/([a-z])([A-Z])/gu, '$1 $2') : value;
  return words
    .toLowerCase()
    .replace(/['’]s\b/gu, '')
    .replace(/['’]/gu, '')
    .replace(/[^\p{L}\p{N}₹]+/gu, ' ')
    .replace(NOISE, ' ')
    .replace(/\s+/gu, ' ')
    .trim();
}

/** Whether `phrase` appears in `text` as whole words. Both must be normalized. */
export function containsPhrase(text: string, phrase: string): boolean {
  if (phrase === '') return false;
  return ` ${text} `.includes(` ${phrase} `);
}
