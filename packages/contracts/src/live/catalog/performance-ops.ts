// Continuum Live catalog — lane F2 (performance operations). Owned by that lane.
//
// The modules an operator works with day to day: who and what is spending (campaign / ad set /
// ad rankings and tables, the account structure), who is reached (audience lists and Meta
// breakdowns by age, gender, region, device and placement), Google Ads search reads, the
// creative reads the Optimizer stores (win rates, standing, angles, audience proposals, creative
// jobs), the async diagnostics (creative retention, cross-platform totals), the brand's
// controls (spend guardrails, Meta automated rules, naming schema, rule approvals, the paid write
// log), and the executable forms that prepare a real write (drafts born PAUSED, budgets, status,
// audiences, conversions, Google budget/status/keywords).
//
// Every entry's mapper is Continuum-Backend/App/live/catalog/performance-ops/index.ts, and every
// mapper calls the SAME MCP tool handler (or the same RPC the web app calls) named in `source`.
// Reads that have no backing surface yet are listed in that folder's needsRead.ts, not here.
//
// Executable field keys are dotted paths inside the tool's input (for paid_manage: inside
// `params`, e.g. `changes.daily_budget`); `mode` and `confirm_token` are the executor's to set.

import type {
  LiveCatalogEntry,
  LiveExecField,
  LiveExecutableSpec,
  LiveLocalized,
} from '../catalog';

const PLAN = 'performance_plus';
const META = 'meta_ads';
const GOOGLE = 'google_ads';

type ReadInput = Omit<LiveCatalogEntry, 'product' | 'requires' | 'kind' | 'source'> & {
  kind?: LiveCatalogEntry['kind'];
  integration?: string;
  source: LiveCatalogEntry['source'];
};

/** Every module also takes `locale` (es | en): the language its labels are written in. */
const withLocale = (params: string[]): string[] => [...params, 'locale'];

/**
 * An analytics_query read takes a calendar window as well as a preset: `since`/`until`
 * (YYYY-MM-DD, inclusive) beside `range`, so a module reads exactly the days an answer states
 * (Jaina, 2026-12-09: a module on "last 7 days" beside prose about Monday to Sunday read as a
 * contradiction). A `range` chip still wins when a person switches the window on the canvas.
 */
const withCalendarWindow = (params: string[], source: LiveCatalogEntry['source']): string[] =>
  source.tool === 'analytics_query' && params.includes('range') && !params.includes('since')
    ? params.flatMap((param) => (param === 'range' ? ['range', 'since', 'until'] : [param]))
    : params;

const entry = ({ integration, kind, params, ...rest }: ReadInput): LiveCatalogEntry => ({
  ...rest,
  params: withLocale(withCalendarWindow(params, rest.source)),
  product: 'performance',
  kind: kind ?? 'read',
  requires: integration ? { plan: PLAN, integration } : { plan: PLAN },
});

const mcp = (tool: string, action?: string): LiveCatalogEntry['source'] =>
  action ? { surface: 'mcp', tool, action } : { surface: 'mcp', tool };
const rpc = (fn: string): LiveCatalogEntry['source'] => ({ surface: 'rpc', tool: fn });

const t = (es: string, en: string): LiveLocalized => ({ es, en });

const RANK_PARAMS = ['adAccountId', 'kpi', 'direction', 'range', 'topN'];
const META_LIST_PARAMS = ['adAccountId', 'range', 'campaignId', 'adsetId'];
const BREAKDOWN_PARAMS = ['adAccountId', 'range', 'level', 'objectId'];
const GOOGLE_PARAMS = ['customerId', 'kpi', 'direction', 'range', 'topN'];

// --- executable field vocabulary ------------------------------------------------------------

const field = (
  key: string,
  label: LiveLocalized,
  kind: LiveExecField['kind'],
  required: boolean,
  extra: Partial<Omit<LiveExecField, 'key' | 'label' | 'kind' | 'required'>> = {},
): LiveExecField => ({ key, label, kind, required, ...extra });

const opt = (value: string, es: string, en: string) => ({ value, label: t(es, en) });

const META_OBJECTIVES = [
  opt('OUTCOME_AWARENESS', 'Reconocimiento', 'Awareness'),
  opt('OUTCOME_TRAFFIC', 'Tráfico', 'Traffic'),
  opt('OUTCOME_ENGAGEMENT', 'Interacción', 'Engagement'),
  opt('OUTCOME_LEADS', 'Clientes potenciales', 'Leads'),
  opt('OUTCOME_APP_PROMOTION', 'Promoción de app', 'App promotion'),
  opt('OUTCOME_SALES', 'Ventas', 'Sales'),
];

const OPTIMIZATION_GOALS = [
  opt('CONVERSATIONS', 'Conversaciones', 'Conversations'),
  opt('LEAD_GENERATION', 'Clientes potenciales', 'Leads'),
  opt('OFFSITE_CONVERSIONS', 'Conversiones', 'Conversions'),
  opt('LINK_CLICKS', 'Clics en el enlace', 'Link clicks'),
  opt('LANDING_PAGE_VIEWS', 'Visitas a la página', 'Landing page views'),
  opt('REACH', 'Alcance', 'Reach'),
  opt('THRUPLAY', 'ThruPlay', 'ThruPlay'),
  opt('POST_ENGAGEMENT', 'Interacción', 'Post engagement'),
];

/** Where an ad set sends people (paid_manage create_adset `destination.type`). */
const AD_SET_DESTINATIONS = [
  opt('WHATSAPP', 'WhatsApp', 'WhatsApp'),
  opt('MESSENGER', 'Messenger', 'Messenger'),
  opt('INSTAGRAM_DIRECT', 'Instagram Direct', 'Instagram Direct'),
  opt('WEBSITE', 'Sitio web', 'Website'),
  opt('ON_AD', 'Formulario en el anuncio', 'Instant form on the ad'),
];

const MEDIA_HELP = t(
  'Elige solo uno: una imagen (URL), un video (URL) o un archivo de la biblioteca.',
  'Fill only one: an image (URL), a video (URL) or a library asset.',
);

const TRIGGER_ONLY_HELP = t(
  'Solo cuando se revisa al cruzar un hito.',
  'Only when the rule checks on a milestone.',
);

const ENTITY_TYPES = [
  opt('campaign', 'Campaña', 'Campaign'),
  opt('adset', 'Conjunto de anuncios', 'Ad set'),
  opt('ad', 'Anuncio', 'Ad'),
];

const CTA_TYPES = [
  opt('LEARN_MORE', 'Más información', 'Learn more'),
  opt('SIGN_UP', 'Registrarte', 'Sign up'),
  opt('SHOP_NOW', 'Comprar', 'Shop now'),
  opt('CONTACT_US', 'Contáctanos', 'Contact us'),
  opt('WHATSAPP_MESSAGE', 'Enviar WhatsApp', 'WhatsApp message'),
  opt('MESSAGE_PAGE', 'Enviar mensaje', 'Send message'),
  opt('BOOK_NOW', 'Reservar', 'Book now'),
  opt('GET_OFFER', 'Obtener oferta', 'Get offer'),
];

const PAUSED_HELP = t(
  'Se crea en PAUSA; activarlo requiere un admin.',
  'Created PAUSED; activating it needs an admin.',
);
const BUDGET_HELP = t(
  'En la moneda de la cuenta. Subir más que el tope de aumento de la marca requiere un admin.',
  "In the account currency. Raising it past the brand's raise limit needs an admin.",
);

const paid = (
  action: string,
  fields: LiveExecField[],
  writesPlatform = true,
): LiveExecutableSpec => ({
  tool: 'paid_manage',
  previewAction: action,
  confirmAction: action,
  writesPlatform,
  fields,
});

type ExecInput = Omit<
  LiveCatalogEntry,
  'product' | 'requires' | 'kind' | 'source' | 'archetype' | 'executable'
> & {
  integration?: string;
  executable: LiveExecutableSpec;
};

const exec = ({ integration, executable, params, ...rest }: ExecInput): LiveCatalogEntry => ({
  ...rest,
  params: withLocale(params),
  product: 'performance',
  archetype: 'executable_form',
  kind: 'executable',
  source: mcp(executable.tool, executable.previewAction),
  requires: integration ? { plan: PLAN, integration } : { plan: PLAN },
  executable,
});

