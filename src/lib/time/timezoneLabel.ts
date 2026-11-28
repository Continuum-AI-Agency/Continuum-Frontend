/**
 * A zone as a person reads it, in their own language: 'hora estándar de Colombia · Bogota' for
 * America/Bogota under `es`. A non-technical client cannot be expected to recognise the IANA id;
 * the city stays because many zones share one name (every US East city is "Eastern Time").
 */
export function timezoneLabel(timeZone: string, locale: string): string {
  // UTC has no generic name ('GMT+00:00') and no city; its long name is the readable one.
  if (timeZone === 'UTC' || timeZone === 'Etc/UTC') {
    try {
      return (
        new Intl.DateTimeFormat(locale, { timeZone, timeZoneName: 'long' })
          .formatToParts(new Date())
          .find((part) => part.type === 'timeZoneName')?.value ?? 'UTC'
      );
    } catch {
      return 'UTC';
    }
  }
  const city = timeZone.split('/').pop()?.replaceAll('_', ' ') ?? timeZone;
  try {
    const name = new Intl.DateTimeFormat(locale, { timeZone, timeZoneName: 'longGeneric' })
      .formatToParts(new Date())
      .find((part) => part.type === 'timeZoneName')?.value;
    return name ? `${name} · ${city}` : timeZone;
  } catch {
    return timeZone;
  }
}
