// Continuum Live V3 — lane network: F42 Benchmarks de la red. HTTP shapes and payloads for this lane (owned by the lane).
//
// "La cuenta comparada en forma anónima con otras del mismo rubro y país: una banda p25–p75 detrás
// de la métrica propia; solo si hay un mínimo de 5 cuentas en el grupo."
//
// Privacy rules every shape here is built to keep (the Backend aggregate enforces them, and every
// answer is parsed against these strict schemas before it leaves, so an extra key is refused):
//   - k-anonymity: a band exists only when at least LIVE_NETWORK_MIN_GROUP other accounts of the
//     same rubro and country have the figure for the same platform, window (and result kind and
//     currency, for money figures). Below that the metric is refused with its reason, and the
//     reason never says how many accounts there are;
//   - no brand id, name or single-account value of anyone else ever leaves the Backend: only p25,
//     p50, p75 (rounded to two significant figures) and the group size as a bucket ('5+', '10+'…);
//   - agency only: the band is read by operators and admins of the brand, never by a viewer; the
//     catalog entry is a `context` entry, which liveIsClientSafe keeps out of the client view, the
//     client snapshot, the presentation and the pulse, whatever the module's visibility says;
//     every answer carries `agencyOnly: true` and the notice that says so until legal signs off.
//
// The rubro is the agency's explicit choice (public.live_network_profiles, written by the Backend
// only); setting it is what joins a brand to the network. The country is the one the brand's local
// dates read for (public.live_brand_settings, else its timezone).

import { z } from 'zod';
import { PlatformIdSchema } from '../paid/platform';
import type { GaugeData } from './archetypes';
import type { LiveLocale, LiveLocalized } from './catalog';
import { liveCountrySchema } from './events';
import { liveBrandCountrySourceSchema } from './replay';

/** Every path the lane mounts under /api/live. */
export const LIVE_NETWORK_HTTP_PATHS = {
  /** GET ?brandId=&window=&platform=&locale= → LiveNetworkBenchmarksResponse */
  benchmarks: '/api/live/network/benchmarks',
  /** PUT LiveNetworkIndustryRequest → LiveNetworkSegmentResponse */
  industry: '/api/live/network/industry',
} as const;

/** The catalog type of the module that draws one metric's band behind the brand's own figure. */
export const LIVE_NETWORK_BENCHMARK_TYPE = 'network-benchmark';

/** k: the fewest OTHER accounts a band is drawn from. */
export const LIVE_NETWORK_MIN_GROUP = 5;

/** The smallest sample a single account's figure counts with (a CTR over 40 impressions is noise). */
export const LIVE_NETWORK_MIN_SAMPLE = { impressions: 1_000, results: 5 } as const;

// --- rubro ---------------------------------------------------------------------------------------

/** The rubros a brand can be filed under. Closed: a group only forms when two brands chose the same word. */
export const liveNetworkIndustrySchema = z.enum([
  'fitness',
  'health',
  'beauty',
  'fashion',
  'food',
  'restaurants',
  'education',
  'real_estate',
  'automotive',
  'finance',
  'travel',
  'retail',
  'home',
  'technology',
  'services',
  'entertainment',
  'pets',
]);
export type LiveNetworkIndustry = z.infer<typeof liveNetworkIndustrySchema>;
export const LIVE_NETWORK_INDUSTRIES: readonly LiveNetworkIndustry[] =
  liveNetworkIndustrySchema.options;

const t = (es: string, en: string): LiveLocalized => ({ es, en });

export const LIVE_NETWORK_INDUSTRY_LABELS: Record<LiveNetworkIndustry, LiveLocalized> = {
  fitness: t('Gimnasios y fitness', 'Gyms and fitness'),
  health: t('Salud y clínicas', 'Health and clinics'),
  beauty: t('Belleza y cuidado personal', 'Beauty and personal care'),
  fashion: t('Moda y accesorios', 'Fashion and accessories'),
  food: t('Alimentos y bebidas', 'Food and beverage'),
  restaurants: t('Restaurantes', 'Restaurants'),
  education: t('Educación', 'Education'),
  real_estate: t('Bienes raíces', 'Real estate'),
  automotive: t('Automotriz', 'Automotive'),
  finance: t('Finanzas y seguros', 'Finance and insurance'),
  travel: t('Turismo y hotelería', 'Travel and hospitality'),
  retail: t('Retail y e-commerce', 'Retail and e-commerce'),
  home: t('Hogar y decoración', 'Home and decor'),
  technology: t('Tecnología y software', 'Technology and software'),
  services: t('Servicios profesionales', 'Professional services'),
  entertainment: t('Entretenimiento y eventos', 'Entertainment and events'),
  pets: t('Mascotas', 'Pets'),
};