// --- 1. Meta: who and what is spending -----------------------------------------------------

const META_ENTITIES: LiveCatalogEntry[] = [
  entry({
    type: 'paid-top-campaigns',
    morphsFrom: ['paid-campaign-detail'],
    archetype: 'ranked_list',
    title: t('Campañas principales', 'Top campaigns'),
    question: t('¿Qué campañas lideran en este KPI?', 'Which campaigns lead on this KPI?'),
    size: 'M',
    source: mcp('analytics_query', 'top_campaigns'),
    params: RANK_PARAMS,
    integration: META,
  }),
  entry({
    type: 'paid-costly-campaigns',
    archetype: 'ranked_list',
    title: t('Campañas más caras por resultado', 'Costliest campaigns per result'),
    question: t(
      '¿Qué campañas pagan más por cada resultado?',
      'Which campaigns pay the most per result?',
    ),
    size: 'M',
    source: mcp('analytics_query', 'top_campaigns'),
    params: ['adAccountId', 'range', 'topN'],
    integration: META,
  }),
  entry({
    type: 'paid-top-adsets',
    archetype: 'ranked_list',
    title: t('Conjuntos principales', 'Top ad sets'),
    question: t('¿Qué conjuntos de anuncios lideran?', 'Which ad sets lead?'),
    size: 'M',
    source: mcp('analytics_query', 'top_adsets'),
    params: [...RANK_PARAMS, 'campaignId'],
    integration: META,
  }),
  entry({
    type: 'paid-adsets-by-campaign',
    archetype: 'ranked_list',
    title: t('Conjuntos por campaña', 'Ad sets by campaign'),
    question: t(
      '¿Qué conjuntos rinden mejor en cada campaña?',
      'Which ad sets do best in each campaign?',
    ),
    size: 'L',
    source: mcp('analytics_query', 'list'),
    params: ['adAccountId', 'range'],
    integration: META,
    morphsFrom: ['paid-top-adsets'],
    keywords: ['audiencias', 'públicos', 'ranking', 'audiences', 'cost per result'],
  }),
  entry({
    type: 'paid-top-ads',
    archetype: 'ranked_list',
    title: t('Anuncios principales', 'Top ads'),
    question: t(
      '¿Qué anuncios ganan, con su nombre desglosado?',
      'Which ads win, with their parsed names?',
    ),
    size: 'M',
    source: mcp('analytics_query', 'top_ads'),
    params: [...RANK_PARAMS, 'campaignId', 'adsetId'],
    integration: META,
  }),
  entry({
    type: 'paid-low-ctr-ads',
    archetype: 'ranked_list',
    title: t('Anuncios con menor CTR', 'Lowest-CTR ads'),
    question: t('¿Qué anuncios casi no reciben clics?', 'Which ads barely get clicked?'),
    size: 'M',
    source: mcp('analytics_query', 'top_ads'),
    params: ['adAccountId', 'range', 'topN', 'campaignId'],
    integration: META,
  }),
  entry({
    type: 'paid-campaign-detail',
    archetype: 'kpi_strip',
    title: t('Campaña', 'Campaign'),
    question: t(
      '¿Cómo va esta campaña contra el periodo anterior?',
      'How is this campaign doing vs the previous period?',
    ),
    size: 'L',
    source: mcp('analytics_query', 'campaign'),
    params: ['adAccountId', 'campaignId', 'range'],
    integration: META,
  }),
  entry({
    type: 'paid-campaign-trend',
    archetype: 'timeseries',
    title: t('Gasto diario de la campaña', 'Campaign daily spend'),
    question: t('¿Cómo gastó esta campaña día a día?', 'How did this campaign spend day by day?'),
    size: 'L',
    source: mcp('analytics_query', 'campaign'),
    params: ['adAccountId', 'campaignId', 'range'],
    integration: META,
  }),
  entry({
    type: 'paid-campaign-table',
    archetype: 'table',
    title: t('Campañas', 'Campaigns'),
    question: t('¿Qué gastó y qué logró cada campaña?', 'What did each campaign spend and get?'),
    size: 'L',
    source: mcp('analytics_query', 'list'),
    params: ['adAccountId', 'range'],
    integration: META,
  }),
  entry({
    type: 'paid-adset-table',
    archetype: 'table',
    title: t('Conjuntos de anuncios', 'Ad sets'),
    question: t('¿Qué gastó y qué logró cada conjunto?', 'What did each ad set spend and get?'),
    size: 'L',
    source: mcp('analytics_query', 'list'),
    params: META_LIST_PARAMS,
    integration: META,
  }),
  entry({
    type: 'paid-ad-table',
    archetype: 'table',
    title: t('Anuncios', 'Ads'),
    question: t('¿Qué gastó y qué logró cada anuncio?', 'What did each ad spend and get?'),
    size: 'L',
    source: mcp('analytics_query', 'list'),
    params: META_LIST_PARAMS,
    integration: META,
  }),
  entry({
    type: 'paid-ad-video-retention',
    archetype: 'ranked_list',
    title: t('Gancho y retención de video', 'Video hook and hold'),
    question: t('¿Qué videos enganchan y retienen?', 'Which video ads hook and hold?'),
    size: 'M',
    source: mcp('analytics_query', 'list'),
    params: ['adAccountId', 'range', 'campaignId'],
    integration: META,
  }),
  entry({
    type: 'paid-campaign-frequency',
    archetype: 'table',
    title: t('Alcance y frecuencia', 'Reach and frequency'),
    question: t(
      '¿A cuánta gente llega cada campaña y cuántas veces?',
      'How many people does each campaign reach, how often?',
    ),
    size: 'L',
    source: mcp('analytics_query', 'list'),
    params: ['adAccountId', 'range'],
    integration: META,
  }),
  entry({
    type: 'paid-campaign-results-mix',
    archetype: 'table',
    title: t('Qué compra cada campaña', 'What each campaign buys'),
    question: t(
      '¿Compras, leads o conversaciones: qué trae cada campaña?',
      'Purchases, leads or conversations: what does each campaign bring?',
    ),
    size: 'L',
    source: mcp('analytics_query', 'list'),
    params: ['adAccountId', 'range'],
    integration: META,
  }),
  entry({
    type: 'paid-spend-by-campaign',
    archetype: 'breakdown',
    title: t('Gasto por campaña', 'Spend by campaign'),
    question: t('¿En qué campañas se va el dinero?', 'Which campaigns take the money?'),
    size: 'M',
    source: mcp('analytics_query', 'list'),
    params: ['adAccountId', 'range'],
    integration: META,
  }),
  // The basic performance chart: one metric over time, one line per account, campaign, ad set or
  // ad, by day or by week. The read is analytics_query scope=list include_daily_trend=true (one
  // row per entity per day); weeks and every rate are recomputed from the summed days.
  entry({
    type: 'paid-metric-trend',
    archetype: 'timeseries',
    title: t('Una métrica en el tiempo', 'A metric over time'),
    question: t(
      '¿Cómo se movió esta métrica día a día o semana a semana, por cuenta, campaña, conjunto o anuncio?',
      'How did this metric move day by day or week by week, by account, campaign, ad set or ad?',
    ),
    size: 'L',
    source: mcp('analytics_query', 'list'),
    // Read over an explicit span of days, so 3 days is as honest as 30.
    windows: ['last_3d', 'last_7d', 'last_14d', 'last_30d'],
    params: [
      'adAccountId',
      'metric',
      'dimension',
      'granularity',
      'range',
      'campaignId',
      'adsetId',
      'topN',
    ],
    integration: META,
    keywords: [
      'tendencia',
      'evolución',
      'semana a semana',
      'día a día',
      'costo por resultado',
      'costo por conversación',
      'trend',
      'over time',
      'week over week',
      'cost per result',
      'CPA',
      'CPL',
      'CTR',
      'CPM',
      'CPC',
    ],
  }),
  // This period against the one before, entity by entity (week over week with range=last_7d).
  // Two analytics_query scope=list reads: the window, and the same number of days before it.
  entry({
    type: 'paid-entity-period-compare',
    archetype: 'table',
    title: t('Este periodo vs el anterior, por entidad', 'This period vs the last, by entity'),
    question: t(
      '¿Qué campañas, conjuntos o anuncios mejoraron o empeoraron frente al periodo anterior?',
      'Which campaigns, ad sets or ads got better or worse than the period before?',
    ),
    size: 'L',
    source: mcp('analytics_query', 'list'),
    // Read over an explicit span of days, so 3 days is as honest as 30.
    windows: ['last_3d', 'last_7d', 'last_14d', 'last_30d'],
    params: ['adAccountId', 'metric', 'dimension', 'range', 'campaignId', 'adsetId', 'topN'],
    integration: META,
    keywords: ['semana contra semana', 'periodo anterior', 'week over week', 'period over period'],
  }),
  // The account's KPIs on one window with their change against the period before — what an
  // account overview read (analytics_query scope=overview) returns.
  entry({
    type: 'paid-meta-account-kpis',
    archetype: 'kpi_strip',
    title: t('Cuenta de Meta de un vistazo', 'Meta account at a glance'),
    question: t(
      '¿Cuánto gastó la cuenta, qué consiguió y cómo cambió frente al periodo anterior?',
      'What did the account spend and get, and how did it change against the period before?',
    ),
    size: 'L',
    source: mcp('analytics_query', 'overview'),
    params: ['adAccountId', 'range'],
    integration: META,
  }),
  // The whole answer in one table when a question is about the brand, not one platform: a row per ad
  // account that spent, each priced on its own result (never one kind summed with another).
  entry({
    type: 'paid-accounts-summary',
    archetype: 'table',
    title: t('Resumen por cuenta', 'Summary by account'),
    question: t(
      '¿Cuánto gastó y qué consiguió cada cuenta de Meta y Google, a qué costo y cómo cambió?',
      'What did each Meta and Google account spend and get, at what cost, and how did it change?',
    ),
    size: 'L',
    source: mcp('analytics_query', 'overview'),
    params: ['range'],
  }),
  entry({
    type: 'paid-campaign-hierarchy',
    archetype: 'table',
    title: t('Estructura: campañas', 'Structure: campaigns'),
    question: t(
      '¿Qué campañas hay, con su objetivo y presupuesto?',
      'Which campaigns exist, with objective and budget?',
    ),
    size: 'L',
    source: mcp('paid_manage', 'hierarchy'),
    params: ['adAccountId'],
    integration: META,
  }),
  entry({
    type: 'paid-adset-hierarchy',
    archetype: 'table',
    title: t('Estructura: conjuntos', 'Structure: ad sets'),
    question: t(
      '¿Cómo están armados los conjuntos: meta, puja, presupuesto, segmentación?',
      'How are the ad sets built: goal, bid, budget, targeting?',
    ),
    size: 'L',
    source: mcp('paid_manage', 'hierarchy'),
    params: ['adAccountId', 'campaignId'],
    integration: META,
  }),
  entry({
    type: 'paid-ad-hierarchy',
    archetype: 'table',
    title: t('Estructura: anuncios', 'Structure: ads'),
    question: t(
      '¿Qué anuncios tiene este conjunto y en qué estado?',
      'Which ads does this ad set hold, in which state?',
    ),
    size: 'M',
    source: mcp('paid_manage', 'hierarchy'),
    params: ['adAccountId', 'adsetId'],
    integration: META,
  }),
  entry({
    type: 'paid-campaign-statuses',
    archetype: 'breakdown',
    title: t('Estado de las campañas', 'Campaign status board'),
    question: t(
      '¿Cuántas campañas están activas, en pausa o archivadas?',
      'How many campaigns are on, paused or archived?',
    ),
    size: 'S',
    source: mcp('paid_manage', 'hierarchy'),
    params: ['adAccountId'],
    integration: META,
  }),
  entry({
    type: 'paid-objective-mix',
    archetype: 'breakdown',
    title: t('Campañas por objetivo', 'Campaigns by objective'),
    question: t(
      '¿Para qué objetivos está armada la cuenta?',
      'Which objectives is the account built for?',
    ),
    size: 'S',
    source: mcp('paid_manage', 'hierarchy'),
    params: ['adAccountId'],
    integration: META,
  }),
];

