/** The browser's IANA time zone, or undefined if it can't tell. */
export function browserTimeZone(): string | undefined {
  const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  return zone === '' ? undefined : zone;
}

/**
 * Zones for the picker. Some engines list old names (Asia/Calcutta) and not the current ones
 * (Asia/Kolkata), so the user's own zone is always added.
 */
export function timeZoneOptions(current: string): string[] {
  const zones = new Set(Intl.supportedValuesOf('timeZone'));
  zones.add(current);
  return [...zones].sort((a, b) => a.localeCompare(b));
}