const COUNTRY_LABELS: Record<z.infer<typeof liveCountrySchema>, LiveLocalized> = {
  MX: t('México', 'Mexico'),
  CO: t('Colombia', 'Colombia'),
  AR: t('Argentina', 'Argentina'),
};

// --- metrics -------------------------------------------------------------------------------------

/** Cost per result (CPL when the result is a lead), click-through rate, cost per thousand impressions. */
export const liveNetworkMetricSchema = z.enum(['cpa', 'ctr', 'cpm']);
export type LiveNetworkMetric = z.infer<typeof liveNetworkMetricSchema>;
export const LIVE_NETWORK_METRICS: readonly LiveNetworkMetric[] = liveNetworkMetricSchema.options;

/** The Optimizer's own windows (optimizer_get_portfolio_metrics); d3 is too short to compare. */
export const liveNetworkWindowSchema = z.enum(['d7', 'd14']);
export type LiveNetworkWindow = z.infer<typeof liveNetworkWindowSchema>;
export const LIVE_NETWORK_DEFAULT_WINDOW: LiveNetworkWindow = 'd14';

/** The group size, never exact. */
export const liveNetworkGroupSchema = z.enum(['5+', '10+', '25+', '50+']);
export type LiveNetworkGroup = z.infer<typeof liveNetworkGroupSchema>;

/** The bucket a group of `n` accounts reads as; null below k (no band is drawn). */
export function liveNetworkGroupBucket(n: number): LiveNetworkGroup | null {
  if (!Number.isFinite(n) || n < LIVE_NETWORK_MIN_GROUP) return null;
  if (n >= 50) return '50+';
  if (n >= 25) return '25+';
  if (n >= 10) return '10+';
  return '5+';
}

export const liveNetworkRefusalCodeSchema = z.enum([
  /** The brand has no rubro: nobody chose one, so it is in no group. */
  'no_industry',
  /** The brand's country is not known (no setting, a timezone outside MX/CO/AR). */
  'no_country',
  /** The brand has no figure for this metric in the window (nothing to put the band behind). */
  'no_own_data',
  /** Fewer than k other accounts of the rubro and country have the figure. */
  'group_too_small',
  /** public.live_network_profiles is not applied yet. */
  'not_deployed',
]);
export type LiveNetworkRefusalCode = z.infer<typeof liveNetworkRefusalCodeSchema>;

export const liveNetworkBandSchema = z
  .object({ p25: z.number(), p50: z.number(), p75: z.number() })
  .strict()
  .refine((band) => band.p25 <= band.p50 && band.p50 <= band.p75, {
    message: 'p25 ≤ p50 ≤ p75',
  });
export type LiveNetworkBand = z.infer<typeof liveNetworkBandSchema>;

export const liveNetworkPositionSchema = z.enum(['below', 'within', 'above']);
export type LiveNetworkPosition = z.infer<typeof liveNetworkPositionSchema>;

/** One metric: the brand's own figure, and the band behind it or the reason there is none. */
export const liveNetworkMetricBenchmarkSchema = z
  .object({
    metric: liveNetworkMetricSchema,
    /** The platform the figure is read on; null when the brand reads nothing on any platform. */
    platform: PlatformIdSchema.nullable(),
    /** The result the cost is per (leads, conversations…), for `cpa`; null otherwise. */
    resultKind: z.string().min(1).nullable(),
    /** `percent` is 0–100 (CTR); `currency` carries `currency`. */
    unit: z.enum(['currency', 'percent']),
    currency: z.string().length(3).nullable(),
    /** The brand's own figure in the window; null when it has none. */
    own: z.number().nonnegative().nullable(),
    status: z.enum(['band', 'refused']),
    band: liveNetworkBandSchema.nullable(),
    group: liveNetworkGroupSchema.nullable(),
    /** Where the own figure sits against p25–p75 (null without a band or an own figure). */
    position: liveNetworkPositionSchema.nullable(),
    refusal: z
      .object({ code: liveNetworkRefusalCodeSchema, message: z.string().min(1) })
      .strict()
      .nullable(),
  })
  .strict()
  .superRefine((row, ctx) => {
    const banded = row.status === 'band';
    if (banded !== (row.band !== null) || banded !== (row.group !== null)) {
      ctx.addIssue({ code: 'custom', message: 'a band comes with its group, and only a band' });
    }
    if (banded === (row.refusal !== null)) {
      ctx.addIssue({
        code: 'custom',
        message: 'a metric is either banded or refused with a reason',
      });
    }
    if (row.unit === 'currency' && row.status === 'band' && row.currency === null) {
      ctx.addIssue({ code: 'custom', message: 'a money band names its currency' });
    }
    if (row.position !== null && (row.band === null || row.own === null)) {
      ctx.addIssue({ code: 'custom', message: 'a position needs a band and an own figure' });
    }
  });