// --- 2. Audiences --------------------------------------------------------------------------

const breakdown = (type: string, title: LiveLocalized, question: LiveLocalized): LiveCatalogEntry =>
  entry({
    type,
    archetype: 'breakdown',
    title,
    question,
    size: 'M',
    source: mcp('audience_query', 'breakdown'),
    params: BREAKDOWN_PARAMS,
    integration: META,
  });

const AUDIENCES: LiveCatalogEntry[] = [
  entry({
    type: 'paid-audience-list',
    archetype: 'table',
    title: t('Públicos personalizados', 'Custom audiences'),
    question: t(
      '¿Qué públicos personalizados y similares existen?',
      'Which custom and lookalike audiences exist?',
    ),
    size: 'M',
    source: mcp('audience_query', 'list_audiences'),
    params: ['adAccountId'],
    integration: META,
  }),
  entry({
    type: 'paid-saved-audiences',
    archetype: 'table',
    title: t('Públicos guardados', 'Saved audiences'),
    question: t(
      '¿Qué públicos guardados hay y a quién apuntan?',
      'Which saved audiences exist and whom do they target?',
    ),
    size: 'M',
    source: mcp('audience_query', 'list_audiences'),
    params: ['adAccountId'],
    integration: META,
  }),
  breakdown(
    'paid-audience-age',
    t('Gasto por edad', 'Spend by age'),
    t('¿En qué edades se va el gasto?', 'Which ages take the spend?'),
  ),
  breakdown(
    'paid-audience-gender',
    t('Gasto por género', 'Spend by gender'),
    t('¿Cómo se reparte el gasto por género?', 'How is spend split by gender?'),
  ),
  breakdown(
    'paid-audience-region',
    t('Gasto por región', 'Spend by region'),
    t('¿En qué regiones se gasta?', 'Which regions take the spend?'),
  ),
  breakdown(
    'paid-audience-country',
    t('Gasto por país', 'Spend by country'),
    t('¿En qué países se gasta?', 'Which countries take the spend?'),
  ),
  breakdown(
    'paid-audience-device',
    t('Gasto por dispositivo', 'Spend by device'),
    t('¿En qué dispositivos se ven los anuncios?', 'Which devices show the ads?'),
  ),
  breakdown(
    'paid-audience-device-platform',
    t('Gasto: móvil vs escritorio', 'Spend: mobile vs desktop'),
    t(
      '¿Cuánto se gasta en móvil y cuánto en escritorio?',
      'How much is spent on mobile vs desktop?',
    ),
  ),
  breakdown(
    'paid-placement-mix',
    t('Gasto por ubicación', 'Spend by placement'),
    t(
      '¿Feed, Reels o Stories: dónde se va el gasto?',
      'Feed, Reels or Stories: where does spend go?',
    ),
  ),
  breakdown(
    'paid-publisher-mix',
    t('Gasto: Facebook vs Instagram', 'Spend: Facebook vs Instagram'),
    t('¿Cuánto se gasta en cada plataforma de Meta?', 'How much goes to each Meta platform?'),
  ),
  entry({
    type: 'paid-audience-segment-table',
    archetype: 'table',
    title: t('Segmentos de público', 'Audience segments'),
    question: t(
      '¿Gasto, resultados, costo por resultado, CTR, CPC y CPM por segmento?',
      'Spend, results, cost per result, CTR, CPC and CPM by segment?',
    ),
    size: 'L',
    source: mcp('audience_query', 'breakdown'),
    params: [...BREAKDOWN_PARAMS, 'dimension'],
    integration: META,
  }),
  entry({
    type: 'paid-segment-cost-per-result',
    archetype: 'ranked_list',
    title: t('Costo por resultado por segmento', 'Cost per result by segment'),
    question: t(
      '¿Qué ubicación, edad, género, región o dispositivo consigue resultados más baratos?',
      'Which placement, age, gender, region or device brings the cheapest results?',
    ),
    size: 'L',
    source: mcp('audience_query', 'breakdown'),
    params: [...BREAKDOWN_PARAMS, 'dimension'],
    integration: META,
  }),
  entry({
    type: 'paid-cheapest-placements',
    archetype: 'ranked_list',
    title: t('Ubicaciones más baratas', 'Cheapest placements'),
    question: t(
      '¿Dónde cuesta menos mostrar los anuncios?',
      'Where is it cheapest to show the ads?',
    ),
    size: 'M',
    source: mcp('audience_query', 'breakdown'),
    params: BREAKDOWN_PARAMS,
    integration: META,
  }),
  entry({
    type: 'paid-audience-age-ctr',
    archetype: 'ranked_list',
    title: t('Qué edad hace clic', 'Which age clicks'),
    question: t('¿Qué edades hacen más clic en los anuncios?', 'Which ages click the ads most?'),
    size: 'M',
    source: mcp('audience_query', 'breakdown'),
    params: BREAKDOWN_PARAMS,
    integration: META,
  }),
  entry({
    type: 'paid-audience-gender-trend',
    archetype: 'timeseries',
    title: t('Gasto diario por género', 'Daily spend by gender'),
    question: t(
      '¿Cómo cambia el gasto por género día a día?',
      'How does spend by gender move day by day?',
    ),
    size: 'L',
    source: mcp('audience_query', 'breakdown'),
    params: BREAKDOWN_PARAMS,
    integration: META,
  }),
  entry({
    type: 'paid-adset-targeting',
    archetype: 'table',
    title: t('Segmentación', 'Targeting'),
    question: t('¿A quién apunta este conjunto?', 'Whom does this ad set target?'),
    size: 'M',
    source: mcp('audience_query', 'targeting'),
    params: ['adAccountId', 'adsetId'],
    integration: META,
  }),
  entry({
    type: 'paid-organic-vs-paid-age',
    archetype: 'comparison',
    title: t('Público orgánico vs pagado', 'Organic vs paid audience'),
    question: t(
      '¿Los anuncios llegan a las mismas edades que el orgánico?',
      'Do the ads reach the same ages organic attracts?',
    ),
    size: 'L',
    source: mcp('audience_query', 'organic_demographics'),
    params: ['adAccountId', 'range'],
    integration: META,
  }),
];

