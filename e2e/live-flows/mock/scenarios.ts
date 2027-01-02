import {
  buildLiveAhoraPlan,
  type Execution,
  type ExecutionListView,
  type LiveCanvas,
  type LiveEnvelope,
  type LiveModule,
  type LiveNowPause,
  type LiveNowResponse,
  type LiveSuggestHealthResponse,
  type LiveTabKey,
  liveTabHeadline,
} from '@continuum/contracts';
import {
  AHORA_PAUSE,
  AHORA_SCENE_NOW,
  AHORA_TIME_ZONE,
  type AhoraScene,
  ahoraScene,
  pausedForPayment,
} from '../../../src/components/live/__gallery__/ahora';
import { galleryTabModules } from '../../../src/components/live/__gallery__/opening';
import {
  activeExecutions,
  blockerExecutions,
  historyExecutions,
  listResponse,
  weekExecutions,
} from '../../../src/components/live/execute/__fixtures__/executions';
import type { MockAnswer, MockRequest } from './backend';
import type { MockUser } from './session';

// The brands the Live flows sign in as, and what the Backend and Supabase answer each of them.
// Every name, figure and id is invented (the repo is public): a gym brand in Spanish whose Ahora is
// the gallery's approved scenes (src/components/live/__gallery__/ahora.ts), cut down per product
// (paid only, organic only, neither), paused for non-payment, or with Meta's connection broken;
// its tabs are the gallery's base-tab modules plus three project tabs; its Ejecutar is the
// Ejecutar fixtures (src/components/live/execute/__fixtures__/executions.ts).

export type Scenario = {
  key: string;
  user: MockUser;
  brand: { id: string; name: string };
  /** The browser's clock when the page opens (the scene's time), so Ahora ranks as it was drawn. */
  clock: string;
  now: LiveNowResponse;
  /** The tabs besides Now: the three starters, then the projects. */
  tabs: Array<{ canvas: LiveCanvas; response: LiveNowResponse }>;
  /** Ejecutar's four views. */
  executions: ExecuteViews;
  /** PostgREST: `<profile>.<path>` (`brand_profiles.rpc/app_shell`, `public.whats_new`). */
  rest: (key: string, request: MockRequest) => unknown;
  /** The Backend's routes; undefined when the route is not known. */
  api: (request: MockRequest, body: Record<string, unknown>) => unknown | MockAnswer | undefined;
  edge?: (request: MockRequest) => MockAnswer | null;
};

const hex = (n: number, width = 12) => n.toString(16).padStart(width, '0');
export const e2eUserId = (n: number) => `00000000-0000-4000-8000-e2e${hex(n, 9)}`;
export const e2eBrandId = (n: number) => `00000000-0000-4000-8000-b2e${hex(n, 9)}`;
export const e2eCanvasId = (n: number, slot: number) =>
  `00000000-0000-4000-8000-c${hex(n, 5)}${hex(slot, 6)}`;
const e2eModuleId = (n: number, slot: number, index: number) =>
  `00000000-0000-4000-8000-d${hex(n, 3)}${hex(slot, 3)}${hex(index, 5)}`;

const AT = '2026-12-01T12:00:00.000Z';
const source = { surface: 'http', endpoint: '/live-flows' } as const;

/** Answers the page reads as «not deployed here»: nothing to draw, nothing to fail on. */
const notDeployed = (): MockAnswer => ({
  status: 404,
  body: JSON.stringify({ error: 'not_found' }),
  mocked: true,
});
const empty = (status = 204): MockAnswer => ({ status, body: '', mocked: true });

function canvasOf(
  brandId: string,
  id: string,
  name: string,
  kind: 'now' | 'saved',
  moduleIds: string[],
  createdBy: string | null = null,
): LiveCanvas {
  return {
    id,
    brandId,
    name,
    kind,
    locked: false,
    moduleIds,
    turn: 0,
    createdBy,
    createdAt: AT,
    updatedAt: AT,
    boardVisibility: 'account',
    mine: createdBy !== null,
    archivedAt: null,
  };
}

/** A module moved onto a scenario's canvas, read at the scene's time (so nothing reads it again). */
function placed(module: LiveModule, brandId: string, canvasId: string, asOf: string): LiveModule {
  const envelope = module.envelope as LiveEnvelope;
  return {
    ...module,
    brandId,
    canvasId,
    createdAt: asOf,
    updatedAt: asOf,
    envelope: envelope.status === 'ready' ? { ...envelope, asOf } : envelope,
  };
}

