/** "Mar 4, 2026" in the reader's locale; undefined when the value is missing or not a date. */
export function formatShortDate(value: string | undefined, locale: string): string | undefined {
  if (!value) return undefined;
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return undefined;
  return parsed.toLocaleDateString(locale, { month: 'short', day: 'numeric', year: 'numeric' });
}