// --- 3. Google Ads -------------------------------------------------------------------------

const GOOGLE_READS: LiveCatalogEntry[] = [
  entry({
    type: 'paid-google-top-campaigns',
    morphsFrom: ['paid-google-campaign'],
    archetype: 'ranked_list',
    title: t('Google: campañas principales', 'Google: top campaigns'),
    question: t('¿Qué campañas de Google lideran?', 'Which Google campaigns lead?'),
    size: 'M',
    source: mcp('analytics_query', 'top_campaigns'),
    params: GOOGLE_PARAMS,
    integration: GOOGLE,
  }),
  entry({
    type: 'paid-google-costly-campaigns',
    archetype: 'ranked_list',
    title: t('Google: campañas más caras', 'Google: costliest campaigns'),
    question: t(
      '¿Qué campañas de Google pagan más por conversión?',
      'Which Google campaigns pay the most per conversion?',
    ),
    size: 'M',
    source: mcp('analytics_query', 'top_campaigns'),
    params: ['customerId', 'range', 'topN'],
    integration: GOOGLE,
  }),
  entry({
    type: 'paid-google-top-ad-groups',
    archetype: 'ranked_list',
    title: t('Google: grupos de anuncios', 'Google: top ad groups'),
    question: t('¿Qué grupos de anuncios lideran?', 'Which ad groups lead?'),
    size: 'M',
    source: mcp('analytics_query', 'top_adsets'),
    params: [...GOOGLE_PARAMS, 'campaignId'],
    integration: GOOGLE,
  }),
  entry({
    type: 'paid-google-top-ads',
    archetype: 'ranked_list',
    title: t('Google: anuncios principales', 'Google: top ads'),
    question: t('¿Qué anuncios de Google lideran?', 'Which Google ads lead?'),
    size: 'M',
    source: mcp('analytics_query', 'top_ads'),
    params: [...GOOGLE_PARAMS, 'campaignId', 'adsetId'],
    integration: GOOGLE,
  }),
  entry({
    type: 'paid-google-keywords',
    archetype: 'ranked_list',
    title: t('Palabras clave', 'Keywords'),
    question: t('¿Qué palabras clave lideran o arrastran?', 'Which keywords lead or drag?'),
    size: 'M',
    source: mcp('analytics_query', 'top_keywords'),
    params: GOOGLE_PARAMS,
    integration: GOOGLE,
  }),
  entry({
    type: 'paid-google-search-terms',
    archetype: 'ranked_list',
    title: t('Términos de búsqueda', 'Search terms'),
    question: t(
      '¿Qué busca la gente antes de hacer clic?',
      'What do people search before they click?',
    ),
    size: 'M',
    source: mcp('analytics_query', 'top_search_terms'),
    params: GOOGLE_PARAMS,
    integration: GOOGLE,
  }),
  entry({
    type: 'paid-google-wasted-terms',
    archetype: 'ranked_list',
    title: t('Búsquedas sin conversión', 'Search terms with no conversions'),
    question: t(
      '¿Qué búsquedas gastan sin convertir?',
      'Which search terms spend without converting?',
    ),
    size: 'M',
    source: mcp('analytics_query', 'top_search_terms'),
    params: ['customerId', 'range'],
    integration: GOOGLE,
  }),
  entry({
    type: 'paid-google-quality',
    archetype: 'table',
    title: t('Nivel de calidad', 'Quality Score map'),
    question: t(
      '¿Qué nivel de calidad tiene cada palabra clave y por qué?',
      'What Quality Score does each keyword have, and why?',
    ),
    size: 'L',
    source: mcp('analytics_query', 'keyword_quality'),
    params: ['customerId', 'range'],
    integration: GOOGLE,
  }),
  entry({
    type: 'paid-google-quality-score',
    archetype: 'gauge',
    title: t('Nivel de calidad promedio', 'Average Quality Score'),
    question: t(
      '¿Qué tan buena es la calidad de las palabras clave?',
      'How good is keyword quality overall?',
    ),
    size: 'S',
    source: mcp('analytics_query', 'keyword_quality'),
    params: ['customerId', 'range'],
    integration: GOOGLE,
  }),
  entry({
    type: 'paid-google-low-quality',
    archetype: 'ranked_list',
    title: t('Gasto en baja calidad', 'Spend on low Quality Score'),
    question: t(
      '¿Dónde se gasta en palabras clave de baja calidad?',
      'Where is spend going to low-Quality-Score keywords?',
    ),
    size: 'M',
    source: mcp('analytics_query', 'keyword_quality'),
    params: ['customerId', 'range'],
    integration: GOOGLE,
  }),
  entry({
    type: 'paid-google-campaign',
    archetype: 'kpi_strip',
    title: t('Google: campaña', 'Google: campaign'),
    question: t(
      '¿Cómo va esta campaña de Google contra el periodo anterior?',
      'How is this Google campaign doing vs the previous period?',
    ),
    size: 'L',
    source: mcp('analytics_query', 'campaign'),
    params: ['customerId', 'campaignId', 'range'],
    integration: GOOGLE,
  }),
  entry({
    type: 'paid-google-campaign-trend',
    archetype: 'timeseries',
    title: t('Google: gasto diario de la campaña', 'Google: campaign daily spend'),
    question: t(
      '¿Cómo gastó esta campaña de Google día a día?',
      'How did this Google campaign spend day by day?',
    ),
    size: 'L',
    source: mcp('analytics_query', 'campaign'),
    params: ['customerId', 'campaignId', 'range'],
    integration: GOOGLE,
  }),
  entry({
    type: 'paid-google-period-compare',
    archetype: 'comparison',
    title: t('Google: este periodo vs el anterior', 'Google: this period vs last'),
    question: t(
      '¿Qué se movió en Google contra el periodo anterior?',
      'What moved on Google vs the previous period?',
    ),
    size: 'L',
    source: mcp('analytics_query', 'overview'),
    params: ['customerId', 'range'],
    integration: GOOGLE,
  }),
  entry({
    type: 'paid-google-account-kpis',
    archetype: 'kpi_strip',
    title: t('Cuenta de Google de un vistazo', 'Google account at a glance'),
    question: t(
      '¿Cuánto gastó la cuenta de Google, qué consiguió y cómo cambió frente al periodo anterior?',
      'What did the Google account spend and get, and how did it change against the period before?',
    ),
    size: 'L',
    source: mcp('analytics_query', 'overview'),
    params: ['customerId', 'range'],
    integration: GOOGLE,
  }),
];

