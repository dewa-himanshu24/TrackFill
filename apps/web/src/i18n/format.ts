/** Locale-aware formatting; uses the browser's locale. */
const dateFormat = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' });
const dateTimeFormat = new Intl.DateTimeFormat(undefined, {
  dateStyle: 'medium',
  timeStyle: 'short',
});
const relativeFormat = new Intl.RelativeTimeFormat(undefined, { numeric: 'auto' });

const DAY_MS = 24 * 60 * 60 * 1000;

export function formatDate(iso: string): string {
  return dateFormat.format(new Date(iso));
}

export function formatDateTime(iso: string): string {
  return dateTimeFormat.format(new Date(iso));
}

/** "today", "yesterday", "3 days ago", then a date after a month. */
export function formatRelativeDay(iso: string, now = new Date()): string {
  const days = Math.round((startOfDay(new Date(iso)) - startOfDay(now)) / DAY_MS);
  return Math.abs(days) > 30 ? formatDate(iso) : relativeFormat.format(days, 'day');
}

function startOfDay(date: Date): number {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
}

/** An amount in minor units (paise, cents) in its currency, e.g. ₹249 or $9. */
export function formatMoney(money: { amountMinor: string; currency: string }): string {
  const amount = Number(money.amountMinor) / 100;
  return new Intl.NumberFormat(undefined, {
    style: 'currency',
    currency: money.currency,
    maximumFractionDigits: Number.isInteger(amount) ? 0 : 2,
  }).format(amount);
}

/** A calendar date (YYYY-MM-DD) as the user reads it, without shifting it across time zones. */
export function formatLocalDate(date: string): string {
  const [year = 1970, month = 1, day = 1] = date.split('-').map(Number);
  return dateFormat.format(new Date(year, month - 1, day));
}
