import type { UiLocale } from '@/i18n/config';
import { formatDecimal } from './decimal';

/** A whole figure with the locale's grouping: 12,345 in English, 12.345 in Spanish. */
export function formatNumber(value: number, locale: UiLocale = 'en'): string {
  return new Intl.NumberFormat(locale).format(value);
}

/** A value that is already a percentage (12.5, not 0.125), to two places. */
export function formatPercent(value: number, locale: UiLocale = 'en'): string {
  return `${formatDecimal(value, 2, locale)}%`;
}
