import { matchBrowserLocale } from '@/i18n/browserLocale';
import { intlNumberLocale } from '@/lib/format/numberLocale';
import { formatCurrency as formatUiCurrency } from '@/lib/money/display';

export type ValueFormat =
  | 'currency'
  | 'percent'
  | 'multiplier'
  | 'number'
  | 'integer'
  | 'compact'
  | 'text'
  | (string & {});

export type PercentBasis = 'fraction' | 'points';

type FormatOptions = {
  currency?: string;
  locale?: string;
  /** For `percent`: how the value is expressed at the source. When given, no guessing:
   *  a fraction is ×100, points print as-is. Absent = the legacy magnitude heuristic,
   *  which reads a 0.918-point CTR as 91.8%. Declare it. */
  percentBasis?: PercentBasis | null;
};

type MetricDisplayFormatInput = {
  label?: string | null;
  format?: ValueFormat | string | null;
  unit?: string | null;
};

function isConversionCountLabel(label: string): boolean {
  const normalized = label.toLowerCase();
  const namesCountMetric = /\b(conversions?|purchases?)\b/.test(normalized);
  const namesRateMetric =
    /\b(rate|cvr|percentage|percent|pct|ratio)\b/.test(normalized) || normalized.includes('%');
  const namesValueMetric = /\b(value|revenue|roas|cost|cpa|cpc|cpm|cac|per)\b/.test(normalized);

  return namesCountMetric && !namesRateMetric && !namesValueMetric;
}

function isPercentUnit(unit?: string | null): boolean {
  if (!unit) return false;
  const normalized = unit.trim().toLowerCase();
  return normalized === '%' || normalized === 'percent' || normalized === 'percentage';
}

export function resolveMetricDisplayFormat({
  label,
  format,
  unit,
}: MetricDisplayFormatInput): ValueFormat | string | undefined {
  const resolvedFormat = format ?? undefined;
  if (
    label &&
    isConversionCountLabel(label) &&
    (resolvedFormat === 'percent' || isPercentUnit(unit))
  ) {
    return 'number';
  }

  return resolvedFormat;
}

export function formatValue(
  value: string | number,
  format?: ValueFormat | string,
  options?: FormatOptions,
): string {
  const locale = intlNumberLocale(options?.locale ?? 'en-US');

  if (typeof value === 'string' && !format) return value;

  const num = typeof value === 'number' ? value : Number(value);
  if (Number.isNaN(num)) return String(value);

  switch (format) {
    // Money is the product's one rule (M1, `formatMoney` in @continuum/contracts): "$2,889 MXN",
    // "$25.54 USD", two decimals under 100 and none at or above, and the bare figure when the
    // currency is unknown — the spelling the Backend's own prose and the Optimizer print, so one
    // answer never shows the same figure two ways. Never the locale's "MX$", never a guessed
    // "$", never "(currency unknown)".
    case 'currency':
      return formatUiCurrency(num, options?.currency, matchBrowserLocale(locale));

    case 'percent': {
      const basis = options?.percentBasis ?? null;
      const fraction =
        basis === 'fraction'
          ? num
          : basis === 'points'
            ? num / 100
            : num < 1 && num > -1
              ? num
              : num / 100;
      return new Intl.NumberFormat(locale, {
        style: 'percent',
        maximumFractionDigits: basis ? 2 : 1,
      }).format(fraction);
    }

    case 'multiplier':
      return `${new Intl.NumberFormat(locale, { maximumFractionDigits: 1 }).format(num)}x`;

    case 'number':
      return new Intl.NumberFormat(locale, { maximumFractionDigits: 2 }).format(num);

    case 'integer':
      return new Intl.NumberFormat(locale, { maximumFractionDigits: 0 }).format(num);

    case 'compact':
      return new Intl.NumberFormat(locale, {
        notation: 'compact',
        maximumFractionDigits: 1,
      }).format(num);

    case 'text':
      return String(value);

    default:
      return typeof value === 'number'
        ? new Intl.NumberFormat(locale, { maximumFractionDigits: 2 }).format(num)
        : String(value);
  }
}
