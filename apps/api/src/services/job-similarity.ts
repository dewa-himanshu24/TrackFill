/**
 * Fuzzy duplicate check (PROMPT.md §3.3): the same company and a very similar title. Used only to
 * warn before saving; the user can still save (your choice in M2 planning).
 */

/** Legal-form words that don't tell companies apart. */
const COMPANY_NOISE = new Set([
  'pvt',
  'private',
  'ltd',
  'limited',
  'inc',
  'incorporated',
  'llc',
  'llp',
  'corp',
  'corporation',
  'co',
  'company',
  'gmbh',
  'plc',
]);
const TITLE_NOISE = new Set(['a', 'an', 'the', 'of', 'for', 'and', 'at', 'in', 'to', 'with']);
const TITLE_SYNONYMS: Record<string, string> = {
  sr: 'senior',
  snr: 'senior',
  jr: 'junior',
  engg: 'engineer',
  eng: 'engineer',
  dev: 'developer',
  mgr: 'manager',
};

function words(text: string): string[] {
  return text
    .normalize('NFKD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .split(/[^\p{L}\p{N}+#]+/u)
    .filter((word) => word !== '');
}

/** "Acme Labs Pvt. Ltd." and "ACME labs" both become "acme labs". */
export function companyKey(company: string): string {
  return words(company)
    .filter((word) => !COMPANY_NOISE.has(word))
    .join(' ');
}

function titleWords(title: string): Set<string> {
  return new Set(
    words(title)
      .filter((word) => !TITLE_NOISE.has(word))
      .map((word) => TITLE_SYNONYMS[word] ?? word),
  );
}

/** Jaccard similarity of the titles' significant words, 0 to 1. */
export function titleSimilarity(a: string, b: string): number {
  const left = titleWords(a);
  const right = titleWords(b);
  if (left.size === 0 || right.size === 0) return 0;
  const shared = [...left].filter((word) => right.has(word)).length;
  return shared / (left.size + right.size - shared);
}

/** Similar enough to warn: "Sr. Backend Engineer" vs "Senior Backend Engineer", not vs "Backend Engineer". */
export const SIMILAR_TITLE_THRESHOLD = 0.8;

export function isSimilarJob(
  candidate: { readonly company: string; readonly title: string },
  query: { readonly company: string; readonly title: string },
): boolean {
  const key = companyKey(query.company);
  return (
    key !== '' &&
    companyKey(candidate.company) === key &&
    titleSimilarity(candidate.title, query.title) >= SIMILAR_TITLE_THRESHOLD
  );
}

/** The company word to search the database by: its longest significant word. */
export function companySearchWord(company: string): string | undefined {
  return companyKey(company)
    .split(' ')
    .reduce<string | undefined>(
      (longest, word) => (word.length > (longest?.length ?? 0) ? word : longest),
      undefined,
    );
}