// --- 4. Creative and Optimizer reads (RPC) --------------------------------------------------

const CREATIVE_READS: LiveCatalogEntry[] = [
  entry({
    type: 'paid-creative-winrates',
    archetype: 'table',
    title: t('Tasa de victoria por ángulo', 'Creative win rates'),
    question: t(
      '¿Qué ángulos y ganchos ganan dentro de cada conjunto?',
      'Which angles and hooks win inside each ad set?',
    ),
    size: 'L',
    source: rpc('paid_media_get_adset_creative_winrates'),
    params: ['window', 'dimension'],
    integration: META,
  }),
  entry({
    type: 'paid-winning-angles',
    archetype: 'ranked_list',
    title: t('Ángulos ganadores', 'Winning angles'),
    question: t(
      '¿Qué ángulo gana más seguido contra sus pares?',
      'Which angle beats its peers most often?',
    ),
    size: 'M',
    source: rpc('paid_media_get_adset_creative_winrates'),
    params: ['window'],
    integration: META,
  }),
  entry({
    type: 'creative-scale-pause',
    archetype: 'media_grid',
    title: t('Qué escalar y qué apagar', 'What to scale and what to pause'),
    question: t(
      '¿Qué anuncios conviene escalar y cuáles apagar?',
      'Which ads should we scale, and which should we pause?',
    ),
    size: 'L',
    source: rpc('paid_media_get_adset_creative_standing'),
    params: ['window'],
    integration: META,
  }),
  entry({
    type: 'creative-angle-winners',
    archetype: 'media_grid',
    title: t('Qué ángulo gana', 'Which angle wins'),
    question: t(
      '¿Qué ángulos tienen los anuncios que ganan, y cuáles son esos anuncios?',
      'Which angles do the winning ads use, and which ads are they?',
    ),
    size: 'XL',
    source: rpc('paid_media_get_adset_creative_standing'),
    params: ['window'],
    integration: META,
  }),
  entry({
    type: 'paid-creative-standing',
    archetype: 'media_grid',
    title: t('Creativo ganador por conjunto', 'Winning creative per ad set'),
    question: t(
      '¿Quién gana dentro de cada conjunto, y qué hacer con él?',
      'Who wins inside each ad set, and what to do with it?',
    ),
    size: 'L',
    source: rpc('paid_media_get_adset_creative_standing'),
    params: ['window'],
    integration: META,
  }),
  entry({
    type: 'paid-creative-verdicts',
    archetype: 'breakdown',
    title: t('Veredictos de creativos', 'Creative verdicts'),
    question: t(
      '¿Cuántos creativos escalar, iterar o cortar?',
      'How many creatives to scale, iterate or cut?',
    ),
    size: 'S',
    source: rpc('paid_media_get_adset_creative_standing'),
    params: ['window'],
    integration: META,
  }),
  entry({
    type: 'paid-ad-angles',
    archetype: 'breakdown',
    title: t('Ángulos de comunicación', 'Ad angles'),
    question: t(
      '¿Qué ángulos de comunicación usan los anuncios?',
      'Which communication angles do the ads run?',
    ),
    size: 'M',
    source: rpc('paid_media_get_ad_angles'),
    params: ['adsetId'],
    integration: META,
  }),
  entry({
    type: 'paid-ad-hooks',
    archetype: 'table',
    title: t('Ganchos de los anuncios', 'Ad hooks'),
    question: t(
      '¿Con qué frase abre cada anuncio y qué ángulo usa?',
      'What line does each ad open with, and which angle?',
    ),
    size: 'L',
    source: rpc('paid_media_get_ad_angles'),
    params: ['adsetId'],
    integration: META,
  }),
  entry({
    type: 'paid-audience-proposals',
    archetype: 'feed',
    title: t('Propuestas de público', 'Audience proposals'),
    question: t(
      '¿Qué públicos nuevos propuso el Optimizer y qué pasó con ellos?',
      'Which new audiences did the Optimizer propose, and what happened?',
    ),
    size: 'M',
    source: rpc('optimizer_get_audience_proposals'),
    params: ['status'],
    integration: META,
  }),
  entry({
    type: 'paid-creative-jobs',
    archetype: 'feed',
    title: t('Creativos en producción', 'Creative jobs'),
    question: t(
      '¿Dónde están los creativos que se mandaron a generar?',
      'Where are the creatives sent to be generated?',
    ),
    size: 'M',
    source: rpc('optimizer_get_creative_swap_jobs'),
    params: ['status'],
    integration: META,
  }),
];

// --- 5. Async diagnostics (job-backed: pending until the job lands) -------------------------
// Cross-platform spend by day and campaign pacing are lane F1's (performance-core); this lane draws
// the creative-retention job and the cross-platform job's per-platform totals.

const ASYNC_READS: LiveCatalogEntry[] = [
  entry({
    type: 'paid-creative-retention',
    archetype: 'ranked_list',
    title: t('Retención de creativos', 'Creative retention'),
    question: t(
      '¿Qué anuncios enganchan en 3 segundos y retienen?',
      'Which ads hook in 3 seconds and hold?',
    ),
    size: 'L',
    source: mcp('analytics_creative_insights'),
    params: ['adAccountId'],
    integration: META,
  }),
  entry({
    type: 'paid-cross-platform-totals',
    morphsFrom: ['paid-meta-funnel', 'paid-google-period-compare'],
    archetype: 'comparison',
    title: t('Meta vs Google', 'Meta vs Google'),
    question: t(
      '¿Qué plataforma gasta más y cuántas conversiones trae?',
      'Which platform spends more, and how many conversions does it bring?',
    ),
    size: 'M',
    source: mcp('analytics_cross_platform_spend'),
    params: ['adAccountId', 'customerId'],
    integration: META,
  }),
];

// --- 6. Controls: guardrails, rules, naming, approvals, write log ---------------------------

const CONTROLS: LiveCatalogEntry[] = [
  entry({
    type: 'paid-spend-guardrails',
    archetype: 'kpi_strip',
    title: t('Límites de gasto', 'Spend limits'),
    question: t(
      '¿Cuál es el presupuesto máximo y cuánto se puede subir sin admin?',
      'What is the max budget, and how much can it rise without an admin?',
    ),
    size: 'S',
    source: mcp('paid_manage', 'guardrails'),
    params: [],
  }),
  entry({
    type: 'paid-meta-rules',
    archetype: 'table',
    title: t('Reglas automáticas de Meta', 'Meta automated rules'),
    question: t(
      '¿Qué pausa o avisa Meta por su cuenta?',
      'What does Meta pause or notify on by itself?',
    ),
    size: 'M',
    source: mcp('paid_manage', 'manage_rules'),
    params: ['adAccountId'],
    integration: META,
  }),
  entry({
    type: 'paid-naming-schema',
    archetype: 'table',
    title: t('Convención de nombres', 'Naming convention'),
    question: t('¿Cómo se nombran los anuncios?', 'How are ads named?'),
    size: 'S',
    source: mcp('paid_naming_schema_get'),
    params: ['platform'],
  }),
  entry({
    type: 'paid-naming-funnel-mix',
    archetype: 'breakdown',
    title: t('Gasto por etapa del embudo', 'Spend by funnel stage'),
    question: t(
      '¿Cuánto se gasta en cada etapa según el nombre del anuncio?',
      'How much is spent per funnel stage, by ad name?',
    ),
    size: 'M',
    source: mcp('analytics_query', 'top_ads'),
    params: ['adAccountId', 'range'],
    integration: META,
  }),
  entry({
    type: 'paid-rule-approvals',
    archetype: 'table',
    title: t('Aprobaciones de reglas', 'Rule approvals'),
    question: t(
      '¿Qué cambios propuestos por reglas esperan mi aprobación?',
      'Which rule-proposed changes wait for me?',
    ),
    size: 'M',
    source: mcp('paid_manage', 'approvals'),
    params: ['status'],
    integration: META,
  }),
  entry({
    type: 'paid-write-audit',
    archetype: 'feed',
    title: t('Registro de cambios pagados', 'Paid write log'),
    question: t(
      '¿Qué cambios se hicieron en las cuentas, quién y con qué resultado?',
      'Which paid changes were made, by whom, with what result?',
    ),
    size: 'M',
    source: mcp('paid_manage', 'activity'),
    params: ['tool'],
  }),
  // Meta's own activity log: every edit to the account, from Ads Manager, the API or a rule, not
  // only the ones made through Continuum. It explains the jumps in a metric-over-time chart. The
  // log is read up to today over an explicit span of days, so 3 days is as honest as 30; a
  // calendar since/until is read as named.
  entry({
    type: 'paid-change-history',
    archetype: 'feed',
    title: t('Cambios en la cuenta de Meta', 'Meta account changes'),
    question: t(
      '¿Qué se cambió en presupuestos, pujas, segmentación y conjuntos, cuándo y desde dónde?',
      'What changed in budgets, bids, targeting and ad sets, when, and from where?',
    ),
    size: 'M',
    source: mcp('analytics_query', 'change_history'),
    windows: ['last_3d', 'last_7d', 'last_14d', 'last_30d'],
    params: ['adAccountId', 'range', 'since', 'until', 'campaignId', 'adsetId'],
    integration: META,
    keywords: [
      'historial de cambios',
      'registro de actividad',
      'quién cambió',
      'cambio de presupuesto',
      'change history',
      'activity log',
      'who changed',
      'budget change',
    ],
  }),
];