export type LiveNetworkMetricBenchmark = z.infer<typeof liveNetworkMetricBenchmarkSchema>;

export const liveNetworkSegmentSchema = z
  .object({
    industry: liveNetworkIndustrySchema.nullable(),
    country: liveCountrySchema.nullable(),
    countrySource: liveBrandCountrySourceSchema,
  })
  .strict();
export type LiveNetworkSegment = z.infer<typeof liveNetworkSegmentSchema>;

/** GET LIVE_NETWORK_HTTP_PATHS.benchmarks */
export const liveNetworkBenchmarksQuerySchema = z.object({
  brandId: z.string().uuid(),
  window: liveNetworkWindowSchema.optional(),
  platform: PlatformIdSchema.optional(),
  locale: z.enum(['es', 'en']).optional(),
});
export type LiveNetworkBenchmarksQuery = z.infer<typeof liveNetworkBenchmarksQuerySchema>;

export const liveNetworkBenchmarksResponseSchema = z
  .object({
    /** Always true: the band is the agency's, never the client's (until legal signs off). */
    agencyOnly: z.literal(true),
    notice: z.string().min(1),
    segment: liveNetworkSegmentSchema,
    window: liveNetworkWindowSchema,
    /** The last day the brand's own figures cover; null when it has none. */
    asOf: z.string().date().nullable(),
    metrics: z.array(liveNetworkMetricBenchmarkSchema),
  })
  .strict();
export type LiveNetworkBenchmarksResponse = z.infer<typeof liveNetworkBenchmarksResponseSchema>;

/** PUT LIVE_NETWORK_HTTP_PATHS.industry: files the brand under a rubro (null takes it out). */
export const liveNetworkIndustryRequestSchema = z.object({
  brandId: z.string().uuid(),
  industry: liveNetworkIndustrySchema.nullable(),
});
export type LiveNetworkIndustryRequest = z.infer<typeof liveNetworkIndustryRequestSchema>;

export const liveNetworkSegmentResponseSchema = z
  .object({ segment: liveNetworkSegmentSchema })
  .strict();
export type LiveNetworkSegmentResponse = z.infer<typeof liveNetworkSegmentResponseSchema>;

// --- words ---------------------------------------------------------------------------------------

/** What every answer and every module says first. */
export function liveNetworkNotice(locale: LiveLocale): string {
  return locale === 'es'
    ? 'Solo vista de agencia: no aparece en la vista del cliente ni en sus snapshots hasta que legal lo apruebe.'
    : 'Agency view only: it stays out of the client view and client snapshots until legal signs off.';
}

const METRIC_LABELS: Record<LiveNetworkMetric, LiveLocalized> = {
  cpa: t('Costo por resultado', 'Cost per result'),
  ctr: t('CTR', 'CTR'),
  cpm: t('CPM', 'CPM'),
};

const KIND_LABELS: Record<string, LiveLocalized> = {
  leads: t('lead', 'lead'),
  conversations: t('conversación', 'conversation'),
  purchases: t('compra', 'purchase'),
  sales: t('venta', 'sale'),
};

const PLATFORM_LABELS: Record<z.infer<typeof PlatformIdSchema>, string> = {
  meta: 'Meta',
  google_ads: 'Google Ads',
  tiktok_ads: 'TikTok Ads',
};

/** "Costo por lead · Meta", "CTR · Google Ads". */
export function liveNetworkMetricLabel(
  row: Pick<LiveNetworkMetricBenchmark, 'metric' | 'resultKind' | 'platform'>,
  locale: LiveLocale,
): string {
  const kind = row.resultKind ? KIND_LABELS[row.resultKind]?.[locale] : undefined;
  const base =
    row.metric === 'cpa' && kind
      ? locale === 'es'
        ? `Costo por ${kind}`
        : `Cost per ${kind}`
      : METRIC_LABELS[row.metric][locale];
  return row.platform ? `${base} · ${PLATFORM_LABELS[row.platform]}` : base;
}

