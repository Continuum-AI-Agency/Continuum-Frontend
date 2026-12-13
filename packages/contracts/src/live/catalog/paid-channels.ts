// Continuum Live catalog — paid channels beyond Meta and Google (stage 5, "todo Continuum dentro de
// Live"): LinkedIn Ads, TikTok Ads, OpenAI Ads, and the spend share across every platform a read
// exists for.
//
// Mappers: Continuum-Backend/App/live/catalog/paid-channels/ (one per `type`, same read as the
// source names):
//
//   LinkedIn  analytics_query platform=linkedin surface=paid (the paid-media-reporting edge, the
//             read analytics_linkedin_ads_performance makes). Windows 7/14/30 days or a calendar
//             since/until, like the Meta and Google reads.
//   TikTok    the paid-media-metrics edge, scope tiktok_snapshots — the read Jaina's TikTok tools
//             make (get_tiktok_ads_overview…). It holds 3-, 7- and 14-day windows only, so these
//             entries offer exactly those; a prior period exists for 3 and 7 days, never invented
//             for 14.
//   OpenAI    the OpenAI Advertiser API through the Backend's /paid/openai routes (the client the
//             campaign canvas and Jaina's get_openai_ads_* tools use). Its insights carry
//             impressions and clicks per day; spend is left out until its unit (micros or
//             currency) is documented, and there is no conversion data to price a result.
//   Share     paid-spend-share-all-platforms sums each connected platform's own overview read for
//             one window (Meta, Google Ads, LinkedIn; TikTok on 7 and 14 days) — never a mix of
//             currencies.

import type { LiveCatalogEntry, LiveLocalized, LiveSwitchableRange } from '../catalog';
import type { LiveSource } from '../envelope';

const PLAN = 'performance_plus';
const LINKEDIN = 'linkedin_ads';
const TIKTOK = 'tiktok_ads';
const OPENAI = 'openai_ads';

const t = (es: string, en: string): LiveLocalized => ({ es, en });

const aq = (action: string): LiveSource => ({ surface: 'mcp', tool: 'analytics_query', action });
const TIKTOK_READ: LiveSource = { surface: 'http', endpoint: 'paid-media-metrics' };
const OPENAI_ACCOUNT: LiveSource = { surface: 'http', endpoint: '/paid/openai/account' };
const OPENAI_CAMPAIGNS: LiveSource = { surface: 'http', endpoint: '/paid/openai/campaigns' };
const OPENAI_INSIGHTS: LiveSource = { surface: 'http', endpoint: '/paid/openai/insights' };

/** LinkedIn reads a preset or a calendar window, like the other analytics_query paid reads. */
const LINKEDIN_WINDOW = ['range', 'since', 'until'];
/** The TikTok snapshot's own windows: nothing longer exists in the read. */
const TIKTOK_WINDOWS: LiveSwitchableRange[] = ['last_3d', 'last_7d', 'last_14d'];

type Input = Omit<LiveCatalogEntry, 'product' | 'requires' | 'kind'> & {
  integration?: string;
  kind?: LiveCatalogEntry['kind'];
};

/** Every module also takes `locale` (es | en): the language its labels are written in. */
const entry = ({ integration, kind, params, ...rest }: Input): LiveCatalogEntry => ({
  ...rest,
  params: [...params, 'locale'],
  product: 'performance',
  kind: kind ?? 'read',
  requires: integration ? { plan: PLAN, integration } : { plan: PLAN },
});

// --- LinkedIn Ads ----------------------------------------------------------------------------