// --- 7. Executables (prepare a real write; preview → confirm) -------------------------------

const EXECUTABLES: LiveCatalogEntry[] = [
  exec({
    type: 'paid-campaign-draft',
    title: t('Nueva campaña', 'New campaign'),
    question: t('Armar una campaña nueva, creada en pausa', 'Draft a new campaign, born PAUSED'),
    size: 'L',
    params: ['adAccountId'],
    integration: META,
    executable: paid('create_campaign', [
      field('ad_account_id', t('Cuenta publicitaria', 'Ad account'), 'entity', true),
      field('campaign.name', t('Nombre', 'Name'), 'text', true, { help: PAUSED_HELP }),
      field('campaign.objective', t('Objetivo', 'Objective'), 'select', true, {
        options: META_OBJECTIVES,
      }),
      field('campaign.daily_budget', t('Presupuesto diario', 'Daily budget'), 'currency', false, {
        min: 0,
        help: BUDGET_HELP,
      }),
    ]),
  }),
  exec({
    type: 'paid-adset-draft',
    title: t('Nuevo conjunto de anuncios', 'New ad set'),
    question: t(
      'Armar un conjunto nuevo en una campaña, creado en pausa',
      'Draft a new ad set in a campaign, born PAUSED',
    ),
    size: 'L',
    params: ['adAccountId', 'campaignId'],
    integration: META,
    executable: paid('create_adset', [
      field('ad_account_id', t('Cuenta publicitaria', 'Ad account'), 'entity', true),
      field('campaign_id', t('Campaña', 'Campaign'), 'entity', true),
      field('adset.name', t('Nombre', 'Name'), 'text', true, { help: PAUSED_HELP }),
      field('adset.optimization_goal', t('Optimizar para', 'Optimize for'), 'select', true, {
        options: OPTIMIZATION_GOALS,
      }),
      // Conversations need a messaging destination, leads an instant form: the form starts from the
      // campaign's own ad sets (where they already send people), and the person can change it.
      field('adset.destination.type', t('Destino', 'Destination'), 'select', false, {
        options: AD_SET_DESTINATIONS,
        help: t(
          'Adónde lleva el anuncio. Conversaciones necesita WhatsApp, Messenger o Instagram Direct.',
          'Where the ad sends people. Conversations need WhatsApp, Messenger or Instagram Direct.',
        ),
      }),
      field(
        'adset.destination.whatsapp_phone_number',
        t('Número de WhatsApp', 'WhatsApp number'),
        'text',
        false,
        {
          help: t(
            'Solo con destino WhatsApp, en formato internacional (+52…).',
            'Only for a WhatsApp destination, in international format (+52…).',
          ),
        },
      ),
      field(
        'adset.destination.page_id',
        t('Página de Facebook (id)', 'Facebook Page (id)'),
        'text',
        false,
        {
          help: t(
            'La página que responde los mensajes; se toma de los conjuntos de la campaña.',
            'The Page that answers the messages; taken from the campaign’s ad sets.',
          ),
        },
      ),
      field('adset.daily_budget', t('Presupuesto diario', 'Daily budget'), 'currency', false, {
        min: 0,
        help: BUDGET_HELP,
      }),
      field('adset.targeting.age_min', t('Edad mínima', 'Min age'), 'number', false, {
        min: 18,
        max: 65,
      }),
      field('adset.targeting.age_max', t('Edad máxima', 'Max age'), 'number', false, {
        min: 18,
        max: 65,
      }),
      field('adset.targeting.geo', t('Ubicación', 'Location'), 'textarea', true, {
        help: t(
          'Países, regiones o un radio alrededor de una dirección.',
          'Countries, regions or a radius around an address.',
        ),
      }),
    ]),
  }),
  exec({
    type: 'paid-ad-draft',
    title: t('Nuevo anuncio', 'New ad'),
    question: t(
      'Armar un anuncio nuevo en un conjunto, creado en pausa',
      'Draft a new ad in an ad set, born PAUSED',
    ),
    size: 'L',
    params: ['adAccountId', 'adsetId'],
    integration: META,
    executable: paid('create_ad', [
      field('ad_account_id', t('Cuenta publicitaria', 'Ad account'), 'entity', true),
      field('adset_id', t('Conjunto de anuncios', 'Ad set'), 'entity', true),
      field('ad.name', t('Nombre', 'Name'), 'text', true, { help: PAUSED_HELP }),
      field('ad.primary_text', t('Texto principal', 'Primary text'), 'textarea', true),
      field('ad.headline', t('Título', 'Headline'), 'text', false),
      field('ad.call_to_action_type', t('Botón', 'Call to action'), 'select', false, {
        options: CTA_TYPES,
      }),
      field('ad.link_url', t('Enlace', 'Link'), 'text', false),
      field('ad.media.image_url', t('Imagen (URL)', 'Image (URL)'), 'text', false, {
        help: MEDIA_HELP,
      }),
      field('ad.media.video_url', t('Video (URL)', 'Video (URL)'), 'text', false, {
        help: MEDIA_HELP,
      }),
      field(
        'ad.media.asset_id',
        t('Archivo de la biblioteca (id)', 'Library asset (id)'),
        'text',
        false,
        { help: MEDIA_HELP },
      ),
    ]),
  }),
  exec({
    type: 'paid-entity-budget',
    title: t('Cambiar presupuesto', 'Change a budget'),
    question: t('Subir o bajar el presupuesto diario', 'Raise or lower a daily budget'),
    size: 'S',
    params: ['adAccountId', 'entityType', 'entityId'],
    integration: META,
    executable: paid('update_entity', [
      field('entity_type', t('Nivel', 'Level'), 'select', true, {
        options: ENTITY_TYPES.slice(0, 2),
      }),
      field('entity_id', t('Campaña o conjunto', 'Campaign or ad set'), 'entity', true),
      field('changes.daily_budget', t('Presupuesto diario', 'Daily budget'), 'currency', true, {
        min: 0,
        help: BUDGET_HELP,
      }),
    ]),
  }),
  exec({
    type: 'paid-entity-pause',
    title: t('Pausar', 'Pause'),
    question: t('Pausar una campaña, conjunto o anuncio', 'Pause a campaign, ad set or ad'),
    size: 'S',
    params: ['adAccountId', 'entityType', 'entityId'],
    integration: META,
    executable: paid('update_entity', [
      field('entity_type', t('Nivel', 'Level'), 'select', true, { options: ENTITY_TYPES }),
      field('entity_id', t('Qué pausar', 'What to pause'), 'entity', true),
      field('changes.status', t('Estado', 'Status'), 'select', true, {
        options: [opt('PAUSED', 'En pausa', 'Paused')],
      }),
    ]),
  }),
  exec({
    type: 'paid-entity-activate',
    title: t('Encender', 'Turn on'),
    question: t(
      'Encender una campaña, conjunto o anuncio en pausa',
      'Turn on a paused campaign, ad set or ad',
    ),
    size: 'S',
    params: ['adAccountId', 'entityType', 'entityId'],
    integration: META,
    executable: paid('update_entity', [
      field('entity_type', t('Nivel', 'Level'), 'select', true, { options: ENTITY_TYPES }),
      field('entity_id', t('Qué encender', 'What to turn on'), 'entity', true),
      field('changes.status', t('Estado', 'Status'), 'select', true, {
        options: [opt('ACTIVE', 'Activo', 'Active')],
        help: t(
          'Activar requiere la aprobación de un admin.',
          'Activating needs an admin approval.',
        ),
      }),
    ]),
  }),
  exec({
    type: 'paid-ad-copy',
    title: t('Editar texto del anuncio', 'Edit ad copy'),
    question: t(
      'Cambiar el texto, título o enlace de un anuncio',
      'Change an ad’s text, headline or link',
    ),
    size: 'M',
    params: ['adAccountId', 'adId'],
    integration: META,
    executable: paid('update_ad_copy', [
      field('ad_id', t('Anuncio', 'Ad'), 'entity', true),
      field('changes.primary_text', t('Texto principal', 'Primary text'), 'textarea', false),
      field('changes.headline', t('Título', 'Headline'), 'text', false),
      field('changes.link_url', t('Enlace', 'Link'), 'text', false),
    ]),
  }),
  exec({
    type: 'paid-duplicate',
    title: t('Duplicar', 'Duplicate'),
    question: t(
      'Copiar una campaña, conjunto o anuncio (en pausa)',
      'Copy a campaign, ad set or ad (PAUSED)',
    ),
    size: 'S',
    params: ['adAccountId', 'entityType', 'entityId'],
    integration: META,
    executable: paid('duplicate', [
      field('entity_type', t('Nivel', 'Level'), 'select', true, { options: ENTITY_TYPES }),
      field('entity_id', t('Qué copiar', 'What to copy'), 'entity', true),
      field('overrides.name', t('Nombre de la copia', 'Copy name'), 'text', false, {
        help: PAUSED_HELP,
      }),
      field('deep_copy', t('Copiar lo que contiene', 'Copy its children'), 'toggle', false),
    ]),
  }),
  exec({
    type: 'paid-lookalike',
    title: t('Público similar', 'Lookalike audience'),
    question: t(
      'Crear un público similar a partir de otro',
      'Build a lookalike from a seed audience',
    ),
    size: 'M',
    params: ['adAccountId', 'audienceId'],
    integration: META,
    executable: paid('create_lookalike', [
      field('ad_account_id', t('Cuenta publicitaria', 'Ad account'), 'entity', true),
      field('origin_audience_id', t('Público semilla', 'Seed audience'), 'entity', true),
      field('name', t('Nombre', 'Name'), 'text', true),
      field('country', t('País', 'Country'), 'text', true),
      field('ratio', t('Tamaño (1–10%)', 'Size (1–10%)'), 'percent', true, { min: 1, max: 10 }),
      field('lookalike_type', t('Tipo', 'Type'), 'select', true, {
        options: [opt('similarity', 'Similitud', 'Similarity'), opt('reach', 'Alcance', 'Reach')],
      }),
    ]),
  }),
  exec({
    type: 'paid-website-audience',
    title: t('Público personalizado', 'Custom audience'),
    question: t(
      'Crear un público de visitantes o de interacción',
      'Create a website or engagement audience',
    ),
    size: 'M',
    params: ['adAccountId'],
    integration: META,
    executable: paid('create_audience', [
      field('ad_account_id', t('Cuenta publicitaria', 'Ad account'), 'entity', true),
      field('name', t('Nombre', 'Name'), 'text', true),
      field('subtype', t('Fuente', 'Source'), 'select', true, {
        options: [
          opt('WEBSITE', 'Sitio web', 'Website'),
          opt('ENGAGEMENT', 'Interacción', 'Engagement'),
          opt('APP', 'App', 'App'),
        ],
      }),
      field('retention_days', t('Días de retención', 'Retention days'), 'number', false, {
        min: 1,
        max: 365,
      }),
      field('pixel_id', t('Píxel', 'Pixel'), 'text', false),
    ]),
  }),
  exec({
    type: 'paid-customer-list',
    title: t('Lista de clientes', 'Customer list'),
    question: t(
      'Subir una lista de clientes como público',
      'Upload a customer list as an audience',
    ),
    size: 'M',
    params: ['adAccountId'],
    integration: META,
    executable: paid('create_customer_list_audience', [
      field('ad_account_id', t('Cuenta publicitaria', 'Ad account'), 'entity', true),
      field('name', t('Nombre', 'Name'), 'text', true),
      field(
        'members',
        t(
          'Clientes (correo o teléfono, uno por línea)',
          'Customers (email or phone, one per line)',
        ),
        'textarea',
        true,
        {
          help: t('Se cifran antes de enviarse a Meta.', 'They are hashed before they reach Meta.'),
        },
      ),
      field('default_country_code', t('País por defecto', 'Default country'), 'text', false),
    ]),
  }),
  exec({
    type: 'paid-audience-delete',
    title: t('Borrar público', 'Delete audience'),
    question: t('Borrar un público que ya no se usa', 'Delete an audience no longer used'),
    size: 'S',
    params: ['adAccountId', 'audienceId'],
    integration: META,
    executable: paid('delete_audience', [
      field('audience_id', t('Público', 'Audience'), 'entity', true),
    ]),
  }),
  exec({
    type: 'paid-offline-conversions',
    title: t('Ventas fuera de línea', 'Offline sales'),
    question: t(
      'Enviar ventas o leads fuera de línea a Meta',
      'Send offline sales or leads to Meta',
    ),
    size: 'M',
    params: [],
    integration: META,
    executable: paid('send_conversions', [
      field('dataset_id', t('Conjunto de datos (píxel)', 'Dataset (pixel)'), 'text', true),
      field(
        'events',
        t(
          'Eventos (uno por línea: evento, fecha, valor, correo/teléfono)',
          'Events (one per line: event, date, value, email/phone)',
        ),
        'textarea',
        true,
      ),
      field('default_country_code', t('País por defecto', 'Default country'), 'text', false),
    ]),
  }),
  exec({
    type: 'paid-meta-rule-create',
    title: t('Nueva regla automática', 'New automated rule'),
    question: t(
      'Que Meta pause o avise cuando se cruce un límite',
      'Have Meta pause or notify when a threshold is crossed',
    ),
    size: 'M',
    params: ['adAccountId'],
    integration: META,
    executable: paid('manage_rules', [
      field('ad_account_id', t('Cuenta publicitaria', 'Ad account'), 'entity', true),
      field('name', t('Nombre', 'Name'), 'text', true),
      field(
        'evaluation_spec.evaluation_type',
        t('Cómo se revisa', 'How it is checked'),
        'select',
        true,
        {
          options: [
            opt('SCHEDULE', 'Revisar cada cierto tiempo', 'Check on a schedule'),
            opt('TRIGGER', 'Al cruzar un hito', 'When a milestone is crossed'),
          ],
        },
      ),
      field(
        'evaluation_spec.filters',
        t('Condiciones (JSON)', 'Conditions (JSON)'),
        'textarea',
        true,
        {
          help: t(
            'Lista JSON con el nivel (entity_type), el periodo (time_preset) y la condición. Los montos van en centavos de la moneda de la cuenta. Ejemplo: [{"field":"entity_type","operator":"EQUAL","value":"ADSET"},{"field":"time_preset","operator":"EQUAL","value":"TODAY"},{"field":"spent","operator":"GREATER_THAN","value":50000}]',
            'JSON list with the level (entity_type), the period (time_preset) and the condition. Amounts are in minor units of the account currency. Example: [{"field":"entity_type","operator":"EQUAL","value":"ADSET"},{"field":"time_preset","operator":"EQUAL","value":"TODAY"},{"field":"spent","operator":"GREATER_THAN","value":50000}]',
          ),
        },
      ),
      field('schedule_spec.schedule_type', t('Cada cuánto', 'How often'), 'select', false, {
        options: [
          opt('SEMI_HOURLY', 'Cada 30 minutos', 'Every 30 minutes'),
          opt('HOURLY', 'Cada hora', 'Hourly'),
          opt('DAILY', 'Una vez al día', 'Daily'),
        ],
      }),
      field('evaluation_spec.trigger.type', t('Tipo de hito', 'Milestone type'), 'select', false, {
        options: [
          opt('STATS_MILESTONE', 'Se alcanza un valor', 'A value is reached'),
          opt('STATS_CHANGE', 'Cambia una métrica', 'A metric changes'),
        ],
        help: TRIGGER_ONLY_HELP,
      }),
      field('evaluation_spec.trigger.field', t('Métrica', 'Metric'), 'select', false, {
        options: [
          opt('spent', 'Gasto', 'Spend'),
          opt('cost_per_result', 'Costo por resultado', 'Cost per result'),
          opt('frequency', 'Frecuencia', 'Frequency'),
          opt('cpm', 'CPM', 'CPM'),
        ],
        help: TRIGGER_ONLY_HELP,
      }),
      field('evaluation_spec.trigger.operator', t('Condición', 'Condition'), 'select', false, {
        options: [
          opt('GREATER_THAN', 'Mayor que', 'Greater than'),
          opt('LESS_THAN', 'Menor que', 'Less than'),
        ],
        help: TRIGGER_ONLY_HELP,
      }),
      field('evaluation_spec.trigger.value', t('Valor', 'Value'), 'number', false, {
        help: TRIGGER_ONLY_HELP,
      }),
      field('execution_spec.execution_type', t('Acción', 'Action'), 'select', true, {
        options: [opt('NOTIFICATION', 'Avisar', 'Notify'), opt('PAUSE', 'Pausar', 'Pause')],
      }),
      field('status', t('Estado', 'Status'), 'select', false, {
        options: [
          opt('DISABLED', 'Apagada', 'Disabled'),
          opt('ENABLED', 'Encendida (requiere admin)', 'Enabled (needs admin)'),
        ],
      }),
    ]),
  }),
  exec({
    type: 'paid-spend-guardrails-edit',
    title: t('Cambiar límites de gasto', 'Change spend limits'),
    question: t(
      'Fijar el presupuesto máximo y la subida sin aprobación',
      'Set the max budget and the raise allowed without approval',
    ),
    size: 'S',
    params: [],
    executable: paid(
      'guardrails',
      [
        field(
          'max_daily_budget_minor',
          t('Presupuesto diario máximo (centavos)', 'Max daily budget (minor units)'),
          'number',
          false,
          { min: 1 },
        ),
        field(
          'max_increase_pct',
          t('Subida máxima sin admin', 'Max raise without an admin'),
          'percent',
          false,
          { min: 0 },
        ),
      ],
      false,
    ),
  }),
  exec({
    type: 'paid-naming-schema-edit',
    title: t('Cambiar convención de nombres', 'Change the naming convention'),
    question: t(
      'Definir separador y campos del nombre de los anuncios',
      'Set the delimiter and fields of ad names',
    ),
    size: 'S',
    params: ['platform'],
    executable: {
      tool: 'paid_naming_schema_set',
      previewAction: 'default',
      confirmAction: 'default',
      writesPlatform: false,
      fields: [
        field('platform', t('Plataforma', 'Platform'), 'select', false, {
          options: [
            opt('meta', 'Meta', 'Meta'),
            opt('google', 'Google', 'Google'),
            opt('all', 'Todas', 'All'),
          ],
        }),
        field('delimiter', t('Separador', 'Delimiter'), 'text', true),
        field(
          'fields',
          t('Campos, en orden (uno por línea)', 'Fields, in order (one per line)'),
          'textarea',
          true,
        ),
      ],
    },
  }),
  exec({
    type: 'paid-rule-approval-decide',
    title: t('Aprobar cambio de regla', 'Approve a rule change'),
    question: t('Aprobar el cambio que propuso una regla', 'Approve the change a rule proposed'),
    size: 'M',
    params: ['ruleActionId'],
    integration: META,
    executable: paid('approvals', [
      field('rule_action_id', t('Cambio propuesto', 'Proposed change'), 'entity', true),
      field('note', t('Nota', 'Note'), 'textarea', false),
    ]),
  }),
  exec({
    type: 'paid-google-budget',
    title: t('Google: presupuesto de campaña', 'Google: campaign budget'),
    question: t(
      'Cambiar el presupuesto diario de una campaña de Google',
      'Change a Google campaign’s daily budget',
    ),
    size: 'S',
    params: ['customerId', 'campaignId'],
    integration: GOOGLE,
    executable: paid('google_ads', [
      field('customer_id', t('Cuenta de Google Ads', 'Google Ads account'), 'entity', true),
      field('campaign_id', t('Campaña', 'Campaign'), 'entity', true),
      field(
        'amount_micros',
        t('Presupuesto diario (micros)', 'Daily budget (micros)'),
        'number',
        true,
        { min: 0, help: BUDGET_HELP },
      ),
    ]),
  }),
  exec({
    type: 'paid-google-status',
    title: t('Google: pausar o encender', 'Google: pause or enable'),
    question: t(
      'Pausar o encender una campaña, grupo o anuncio de Google',
      'Pause or enable a Google campaign, ad group or ad',
    ),
    size: 'S',
    params: ['customerId', 'campaignId'],
    integration: GOOGLE,
    executable: paid('google_ads', [
      field('customer_id', t('Cuenta de Google Ads', 'Google Ads account'), 'entity', true),
      field('resource', t('Nivel', 'Level'), 'select', true, {
        options: [
          opt('campaign', 'Campaña', 'Campaign'),
          opt('ad_group', 'Grupo de anuncios', 'Ad group'),
          opt('ad_group_ad', 'Anuncio', 'Ad'),
        ],
      }),
      field('id', t('Qué cambiar', 'What to change'), 'entity', true),
      field('status', t('Estado', 'Status'), 'select', true, {
        options: [
          opt('PAUSED', 'En pausa', 'Paused'),
          opt('ENABLED', 'Encendido (requiere admin)', 'Enabled (needs admin)'),
        ],
      }),
    ]),
  }),
  exec({
    type: 'paid-google-campaign-draft',
    title: t('Google: nueva campaña de búsqueda', 'Google: new search campaign'),
    question: t(
      'Crear una campaña de búsqueda en Google, en pausa',
      'Create a Google search campaign, PAUSED',
    ),
    size: 'M',
    params: ['customerId'],
    integration: GOOGLE,
    executable: paid('google_ads', [
      field('customer_id', t('Cuenta de Google Ads', 'Google Ads account'), 'entity', true),
      field('name', t('Nombre', 'Name'), 'text', true, { help: PAUSED_HELP }),
      field(
        'daily_budget_micros',
        t('Presupuesto diario (micros)', 'Daily budget (micros)'),
        'number',
        true,
        { min: 0 },
      ),
      field('bidding', t('Puja', 'Bidding'), 'select', false, {
        options: [
          opt('MAXIMIZE_CONVERSIONS', 'Maximizar conversiones', 'Maximize conversions'),
          opt('MAXIMIZE_CLICKS', 'Maximizar clics', 'Maximize clicks'),
          opt('MANUAL_CPC', 'CPC manual', 'Manual CPC'),
        ],
      }),
    ]),
  }),
  exec({
    type: 'paid-google-keywords-add',
    title: t('Google: agregar palabras clave', 'Google: add keywords'),
    question: t('Agregar palabras clave a un grupo de anuncios', 'Add keywords to an ad group'),
    size: 'M',
    params: ['customerId', 'adsetId'],
    integration: GOOGLE,
    executable: paid('google_ads', [
      field('customer_id', t('Cuenta de Google Ads', 'Google Ads account'), 'entity', true),
      field('ad_group_id', t('Grupo de anuncios', 'Ad group'), 'entity', true),
      field(
        'keywords',
        t('Palabras clave (una por línea)', 'Keywords (one per line)'),
        'textarea',
        true,
      ),
    ]),
  }),
];

export const LIVE_PERFORMANCE_OPS_CATALOG: readonly LiveCatalogEntry[] = [
  ...META_ENTITIES,
  ...AUDIENCES,
  ...GOOGLE_READS,
  ...CREATIVE_READS,
  ...ASYNC_READS,
  ...CONTROLS,
  ...EXECUTABLES,
];
