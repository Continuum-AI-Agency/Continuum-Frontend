// Timezone helpers shared by Brand Settings, the Continuum Report dialog and
// Jaina chat requests: the browser's zone, the validity test every saved zone
// passes, and the list the timezone picker offers.

const FALLBACK_TIMEZONES = [
  'UTC',
  'America/New_York',
  'America/Chicago',
  'America/Denver',
  'America/Los_Angeles',
  'Europe/London',
  'Europe/Paris',
  'Europe/Berlin',
  'Asia/Tokyo',
  'Asia/Singapore',
  'Australia/Sydney',
];

export function browserTimezone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  } catch {
    return 'UTC';
  }
}

/** True for any zone the runtime can format in — the same test every reader of it applies. */
export function isValidTimezone(timeZone: string): boolean {
  if (!timeZone) return false;
  try {
    new Intl.DateTimeFormat('en-US', { timeZone });
    return true;
  } catch {
    return false;
  }
}

let cachedTimezones: string[] | null = null;

export function listTimezones(): string[] {
  if (cachedTimezones) return cachedTimezones;
  const zones =
    typeof Intl.supportedValuesOf === 'function'
      ? Intl.supportedValuesOf('timeZone')
      : FALLBACK_TIMEZONES;
  // V8 lists no UTC at all, so a brand or schedule that genuinely runs on it could not be picked.
  cachedTimezones = zones.includes('UTC') ? zones : ['UTC', ...zones];
  return cachedTimezones;
}