const LINKEDIN_ENTRIES: LiveCatalogEntry[] = [
  entry({
    type: 'paid-linkedin-account-kpis',
    archetype: 'kpi_strip',
    title: t(
      'LinkedIn Ads: inversión, clics, CTR, CPC y CPA, últimos 30 días',
      'LinkedIn Ads: spend, clicks, CTR, CPC and CPA, last 30 days',
    ),
    question: t(
      '¿Cuánto gastó la cuenta de LinkedIn Ads, qué consiguió y cómo cambió frente al periodo anterior?',
      'What did the LinkedIn Ads account spend and get, and how did it change against the period before?',
    ),
    size: 'L',
    source: aq('overview'),
    params: ['adAccountId', ...LINKEDIN_WINDOW],
    integration: LINKEDIN,
    keywords: ['linkedin', 'b2b', 'sponsored content', 'contenido patrocinado'],
  }),
  entry({
    type: 'paid-linkedin-period-compare',
    archetype: 'comparison',
    title: t(
      'LinkedIn Ads: inversión, clics y conversiones, este periodo vs el anterior',
      'LinkedIn Ads: spend, clicks and conversions, this period vs the previous one',
    ),
    question: t(
      '¿Mejoró LinkedIn Ads frente al periodo anterior?',
      'Did LinkedIn Ads improve on the previous period?',
    ),
    size: 'M',
    source: aq('overview'),
    params: ['adAccountId', ...LINKEDIN_WINDOW],
    integration: LINKEDIN,
  }),
  entry({
    type: 'paid-linkedin-spend-trend',
    archetype: 'timeseries',
    title: t(
      'LinkedIn Ads: inversión por día, últimos 30 días',
      'LinkedIn Ads: spend by day, last 30 days',
    ),
    question: t(
      '¿Cuánto gastó LinkedIn Ads cada día?',
      'How much did LinkedIn Ads spend each day?',
    ),
    size: 'L',
    source: aq('overview'),
    params: ['adAccountId', ...LINKEDIN_WINDOW],
    integration: LINKEDIN,
  }),
  entry({
    type: 'paid-linkedin-cpa-trend',
    archetype: 'timeseries',
    title: t(
      'LinkedIn Ads: costo por conversión por día, últimos 30 días',
      'LinkedIn Ads: cost per conversion by day, last 30 days',
    ),
    question: t(
      '¿Cómo se movió el costo por conversión de LinkedIn Ads día a día?',
      'How did LinkedIn Ads cost per conversion move day by day?',
    ),
    size: 'L',
    source: aq('overview'),
    params: ['adAccountId', ...LINKEDIN_WINDOW],
    integration: LINKEDIN,
    keywords: ['cpa', 'costo por resultado', 'cost per result'],
  }),
  entry({
    type: 'paid-linkedin-top-campaigns',
    archetype: 'ranked_list',
    title: t(
      'LinkedIn Ads: campañas por inversión, últimos 30 días',
      'LinkedIn Ads: campaigns by spend, last 30 days',
    ),
    question: t(
      '¿Qué campañas de LinkedIn Ads lideran en este KPI?',
      'Which LinkedIn Ads campaigns lead on this KPI?',
    ),
    size: 'M',
    source: aq('top_campaigns'),
    params: ['adAccountId', ...LINKEDIN_WINDOW, 'kpi', 'direction', 'topN'],
    integration: LINKEDIN,
  }),
  entry({
    type: 'paid-linkedin-top-creatives',
    archetype: 'ranked_list',
    title: t(
      'LinkedIn Ads: creatividades por inversión, últimos 30 días',
      'LinkedIn Ads: creatives by spend, last 30 days',
    ),
    question: t(
      '¿Qué anuncios de LinkedIn Ads lideran en este KPI?',
      'Which LinkedIn Ads creatives lead on this KPI?',
    ),
    size: 'M',
    source: aq('top_ads'),
    params: ['adAccountId', ...LINKEDIN_WINDOW, 'kpi', 'direction', 'topN', 'campaignId'],
    integration: LINKEDIN,
  }),
];

// --- TikTok Ads ------------------------------------------------------------------------------