function appShell(brand: { id: string; name: string }, role: 'owner' | 'viewer' = 'owner') {
  return {
    permissions: [{ brand_profile_id: brand.id, role }],
    brands: [
      {
        id: brand.id,
        name: brand.name,
        logo_path: null,
        completed: true,
        updated_at: AT,
        pending: false,
      },
    ],
    active_brand_id: brand.id,
    entitlements: {
      brandId: brand.id,
      planCode: 'organic_studio',
      status: 'active',
      billingModel: 'stripe',
      plans: ['organic_studio', 'paid_media'],
      products: ['studio', 'organic_agent', 'paid_media', 'trends', 'mcp', 'listening'],
      addons: [],
      trendsTier: null,
      buckets: [],
      creditBalance: { totalCredits: 4_000, purchasedCredits: 0, rolloverCredits: 0 },
    },
    billing_error: null,
    tier: 3,
  };
}

// --- Ahora per product ---------------------------------------------------------------------------

/** The modules of a brand that runs ads only: no planner, no organic week, no organic posts. */
const ORGANIC_TYPES = new Set([
  'publish-failed-alert',
  'planner-week-glance',
  'home-organic-week',
  'organic-top-posts',
]);
/** The modules of a brand that posts only: none of Scout, the Optimizer or an ad account. */
const PAID_TYPES = new Set([
  'watchman-paid-alert',
  'actions-recommended',
  'home-overnight',
  'paid-budget-pacing',
  'fading-creative-alert',
  'home-creative',
  'paid-account-read',
]);

export type AhoraKind = 'both' | 'paid' | 'organic' | 'neither' | 'quiet' | 'paused' | 'broken';

const ready = (data: unknown, asOf: string): LiveEnvelope => ({
  status: 'ready',
  data,
  asOf,
  source,
});

/** Setup with every network still to connect, as the Backend fills it for a brand with none. */
function setupNothingConnected(template: LiveModule, asOf: string): LiveModule {
  const row = (key: string, name: string) => ({
    key,
    cells: {
      platform: { text: name },
      status: { badge: { label: 'Sin conectar', tone: 'warning' } },
      since: { text: '—' },
    },
    action: { kind: 'href', label: 'Abrir integraciones', value: '/settings/integrations' },
  });
  return {
    ...template,
    envelope: ready(
      {
        columns: [
          { key: 'platform', label: 'Red', kind: 'text' },
          { key: 'status', label: 'Estado', kind: 'badge' },
          { key: 'since', label: 'Desde', kind: 'date' },
        ],
        rows: [
          row('google_ads', 'Google Ads'),
          row('meta_ads', 'Meta Ads'),
          row('instagram', 'Instagram'),
        ],
      },
      asOf,
    ),
  };
}

/** A paid module whose Meta login expired: no read, only the way back (datos-al-dia §8). */
export const BROKEN_REASON = 'La conexión con Meta venció y hay que volver a conectarla.';
function brokenMeta(module: LiveModule): LiveModule {
  return {
    ...module,
    envelope: {
      status: 'missing',
      reasonCode: 'needs_integration',
      reason: BROKEN_REASON,
      fix: { label: 'Volver a conectar Meta', action: '/settings/integrations?platform=meta_ads' },
      source,
    },
  };
}

function ahoraModules(kind: AhoraKind): { modules: LiveModule[]; scene: AhoraScene } {
  if (kind === 'quiet') return { modules: ahoraScene('quiet', 'es').modules, scene: 'quiet' };
  if (kind === 'paused') return { modules: ahoraScene('paused', 'es').modules, scene: 'paused' };
  const morning = ahoraScene('morning', 'es').modules;
  if (kind === 'both') return { modules: morning, scene: 'morning' };
  if (kind === 'paid')
    return { modules: morning.filter((m) => !ORGANIC_TYPES.has(m.type)), scene: 'morning' };
  if (kind === 'organic')
    return { modules: morning.filter((m) => !PAID_TYPES.has(m.type)), scene: 'morning' };
  if (kind === 'broken')
    return {
      modules: morning.map((m) =>
        m.type === 'paid-budget-pacing' || m.type === 'fading-creative-alert' ? brokenMeta(m) : m,
      ),
      scene: 'morning',
    };
  // Neither: nothing connected and nothing posted; Setup says what to connect.
  const quiet = ahoraScene('quiet', 'es').modules;
  const setupTemplate = quiet.find((m) => m.type === 'home-setup');
  const competition = quiet.find((m) => m.type === 'competitor-new-ads-alert');
  if (!setupTemplate || !competition) throw new Error('live-flows: the quiet board changed');
  const brief: LiveModule = {
    ...morning[0],
    envelope: { status: 'missing', reasonCode: 'no_data', source },
  } as LiveModule;
  return {
    modules: [setupNothingConnected(setupTemplate, AHORA_SCENE_NOW.quiet), brief, competition],
    scene: 'quiet',
  };
}

