import { JOB_LIMITS } from '@trackfill/shared';

import { htmlToText, shortText } from './html-to-text.ts';
import { unlessPlaceholder } from './text.ts';
import type { JobFields } from './types.ts';

type JsonObject = Record<string, unknown>;

function isObject(value: unknown): value is JsonObject {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function asArray(value: unknown): unknown[] {
  if (value === undefined || value === null) return [];
  return Array.isArray(value) ? (value as unknown[]) : [value];
}

function isJobPosting(node: JsonObject): boolean {
  return asArray(node['@type']).some((type) => type === 'JobPosting');
}

/** Every object in the JSON-LD tree, including inside `@graph` and arrays. */
function* objects(value: unknown): Generator<JsonObject> {
  if (Array.isArray(value)) {
    for (const item of value as unknown[]) yield* objects(item);
  } else if (isObject(value)) {
    yield value;
    for (const child of Object.values(value)) {
      if (typeof child === 'object' && child !== null) yield* objects(child);
    }
  }
}

function findJobPosting(document: Document): JsonObject | undefined {
  for (const script of document.querySelectorAll('script[type="application/ld+json" i]')) {
    let data: unknown;
    try {
      data = JSON.parse(script.textContent);
    } catch {
      continue; // Broken JSON-LD on one script shouldn't hide another.
    }
    for (const node of objects(data)) if (isJobPosting(node)) return node;
  }
  return undefined;
}

/** Short text from a JSON-LD string, which may carry HTML entities or tags. */
function inline(owner: Document, value: unknown, max: number): string | undefined {
  if (typeof value === 'number') return String(value);
  if (typeof value !== 'string') return undefined;
  return shortText(htmlToText(value, owner, max * 2).replace(/\n+/gu, ' '), max);
}

function nameOf(owner: Document, value: unknown, max: number): string | undefined {
  if (isObject(value)) return inline(owner, value['name'], max);
  return inline(owner, value, max);
}

/** Address parts may be strings or arrays of them (Naukri), and "-" when unknown. */
function addressParts(owner: Document, value: unknown): string[] {
  return asArray(value)
    .map((part) => unlessPlaceholder(nameOf(owner, part, 100)))
    .filter((part): part is string => part !== undefined);
}

function addressText(owner: Document, address: unknown): string | undefined {
  if (!isObject(address)) return unlessPlaceholder(inline(owner, address, JOB_LIMITS.location));
  const parts = ['addressLocality', 'addressRegion', 'addressCountry'].flatMap((key) =>
    addressParts(owner, address[key]),
  );
  return [...new Set(parts)].join(', ') || undefined;
}

function locationText(owner: Document, posting: JsonObject): string | undefined {
  const places = asArray(posting['jobLocation'])
    .map((place) => (isObject(place) ? addressText(owner, place['address']) : undefined))
    .filter((place): place is string => place !== undefined);
  const remote = asArray(posting['jobLocationType']).some((type) => type === 'TELECOMMUTE');
  const all = [...new Set(places), ...(remote ? ['Remote'] : [])];
  return shortText(all.join('; '), JOB_LIMITS.location);
}

const UNITS: Record<string, string> = {
  HOUR: 'an hour',
  DAY: 'a day',
  WEEK: 'a week',
  MONTH: 'a month',
  YEAR: 'a year',
};

function amount(value: unknown, currency: string | undefined): string | undefined {
  const number = typeof value === 'string' ? Number(value) : value;
  if (typeof number !== 'number' || !Number.isFinite(number) || number <= 0) return undefined;
  // Indian grouping (10,00,000) for rupees, international grouping otherwise.
  return new Intl.NumberFormat(currency === 'INR' ? 'en-IN' : 'en-US', {
    maximumFractionDigits: 0,
  }).format(number);
}

function salaryRange(quantity: JsonObject, currency: string | undefined): string | undefined {
  const min = amount(quantity['minValue'], currency);
  const max = amount(quantity['maxValue'], currency);
  if (min !== undefined && max !== undefined && min !== max) return `${min}–${max}`;
  return amount(quantity['value'], currency) ?? min ?? max;
}

function salaryText(posting: JsonObject): string | undefined {
  const salary = posting['baseSalary'];
  if (typeof salary === 'string' || typeof salary === 'number') {
    return shortText(String(salary), JOB_LIMITS.salaryText);
  }
  if (!isObject(salary)) return undefined;
  const currency = typeof salary['currency'] === 'string' ? salary['currency'] : undefined;
  const value = salary['value'];
  const quantity = isObject(value) ? value : { value };
  const range = salaryRange(quantity, currency);
  if (range === undefined) return undefined;
  const unitText = quantity['unitText'];
  const unit = typeof unitText === 'string' ? UNITS[unitText.toUpperCase()] : undefined;
  return shortText(
    [currency, range, unit].filter((part) => part !== undefined).join(' '),
    JOB_LIMITS.salaryText,
  );
}

function experienceText(owner: Document, posting: JsonObject): string | undefined {
  const experience = posting['experienceRequirements'];
  if (!isObject(experience)) return inline(owner, experience, JOB_LIMITS.expText);
  const months = Number(experience['monthsOfExperience']);
  if (Number.isFinite(months) && months > 0) {
    if (months % 12 === 0) return `${String(months / 12)}+ ${months === 12 ? 'year' : 'years'}`;
    return `${String(months)}+ months`;
  }
  return inline(owner, experience['description'], JOB_LIMITS.expText);
}

function postingUrl(posting: JsonObject): string | undefined {
  const url = posting['url'];
  if (typeof url !== 'string') return undefined;
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:' ? parsed.href : undefined;
  } catch {
    return undefined;
  }
}

/** Reads the first schema.org `JobPosting` in the page's JSON-LD, if there is one. */
export function parseJsonLd(document: Document): JobFields | undefined {
  const posting = findJobPosting(document);
  if (posting === undefined) return undefined;
  const description = posting['description'];
  return {
    title: inline(document, posting['title'], JOB_LIMITS.title),
    company: nameOf(document, posting['hiringOrganization'], JOB_LIMITS.company),
    location: locationText(document, posting),
    salaryText: salaryText(posting),
    expText: experienceText(document, posting),
    description:
      typeof description === 'string' ? htmlToText(description, document) || undefined : undefined,
    url: postingUrl(posting),
  };
}