const TIKTOK_ENTRIES: LiveCatalogEntry[] = [
  entry({
    type: 'paid-tiktok-account-kpis',
    archetype: 'kpi_strip',
    title: t(
      'TikTok Ads: inversión, resultados, CTR, CPC y costo por resultado, últimos 7 días',
      'TikTok Ads: spend, results, CTR, CPC and cost per result, last 7 days',
    ),
    question: t(
      '¿Cuánto gastó la cuenta de TikTok Ads, qué consiguió y cómo cambió frente al periodo anterior?',
      'What did the TikTok Ads account spend and get, and how did it change against the period before?',
    ),
    size: 'L',
    source: TIKTOK_READ,
    params: ['advertiserId', 'range'],
    windows: TIKTOK_WINDOWS,
    integration: TIKTOK,
  }),
  entry({
    type: 'paid-tiktok-period-compare',
    archetype: 'comparison',
    title: t(
      'TikTok Ads: inversión, resultados y costo por resultado, últimos 7 días vs los 7 anteriores',
      'TikTok Ads: spend, results and cost per result, last 7 days vs the 7 before',
    ),
    question: t(
      '¿Mejoró TikTok Ads frente al periodo anterior?',
      'Did TikTok Ads improve on the previous period?',
    ),
    size: 'M',
    source: TIKTOK_READ,
    params: ['advertiserId', 'range'],
    windows: ['last_3d', 'last_7d'],
    integration: TIKTOK,
  }),
  entry({
    type: 'paid-tiktok-spend-trend',
    archetype: 'timeseries',
    title: t(
      'TikTok Ads: inversión por día, últimos 14 días',
      'TikTok Ads: spend by day, last 14 days',
    ),
    question: t('¿Cuánto gastó TikTok Ads cada día?', 'How much did TikTok Ads spend each day?'),
    size: 'L',
    source: TIKTOK_READ,
    params: ['advertiserId', 'range'],
    windows: TIKTOK_WINDOWS,
    integration: TIKTOK,
  }),
  entry({
    type: 'paid-tiktok-cpa-trend',
    archetype: 'timeseries',
    title: t(
      'TikTok Ads: costo por resultado por día, últimos 14 días',
      'TikTok Ads: cost per result by day, last 14 days',
    ),
    question: t(
      '¿Cómo se movió el costo por resultado de TikTok Ads día a día?',
      'How did TikTok Ads cost per result move day by day?',
    ),
    size: 'L',
    source: TIKTOK_READ,
    params: ['advertiserId', 'range'],
    windows: TIKTOK_WINDOWS,
    integration: TIKTOK,
    keywords: ['cpa'],
  }),
  entry({
    type: 'paid-tiktok-top-campaigns',
    archetype: 'ranked_list',
    title: t(
      'TikTok Ads: campañas por inversión, últimos 7 días',
      'TikTok Ads: campaigns by spend, last 7 days',
    ),
    question: t(
      '¿Qué campañas de TikTok Ads lideran en este KPI?',
      'Which TikTok Ads campaigns lead on this KPI?',
    ),
    size: 'M',
    source: TIKTOK_READ,
    params: ['advertiserId', 'range', 'kpi', 'topN'],
    windows: TIKTOK_WINDOWS,
    integration: TIKTOK,
  }),
  entry({
    type: 'paid-tiktok-campaign-status',
    archetype: 'breakdown',
    title: t(
      'TikTok Ads: campañas por estado de entrega, hoy',
      'TikTok Ads: campaigns by delivery status, today',
    ),
    question: t(
      '¿Cuántas campañas de TikTok Ads están entregando, pausadas o con problemas?',
      'How many TikTok Ads campaigns are delivering, paused or in trouble?',
    ),
    size: 'M',
    source: TIKTOK_READ,
    params: ['advertiserId'],
    integration: TIKTOK,
  }),
];

// --- OpenAI Ads ------------------------------------------------------------------------------