// --- the tabs ------------------------------------------------------------------------------------

/** The Spanish brand's figures the numbers flow reads: 1,200 · $30,000 MXN · −10%. */
export const ES_FIGURES = {
  leads: 1_200,
  spend: 30_000,
  costDelta: -10,
} as const;

function figuresStrip(): LiveModule {
  const [template] = galleryTabModules('es', 'paid');
  if (!template) throw new Error('live-flows: the gallery has no paid tab');
  const data = {
    window: 'Últimos 30 días',
    figures: [
      { label: 'Contactos', value: ES_FIGURES.leads, unit: 'count' },
      { label: 'Inversión', value: ES_FIGURES.spend, unit: 'currency', currency: 'MXN' },
      {
        label: 'Costo por contacto',
        value: 25,
        unit: 'currency',
        currency: 'MXN',
        delta: {
          value: ES_FIGURES.costDelta,
          kind: 'percent',
          direction: 'down',
          good: true,
          versus: 'vs 30 días anteriores',
        },
      },
    ],
  };
  return {
    ...template,
    type: 'paid-account-kpis',
    archetype: 'kpi_strip',
    title: 'La cuenta en 30 días',
    size: 'L',
    envelope: ready(data, AT),
  };
}

/** The «Canales pagos» tab: the channels table, the 30-day strip and eight parts below it. */
function paidTabModules(): LiveModule[] {
  const [channels] = galleryTabModules('es', 'paid');
  if (!channels) throw new Error('live-flows: the gallery has no paid tab');
  const strip = figuresStrip();
  const below = [
    'Campañas principales',
    'Anuncios principales',
    'Ritmo de presupuesto',
    'Google: campañas principales',
    'Conjuntos principales',
    'Públicos',
    'Ubicaciones',
    'Costo por día',
  ].map(
    (title, index): LiveModule => ({
      ...strip,
      type: index % 2 === 0 ? 'opt-portfolios' : 'paid-ad-table',
      archetype: 'kpi_strip',
      title,
      size: 'L',
      envelope: ready(
        {
          window: 'Últimos 30 días',
          figures: [
            { label: 'Contactos', value: 100 + index * 10, unit: 'count' },
            { label: 'Inversión', value: 2_000 + index * 500, unit: 'currency', currency: 'MXN' },
          ],
        },
        AT,
      ),
    }),
  );
  return [channels, strip, ...below];
}

function tabModules(tab: LiveTabKey): LiveModule[] {
  if (tab === 'paid') return paidTabModules();
  return galleryTabModules('es', tab);
}

const STARTERS: Array<{ name: string; tab: LiveTabKey }> = [
  { name: 'Canales pagos', tab: 'paid' },
  { name: 'Orgánico', tab: 'organic' },
  { name: 'Creativos', tab: 'creative' },
];
export const PROJECT_TABS = ['Lanzamiento de enero', 'Prueba de precios', 'Temporada de verano'];

// --- Ejecutar ------------------------------------------------------------------------------------

export type ExecuteViews = Record<ExecutionListView, Execution[]>;

/** The Ejecutar fixtures, on the brand (built once per process: their ids count up). */
function executeViewsOf(brandId: string): ExecuteViews {
  const on = (list: Execution[]) => list.map((one) => ({ ...one, brandId }));
  return {
    active: on(activeExecutions()),
    history: on(historyExecutions()),
    week: on(weekExecutions()),
    blockers: on(blockerExecutions()),
  };
}

// --- the scenario ----------------------------------------------------------------------------------