/** "Gimnasios y fitness, México" — the group the band is drawn from (the brand's own segment). */
export function liveNetworkSegmentLabel(segment: LiveNetworkSegment, locale: LiveLocale): string {
  const industry = segment.industry ? LIVE_NETWORK_INDUSTRY_LABELS[segment.industry][locale] : null;
  const country = segment.country ? COUNTRY_LABELS[segment.country][locale] : null;
  return [industry, country].filter(Boolean).join(', ');
}

/** Lower is better for costs; higher is better for CTR. */
export const liveNetworkLowerIsBetter = (metric: LiveNetworkMetric): boolean => metric !== 'ctr';

const formatNumber = (value: number, row: LiveNetworkMetricBenchmark, locale: LiveLocale) => {
  const text = new Intl.NumberFormat(locale === 'es' ? 'es-MX' : 'en-US', {
    maximumFractionDigits: value < 10 ? 2 : 0,
  }).format(value);
  if (row.unit === 'percent') return `${text}%`;
  return row.currency ? `${text} ${row.currency}` : text;
};

/** One sentence: where the brand sits against the band, from the band's own figures. */
export function liveNetworkReading(
  row: LiveNetworkMetricBenchmark,
  segment: LiveNetworkSegment,
  locale: LiveLocale,
): string {
  const es = locale === 'es';
  if (row.status === 'refused' || !row.band || !row.group) return row.refusal?.message ?? '';
  const range = `${formatNumber(row.band.p25, row, locale)}–${formatNumber(row.band.p75, row, locale)}`;
  const who = liveNetworkSegmentLabel(segment, locale);
  const group = es ? `${row.group} cuentas de ${who}` : `${row.group} accounts in ${who}`;
  if (row.own === null || row.position === null) {
    return es
      ? `La mitad central de ${group}: ${range}.`
      : `The middle half of ${group}: ${range}.`;
  }
  const better =
    row.position === 'within'
      ? null
      : (row.position === 'below') === liveNetworkLowerIsBetter(row.metric);
  if (es) {
    const where =
      row.position === 'within'
        ? 'dentro de la mitad central'
        : row.position === 'below'
          ? 'por debajo de la mitad central'
          : 'por encima de la mitad central';
    const verdict =
      better === null ? '' : better ? ' (mejor que la mayoría)' : ' (peor que la mayoría)';
    return `Tu cifra está ${where}${verdict} de ${group}: ${range}.`;
  }
  const where =
    row.position === 'within'
      ? 'inside the middle half'
      : row.position === 'below'
        ? 'below the middle half'
        : 'above the middle half';
  const verdict = better === null ? '' : better ? ' (better than most)' : ' (worse than most)';
  return `Your figure is ${where}${verdict} of ${group}: ${range}.`;
}

/**
 * The gauge a banded metric draws as (archetype `gauge`): the own figure on a scale that holds the
 * band and the figure, the p25–p75 band under the arc, the reading and the agency-only notice as the
 * verdict. Null for a refused metric (the module answers `missing` with the refusal instead).
 */
export function liveNetworkGauge(
  row: LiveNetworkMetricBenchmark,
  segment: LiveNetworkSegment,
  locale: LiveLocale,
): GaugeData | null {
  if (row.status !== 'band' || !row.band) return null;
  const { p25, p75 } = row.band;
  const own = row.own;
  const low = Math.min(p25, own ?? p25);
  const high = Math.max(p75, own ?? p75);
  const pad = (high - low || Math.abs(high) || 1) * 0.25;
  const min = Math.max(0, low - pad);
  const max = high + pad;
  return {
    figure: {
      label: liveNetworkMetricLabel(row, locale),
      value: own,
      unit: row.unit,
      ...(row.unit === 'currency' && row.currency ? { currency: row.currency } : {}),
      ...(own === null
        ? {
            note:
              locale === 'es'
                ? 'Sin cifra propia en la ventana.'
                : 'No figure of your own in the window.',
          }
        : {}),
    },
    min,
    max,
    bands: [{ from: p25, to: p75, tone: 'info' }],
    verdict: `${liveNetworkReading(row, segment, locale)} ${liveNetworkNotice(locale)}`,
  };
}
