/**
 * Chooses which option of a select or radio group answers a profile value: by wording first
 * ("Decline to answer", "Yes"), then by numeric range ("3-5 years", "15-30 days", "10+ LPA").
 */
import { containsPhrase, normalizeLabel } from './normalize.ts';

export interface OptionText {
  readonly text: string;
  readonly value: string;
}

/** Index of the first option that says one of `answers` (in order of preference), or -1. */
export function optionByAnswer(options: readonly OptionText[], answers: readonly string[]): number {
  const labels = options.map(
    (option) => normalizeLabel(option.text) || normalizeLabel(option.value),
  );
  for (const answer of answers) {
    const exact = labels.indexOf(answer);
    if (exact !== -1) return exact;
    const partial = labels.findIndex((label) => containsPhrase(label, answer));
    if (partial !== -1) return partial;
  }
  return -1;
}

export type RangeUnit = 'years' | 'days' | 'lakhs' | 'units';

const UNIT_FACTORS: readonly [RegExp, Partial<Record<RangeUnit, number>>][] = [
  [/\bmonths?\b/u, { days: 30, years: 1 / 12 }],
  [/\bweeks?\b/u, { days: 7 }],
  [/\byears?\b|\byrs?\b/u, { days: 365 }],
  [/\bcr(?:ores?)?\b/u, { lakhs: 100 }],
  [/\dk\b/u, { units: 1000 }],
];

function factorFor(text: string, unit: RangeUnit): number {
  for (const [pattern, factors] of UNIT_FACTORS) {
    const factor = factors[unit];
    if (factor !== undefined && pattern.test(text)) return factor;
  }
  return 1;
}

/** The range an option covers, in `unit`, or null if it names no number. */
export function optionRange(raw: string, unit: RangeUnit): readonly [number, number] | null {
  const text = raw.toLowerCase().replaceAll(',', '');
  if (/\bimmediate(?:ly)?\b|\bfresher\b|\bno experience\b/u.test(text)) return [0, 0];
  const numbers = [...text.matchAll(/\d+(?:\.\d+)?/gu)].map((match) => Number(match[0]));
  const first = numbers[0];
  if (first === undefined) return null;
  const factor = factorFor(text, unit);
  const [low, high] = [first * factor, (numbers[1] ?? first) * factor];
  if (/\+|\bmore than\b|\babove\b|\bover\b|\bor more\b/u.test(text))
    return [low, Number.POSITIVE_INFINITY];
  if (/\bless than\b|\bbelow\b|\bunder\b|\bup ?to\b|\bwithin\b/u.test(text)) return [0, high];
  return [Math.min(low, high), Math.max(low, high)];
}

/** Index of the narrowest option whose range contains `value`, or -1. */
export function optionByNumber(
  options: readonly OptionText[],
  value: number,
  unit: RangeUnit,
): number {
  let best = -1;
  let bestWidth = Number.POSITIVE_INFINITY;
  options.forEach((option, index) => {
    const range = optionRange(option.text, unit);
    if (range === null || value < range[0] || value > range[1]) return;
    const width = range[1] - range[0];
    if (best === -1 || width < bestWidth) {
      best = index;
      bestWidth = width;
    }
  });
  return best;
}