type Init = {
  n: number;
  key: string;
  ahora: AhoraKind;
  pause?: LiveNowPause;
  health?: LiveSuggestHealthResponse;
  /** false: the Backend has not opened Live to this brand (every Live route: 403 live_not_enabled). */
  live?: boolean;
  /** The person's role on the brand (default owner); a client is a viewer. */
  role?: 'owner' | 'viewer';
  /** Continuum staff. */
  staff?: boolean;
};

/** What the Backend answers on every Live route for a brand off the allowlist. */
const liveNotEnabled = (): MockAnswer => ({
  status: 403,
  body: JSON.stringify({
    error: 'live_not_enabled',
    message: 'Live is not enabled for this brand.',
  }),
  mocked: true,
});

const NO_HEALTH: LiveSuggestHealthResponse = { lights: [], affectedModules: [] };

function brandScenario(init: Init): Scenario {
  const { n } = init;
  const role = init.role ?? 'owner';
  const user: MockUser = {
    id: e2eUserId(n),
    email: `${role}-${n}@example.test`,
    uiLocale: 'es',
    ...(init.staff ? { staff: true } : {}),
  };
  const brand = { id: e2eBrandId(n), name: 'Estudio Demo' };
  const { modules: drawn, scene } = ahoraModules(init.ahora);
  const clock = AHORA_SCENE_NOW[scene];
  const nowId = e2eCanvasId(n, 0);
  const modules = drawn.map((module) => placed(module, brand.id, nowId, module.updatedAt));
  const order = modules.map((module) => module.id);
  const ahora = buildLiveAhoraPlan({
    modules,
    order,
    now: Date.parse(clock),
    timeZone: AHORA_TIME_ZONE,
    lastSeen: null,
  });
  const now: LiveNowResponse = {
    canvas: canvasOf(brand.id, nowId, 'Now', 'now', order),
    modules,
    ahora,
    ...(init.pause ? { pause: init.pause } : {}),
  };

  const tab = (
    slot: number,
    name: string,
    list: LiveModule[],
    createdBy: string | null,
    key?: LiveTabKey,
  ) => {
    const id = e2eCanvasId(n, slot);
    const mods = list.map((module, index) => ({
      ...placed(module, brand.id, id, clock),
      id: e2eModuleId(n, slot, index),
    }));
    const canvas = canvasOf(
      brand.id,
      id,
      name,
      'saved',
      mods.map((m) => m.id),
      createdBy,
    );
    const response: LiveNowResponse = {
      canvas,
      modules: mods,
      ...(key ? { headline: liveTabHeadline({ tab: key, modules: mods, locale: 'es' }) } : {}),
    };
    return { canvas, response };
  };
  // A paused brand's paid parts come refused (planGate); a broken Meta login breaks the paid tab's
  // 30-day strip the same way it breaks Ahora's pacing.
  const starterModules = (key: LiveTabKey) => {
    const list = tabModules(key);
    if (init.pause && key === 'paid') return list.map((m) => pausedForPayment(m, 'es'));
    if (init.ahora === 'broken' && key === 'paid')
      return list.map((m) => (m.type === 'paid-account-kpis' ? brokenMeta(m) : m));
    return list;
  };
  const tabs = [
    ...STARTERS.map((starter, index) =>
      tab(index + 1, starter.name, starterModules(starter.tab), null, starter.tab),
    ),
    ...PROJECT_TABS.map((name, index) => tab(index + 4, name, tabModules('organic'), user.id)),
  ];
  const executions = executeViewsOf(brand.id);
  const pause = init.pause ?? null;
  const health = init.health ?? NO_HEALTH;

  return {
    key: init.key,
    user,
    brand,
    clock,
    now,
    tabs,
    executions,
    rest: (key, request) => {
      const table = key.slice(key.indexOf('.') + 1);
      if (table === 'rpc/app_shell') return appShell(brand, role);
      if (table === 'rpc/list_brand_ad_accounts') return [];
      if (table === 'rpc/brand_role') return role;
      if (table === 'rpc/has_brand_access') return true;
      if (table.startsWith('whats_new')) return [];
      if (table.startsWith('notifications')) return [];
      if (table.startsWith('strategic_analysis_runs')) return [];
      if (table.startsWith('projects')) return [];
      if (table.startsWith('brand_profiles')) {
        const row = { id: brand.id, name: brand.name, content_language: 'es' };
        return (request.headers.accept ?? '').includes('vnd.pgrst.object') ? row : [row];
      }
      return undefined;
    },
    api: (request) => {
      const path = request.url.pathname;
      const view = request.url.searchParams.get('view');
      if (init.live === false && path.startsWith('/api/live/')) return liveNotEnabled();
      switch (path) {
        case '/api/live/now':
          return now;
        case '/api/live/canvases':
          return { canvases: tabs.map((one) => one.canvas) };
        case '/api/live/pause':
          return { pause };
        case '/api/live/suggest/health':
          return health;
        case '/api/live/suggest/questions':
          return { questions: [], unread: [] };
        case '/api/live/suggest/modules':
          return { suggestions: [] };
        case '/api/live/suggestions':
          return { suggestions: [] };
        case '/api/live/scout/overnight':
          return { since: AT, firstVisit: false, findings: [], unread: false };
        case '/api/live/scout/watches':
          return { watches: [] };
        case '/api/live/actions/sync':
          return { sources: [], changed: 0 };
        case '/api/live/execute/executions':
          return listResponse(
            (view ?? 'active') as ExecutionListView,
            executions[(view ?? 'active') as ExecutionListView] ?? [],
          );
        case '/api/live/calllive':
          return { streams: [] };
        case '/api/live/calllive/boards':
          return { boards: [] };
        case '/api/agents/runs/active':
          return { runs: [] };
        case '/api/organic/agent/generations':
          return {
            summaries: [],
            window: { windowMinutes: 60, made: 0, completed: 0, failed: 0, running: 0 },
          };
        case '/api/live/vitals':
          return empty();
        case '/api/agents/jaina/chat/stream':
          // Nothing to resume.
          return empty();
        case '/api/live/projects':
        case '/api/live/suggest/summary':
        case '/api/live/actions':
        case '/api/live/actions/count':
        case '/api/live/context/meter':
        case '/api/onboarding/starter-kit':
        case '/api/media/client-render-jobs':
          return notDeployed();
      }
      const canvas = /^\/api\/live\/canvases\/([^/]+)$/.exec(path);
      if (canvas && request.method === 'GET') {
        if (canvas[1] === nowId) return now;
        return tabs.find((one) => one.canvas.id === canvas[1])?.response;
      }
      return undefined;
    },
  };
}

