// "hace 4 min" / "4 min ago": how long ago a panel last changed, in the bar's short form. Under a
// minute reads as now ("ahora" / "now"). Null for an unreadable date.

const UNITS: ReadonlyArray<[Intl.RelativeTimeFormatUnit, number]> = [
  ['year', 365 * 24 * 3600],
  ['month', 30 * 24 * 3600],
  ['week', 7 * 24 * 3600],
  ['day', 24 * 3600],
  ['hour', 3600],
  ['minute', 60],
];

export function relativeTimeShort(
  iso: string,
  locale: string,
  now: Date = new Date(),
): string | null {
  const then = new Date(iso);
  if (Number.isNaN(then.getTime())) return null;
  const seconds = Math.round((then.getTime() - now.getTime()) / 1000);
  const format = new Intl.RelativeTimeFormat(locale, { numeric: 'auto', style: 'short' });
  for (const [unit, size] of UNITS) {
    if (Math.abs(seconds) >= size) {
      return format.format(Math.trunc(seconds / size), unit).replace(/\.(?=\s|$)/g, '');
    }
  }
  return format.format(0, 'second');
}
