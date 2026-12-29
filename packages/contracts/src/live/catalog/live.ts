// Continuum Live catalog — the modules Live absorbs from the Home board and the Optimizer board.
// Owned by lane A. Mappers: Continuum-Backend/App/live/catalog/live/index.ts.
//
// The Home tiles keep the read they already had (the Home read endpoints, or the stored read the
// tile drew from); the Optimizer board's thirteen modules point at the reads its lenses use.

import type { HomeTileId } from '../../home/homeBoard';
import { HOME_READ_PATHS } from '../../home/reads/envelope';
import type { LiveCatalogEntry } from '../catalog';
import { LIVE_AHORA_BASE_TYPES } from '../now/slots';

const PERFORMANCE_PLUS = 'performance_plus';

export const LIVE_HOME_CATALOG: readonly LiveCatalogEntry[] = [
  // --- the eleven Home tiles ---------------------------------------------------------------
  {
    type: 'home-setup',
    product: 'live',
    archetype: 'table',
    title: { es: 'Configuración', en: 'Setup' },
    question: { es: '¿Qué falta conectar?', en: 'What is left to connect?' },
    size: 'M',
    kind: 'read',
    source: { surface: 'mcp', tool: 'integrations_list', action: 'default' },
    params: [],
  },
  {
    type: 'home-health',
    product: 'live',
    archetype: 'table',
    title: { es: 'Salud de la cuenta', en: 'Account health' },
    question: { es: '¿La cuenta está en orden?', en: 'Is the account in order?' },
    size: 'M',
    kind: 'read',
    source: { surface: 'http', endpoint: HOME_READ_PATHS.accountHygiene },
    params: [],
    requires: { integration: 'meta_ads' },
  },
  {
    type: 'home-checklist',
    product: 'live',
    archetype: 'ranked_list',
    title: { es: 'Checklist del cliente', en: 'Client checklist' },
    question: {
      es: '¿Qué cambios tiene que aplicar el cliente?',
      en: 'Which changes does the client have to apply?',
    },
    size: 'L',
    kind: 'read',
    // Each portfolio's pending recommendations, for the portfolios the client applies. An RPC
    // source on purpose: `optimizer_query pending_recs` is the Optimizer's decisions queue, and a
    // call to it must keep placing that, not this checklist.
    source: { surface: 'rpc', endpoint: 'optimizer_get_portfolio_performance' },
    params: ['portfolioId'],
    requires: { plan: PERFORMANCE_PLUS },
  },
  {
    type: 'home-brief',
    product: 'live',
    archetype: 'narrative',
    title: { es: 'Resumen de Jaina', en: 'Jaina brief' },
    question: { es: '¿Qué pasó y qué hago hoy?', en: 'What happened and what do I do today?' },
    size: 'L',
    kind: 'read',
    source: { surface: 'http', endpoint: HOME_READ_PATHS.brief },
    params: ['goalMetric', 'locale'],
  },
  // Listed after home-brief on purpose: `home_manage read tile=brief` is the same read for both (the
  // goal sentence is one sentence of the brief), it matches both by endpoint, and catalog order breaks
  // the tie in the brief's favour (toolIndex.matchToolCall).
  {
    type: 'home-goal',
    product: 'live',
    archetype: 'metric_hero',
    title: { es: 'Meta del mes', en: 'Goal' },
    question: { es: '¿Vamos a llegar a la meta?', en: 'Are we on track for the goal?' },
    size: 'M',
    kind: 'read',
    // The goal sentence of the Home brief: the primary objective so far this period against its
    // target (or the same days of the last period), from the stored account overviews.
    source: { surface: 'http', endpoint: HOME_READ_PATHS.brief },
    params: ['goalMetric', 'locale'],
  },
  {
    type: 'home-opportunities',
    product: 'live',
    archetype: 'ranked_list',
    title: { es: 'Oportunidades', en: 'Opportunities' },
    question: {
      es: '¿Dónde está el dinero que estamos dejando?',
      en: 'Where is the money we are leaving on the table?',
    },
    size: 'L',
    kind: 'read',
    source: { surface: 'http', endpoint: HOME_READ_PATHS.opportunities },
    params: ['goalMetric'],
    requires: { plan: PERFORMANCE_PLUS },
  },
  {
    type: 'home-pacing',
    product: 'live',
    archetype: 'gauge',
    title: { es: 'Ritmo de inversión', en: 'Pacing' },
    question: {
      es: '¿Vamos a gastar el presupuesto a tiempo?',
      en: 'Will we spend the budget on time?',
    },
    size: 'M',
    kind: 'read',
    // The account's overall pace, as the budget-pacing edge states it (spend against the budget
    // the active campaigns have run through so far).
    source: { surface: 'http', endpoint: 'get-budget-pacing' },
    params: ['adAccountId'],
    requires: { integration: 'meta_ads' },
  },
  {
    type: 'home-overnight',
    product: 'live',
    archetype: 'feed',
    title: { es: 'Anoche', en: 'Overnight' },
    question: { es: '¿Qué hizo el Optimizer anoche?', en: 'What did the Optimizer do overnight?' },
    size: 'M',
    kind: 'read',
    source: { surface: 'http', endpoint: HOME_READ_PATHS.overnightLog },
    params: [],
    requires: { plan: PERFORMANCE_PLUS },
  },
  {
    type: 'home-creative',
    product: 'live',
    archetype: 'media_grid',
    title: { es: 'Creativos destacados', en: 'Creative spotlight' },
    question: { es: '¿Qué creativos están ganando?', en: 'Which creatives are winning?' },
    size: 'L',
    kind: 'read',
    source: { surface: 'http', endpoint: HOME_READ_PATHS.creativeSpotlight },
    params: ['window', 'limit'],
    requires: { integration: 'meta_ads' },
  },
  {
    type: 'home-organic-week',
    product: 'live',
    archetype: 'kpi_strip',
    title: { es: 'Semana orgánica', en: 'Organic week' },
    question: {
      es: '¿Cómo le fue a lo orgánico esta semana?',
      en: 'How did organic do this week?',
    },
    size: 'L',
    kind: 'read',
    source: { surface: 'http', endpoint: HOME_READ_PATHS.organicWeek },
    params: ['timeZone', 'weekStart'],
    requires: { integration: 'instagram' },
  },
  {
    type: 'home-market',
    product: 'live',
    archetype: 'feed',
    title: { es: 'Mercado', en: 'Market' },
    question: { es: '¿Qué está moviendo la competencia?', en: 'What are competitors doing?' },
    size: 'M',
    kind: 'read',
    // The lifecycle feed of the brand's latest stored awareness report: competitor ad launches,
    // pauses, variants and copy changes.
    source: { surface: 'http', endpoint: '/api/competitor-ad-spy/awareness' },
    params: [],
  },

  // --- the Optimizer board's thirteen modules ----------------------------------------------
  {
    type: 'opt-result',
    product: 'performance',
    archetype: 'metric_hero',
    title: { es: 'Resultado', en: 'Result' },
    question: {
      es: '¿Cuántos resultados y a qué costo?',
      en: 'How many results, and at what cost?',
    },
    size: 'L',
    kind: 'read',
    source: { surface: 'rpc', endpoint: 'optimizer_get_account_platform_metrics' },
    params: ['adAccountId', 'window'],
    requires: { plan: PERFORMANCE_PLUS },
  },
  {
    type: 'opt-decisions',
    product: 'performance',
    archetype: 'ranked_list',
    title: { es: 'Decisiones', en: 'Decisions' },
    question: { es: '¿Qué tengo que aprobar?', en: 'What do I need to approve?' },
    size: 'L',
    kind: 'read',
    source: { surface: 'mcp', tool: 'optimizer_query', action: 'pending_recs' },
    params: ['portfolioId', 'adAccountId'],
    requires: { plan: PERFORMANCE_PLUS },
  },
  {
    type: 'opt-portfolios',
    product: 'performance',
    archetype: 'table',
    title: { es: 'Portafolios', en: 'Portfolios' },
    question: {
      es: '¿Cómo van los portafolios del Optimizer?',
      en: 'How are the Optimizer portfolios doing?',
    },
    size: 'L',
    kind: 'read',
    source: { surface: 'mcp', tool: 'optimizer_query', action: 'portfolios' },
    params: ['adAccountId'],
    requires: { plan: PERFORMANCE_PLUS },
  },
  {
    type: 'opt-google-mix',
    product: 'performance',
    archetype: 'breakdown',
    title: { es: 'Mezcla de campañas (Google)', en: 'Campaign mix (Google)' },
    question: {
      es: '¿En qué tipos de campaña se va el gasto de Google?',
      en: 'Which Google campaign types take the spend?',
    },
    size: 'M',
    kind: 'read',
    source: { surface: 'http', endpoint: 'paid-media-reporting/metrics' },
    params: ['adAccountId', 'window', 'range', 'since', 'until'],
    requires: { plan: PERFORMANCE_PLUS, integration: 'google_ads' },
  },
  {
    type: 'opt-google-auction',
    product: 'performance',
    archetype: 'table',
    title: { es: 'Subasta (Google)', en: 'Auction (Google)' },
    question: {
      es: '¿Cuánta impresión estamos perdiendo en la subasta?',
      en: 'How much impression share are we losing in the auction?',
    },
    size: 'L',
    kind: 'read',
    source: { surface: 'http', endpoint: 'paid-media-reporting/metrics' },
    params: ['adAccountId', 'window', 'range', 'since', 'until'],
    requires: { plan: PERFORMANCE_PLUS, integration: 'google_ads' },
  },
  {
    type: 'opt-google-terms',
    product: 'performance',
    archetype: 'ranked_list',
    title: { es: 'Términos de búsqueda (Google)', en: 'Search terms (Google)' },
    question: {
      es: '¿Qué búsquedas gastan sin convertir?',
      en: 'Which searches spend without converting?',
    },
    size: 'M',
    kind: 'read',
    source: { surface: 'mcp', tool: 'analytics_query', action: 'top_search_terms' },
    params: ['adAccountId'],
    requires: { plan: PERFORMANCE_PLUS, integration: 'google_ads' },
  },
  {
    type: 'opt-google-quality',
    product: 'performance',
    archetype: 'table',
    title: { es: 'Nivel de calidad (Google)', en: 'Quality score (Google)' },
    question: {
      es: '¿Qué palabras clave tienen baja calidad?',
      en: 'Which keywords have a low quality score?',
    },
    size: 'M',
    kind: 'read',
    source: { surface: 'mcp', tool: 'analytics_query', action: 'keyword_quality' },
    params: ['adAccountId'],
    requires: { plan: PERFORMANCE_PLUS, integration: 'google_ads' },
  },
  {
    type: 'opt-google-pmax',
    product: 'performance',
    archetype: 'kpi_strip',
    title: { es: 'Performance Max (Google)', en: 'Performance Max (Google)' },
    question: {
      es: '¿Cómo rinde Performance Max por canal?',
      en: 'How does Performance Max perform by channel?',
    },
    size: 'M',
    kind: 'read',
    source: { surface: 'http', endpoint: 'paid-media-reporting/metrics' },
    params: ['adAccountId'],
    requires: { plan: PERFORMANCE_PLUS, integration: 'google_ads' },
  },
  {
    type: 'opt-google-signal',
    product: 'performance',
    archetype: 'gauge',
    title: { es: 'Señal de conversión (Google)', en: 'Conversion signal (Google)' },
    question: {
      es: '¿Hay suficientes conversiones para optimizar?',
      en: 'Are there enough conversions to optimize on?',
    },
    size: 'S',
    kind: 'read',
    source: { surface: 'http', endpoint: 'paid-media-reporting/metrics' },
    params: ['adAccountId'],
    requires: { plan: PERFORMANCE_PLUS, integration: 'google_ads' },
  },
  {
    type: 'opt-meta-branches',
    product: 'performance',
    archetype: 'comparison',
    title: { es: 'Ramas de campaña (Meta)', en: 'Campaign branches (Meta)' },
    question: {
      es: '¿Qué rama de campañas rinde mejor?',
      en: 'Which campaign branch performs best?',
    },
    size: 'L',
    kind: 'read',
    source: { surface: 'mcp', tool: 'analytics_query', action: 'top_campaigns' },
    params: ['adAccountId', 'window'],
    requires: { plan: PERFORMANCE_PLUS, integration: 'meta_ads' },
  },
  {
    type: 'opt-meta-headroom',
    product: 'performance',
    archetype: 'ranked_list',
    title: { es: 'Margen para escalar (Meta)', en: 'Headroom (Meta)' },
    question: {
      es: '¿Qué conjuntos aguantan más presupuesto?',
      en: 'Which ad sets can take more budget?',
    },
    size: 'M',
    kind: 'read',
    source: { surface: 'mcp', tool: 'analytics_query', action: 'top_adsets' },
    params: ['adAccountId', 'window'],
    requires: { plan: PERFORMANCE_PLUS, integration: 'meta_ads' },
  },
  {
    type: 'opt-meta-events',
    product: 'performance',
    archetype: 'table',
    title: { es: 'Eventos de conversión (Meta)', en: 'Conversion events (Meta)' },
    question: {
      es: '¿Qué eventos optimizan las campañas y cuántos llegan?',
      en: 'Which events do campaigns optimize for, and how many arrive?',
    },
    size: 'M',
    kind: 'read',
    source: { surface: 'mcp', tool: 'analytics_query', action: 'list' },
    params: ['adAccountId', 'window'],
    requires: { plan: PERFORMANCE_PLUS, integration: 'meta_ads' },
  },
  {
    type: 'opt-meta-structure',
    product: 'performance',
    archetype: 'table',
    title: { es: 'Estructura de la cuenta (Meta)', en: 'Account structure (Meta)' },
    question: {
      es: '¿La estructura de la cuenta ayuda o estorba?',
      en: 'Does the account structure help or hurt?',
    },
    size: 'L',
    kind: 'read',
    source: { surface: 'mcp', tool: 'paid_manage', action: 'hierarchy' },
    params: ['adAccountId'],
    requires: { plan: PERFORMANCE_PLUS, integration: 'meta_ads' },
  },
  // --- a funnel from a real read --------------------------------------------------------------
  {
    type: 'paid-meta-funnel',
    product: 'performance',
    archetype: 'funnel',
    title: { es: 'Embudo de Meta', en: 'Meta funnel' },
    question: {
      es: '¿Dónde se pierde la gente entre ver el anuncio y dejar un resultado?',
      en: 'Where do people drop between seeing the ad and leaving a result?',
    },
    size: 'L',
    kind: 'read',
    source: { surface: 'mcp', tool: 'analytics_query', action: 'overview' },
    params: ['adAccountId', 'range'],
    requires: { integration: 'meta_ads' },
  },
  {
    type: 'watchman-paid-alert',
    product: 'watchman',
    archetype: 'alert',
    title: { es: 'Alerta de Scout', en: 'Scout alert' },
    question: { es: '¿Qué regla de Scout se disparó?', en: 'Which Scout rule fired?' },
    size: 'M',
    kind: 'alert',
    source: { surface: 'http', endpoint: '/api/live/watchman/alerts' },
    params: ['ruleId'],
    requires: { plan: PERFORMANCE_PLUS },
  },
];

/** The Live type each Home tile became. */
export const LIVE_HOME_TILE_TYPES: Record<HomeTileId, string> = {
  goals: 'home-goal',
  setup: 'home-setup',
  health: 'home-health',
  checklist: 'home-checklist',
  brief: 'home-brief',
  opps: 'home-opportunities',
  pacing: 'home-pacing',
  autopilot: 'home-overnight',
  creative: 'home-creative',
  organic: 'home-organic-week',
  market: 'home-market',
};

/**
 * What Now's shared base is seeded with and kept whole with, in order: Ahora's modules (owner pick
 * B, adaptive order 2026-12-29; ../now/slots.ts LIVE_AHORA_SLOTS). Each one has a Backend mapper
 * over a read that already exists; a seed that answers it lacks an account or the plan leaves the
 * canvas (no upsell on Ahora), and Ahora orders the rest by what is happening (../now/rank.ts).
 * Was the seven Home tiles; «Oportunidades» and «Salud de la cuenta» are no longer seeded.
 */
export const LIVE_DEFAULT_NOW_TYPES: readonly string[] = LIVE_AHORA_BASE_TYPES;