/** The owner's brand paused for non-payment: the card failed on the 20th, paid through the 26th. */
const PAUSE: LiveNowPause = {
  ...AHORA_PAUSE,
  payer: 'you',
  timeZone: AHORA_TIME_ZONE,
};

const SCENARIOS: Scenario[] = [
  brandScenario({ n: 1, key: 'both', ahora: 'both' }),
  brandScenario({ n: 2, key: 'paid-only', ahora: 'paid' }),
  brandScenario({ n: 3, key: 'organic-only', ahora: 'organic' }),
  brandScenario({ n: 4, key: 'neither', ahora: 'neither' }),
  brandScenario({ n: 5, key: 'quiet', ahora: 'quiet' }),
  brandScenario({ n: 6, key: 'paused', ahora: 'paused', pause: PAUSE }),
  brandScenario({
    n: 7,
    key: 'broken',
    ahora: 'broken',
    health: {
      lights: [
        {
          platform: 'meta_ads',
          label: { es: 'Meta Ads', en: 'Meta Ads' },
          status: 'token_expired',
          color: 'yellow',
          reconnect: { type: 'connect-platform-link', params: { platform: 'meta_ads' } },
        },
      ],
      affectedModules: [],
    },
  }),
  // A brand the Backend has not opened Live to, as its owner, as a client and as Continuum staff;
  // and a Live brand as a client.
  brandScenario({ n: 8, key: 'no-live', ahora: 'both', live: false }),
  brandScenario({ n: 9, key: 'no-live-client', ahora: 'both', live: false, role: 'viewer' }),
  brandScenario({ n: 10, key: 'no-live-staff', ahora: 'both', live: false, staff: true }),
  brandScenario({ n: 11, key: 'live-client', ahora: 'both', role: 'viewer' }),
];

export function scenarioByUserId(userId: string): Scenario | null {
  return SCENARIOS.find((scenario) => scenario.user.id === userId) ?? null;
}

export function scenario(key: string): Scenario {
  const found = SCENARIOS.find((one) => one.key === key);
  if (!found) throw new Error(`live-flows: no scenario ${key}`);
  return found;
}