const OPENAI_ENTRIES: LiveCatalogEntry[] = [
  entry({
    type: 'paid-openai-account-review',
    archetype: 'alert',
    title: t(
      'OpenAI Ads: revisión de marca de la cuenta, hoy',
      'OpenAI Ads: account brand review, today',
    ),
    question: t(
      '¿Puede la cuenta de OpenAI Ads publicar anuncios, o la revisión de marca lo impide?',
      'Can the OpenAI Ads account serve ads, or does its brand review block it?',
    ),
    size: 'S',
    kind: 'alert',
    source: OPENAI_ACCOUNT,
    params: ['adAccountId'],
    integration: OPENAI,
    keywords: ['chatgpt ads', 'anuncios en chatgpt'],
  }),
  entry({
    type: 'paid-openai-campaign-status',
    archetype: 'breakdown',
    title: t('OpenAI Ads: campañas por estado, hoy', 'OpenAI Ads: campaigns by status, today'),
    question: t(
      '¿Cuántas campañas de OpenAI Ads están activas, pausadas o archivadas?',
      'How many OpenAI Ads campaigns are active, paused or archived?',
    ),
    size: 'M',
    source: OPENAI_CAMPAIGNS,
    params: ['adAccountId'],
    integration: OPENAI,
  }),
  entry({
    type: 'paid-openai-campaigns',
    archetype: 'table',
    title: t(
      'OpenAI Ads: campañas con estado, objetivo y presupuesto total, hoy',
      'OpenAI Ads: campaigns with status, goal and lifetime budget, today',
    ),
    question: t(
      '¿Qué campañas de OpenAI Ads existen, con qué objetivo y cuánto presupuesto?',
      'Which OpenAI Ads campaigns exist, with what goal and how much budget?',
    ),
    size: 'L',
    source: OPENAI_CAMPAIGNS,
    params: ['adAccountId'],
    integration: OPENAI,
  }),
  entry({
    type: 'paid-openai-delivery-kpis',
    archetype: 'kpi_strip',
    title: t(
      'OpenAI Ads: impresiones, clics y CTR de la cuenta, últimos 30 días',
      'OpenAI Ads: account impressions, clicks and CTR, last 30 days',
    ),
    question: t(
      '¿Cuánto entregó la cuenta de OpenAI Ads y cuántos clics trajo?',
      'How much did the OpenAI Ads account deliver, and how many clicks did it bring?',
    ),
    size: 'L',
    source: OPENAI_INSIGHTS,
    params: ['adAccountId', 'range'],
    integration: OPENAI,
  }),
  entry({
    type: 'paid-openai-clicks-trend',
    archetype: 'timeseries',
    title: t(
      'OpenAI Ads: clics por día de la cuenta, últimos 30 días',
      'OpenAI Ads: account clicks by day, last 30 days',
    ),
    question: t(
      '¿Cuántos clics trajo OpenAI Ads cada día?',
      'How many clicks did OpenAI Ads bring each day?',
    ),
    size: 'L',
    source: OPENAI_INSIGHTS,
    params: ['adAccountId', 'range', 'metric'],
    integration: OPENAI,
  }),
];

// --- Across platforms ------------------------------------------------------------------------

const SHARE_ENTRIES: LiveCatalogEntry[] = [
  entry({
    type: 'paid-spend-share-all-platforms',
    archetype: 'breakdown',
    title: t(
      'Inversión por plataforma (Meta, Google, LinkedIn, TikTok), últimos 30 días',
      'Spend by platform (Meta, Google, LinkedIn, TikTok), last 30 days',
    ),
    question: t(
      '¿Cómo se reparte la inversión entre todas las plataformas pagadas conectadas?',
      'How is spend split across every connected paid platform?',
    ),
    size: 'M',
    source: aq('overview'),
    params: ['range'],
    keywords: ['reparto', 'share', 'mix de medios', 'media mix', 'todas las plataformas'],
  }),
];

export const LIVE_PAID_CHANNELS_CATALOG: readonly LiveCatalogEntry[] = [
  ...LINKEDIN_ENTRIES,
  ...TIKTOK_ENTRIES,
  ...OPENAI_ENTRIES,
  ...SHARE_ENTRIES,
];
