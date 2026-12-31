// Ahora's invented scenes for the Live gallery (`?kind=ahora&scene=…`) and its tests: a gym brand
// with Performance, Organic and the studio, on Wednesday 30 December 2026 in Mexico City, as the
// approved screens draw it (ahora-adaptativo.md S1 and S2). Every name, figure and id is invented;
// the module data is in the shapes the Backend stores, so Ahora's plan is the one the Backend would
// serve for it (buildLiveAhoraPlan, the same function).
//
//   morning    08:40 — S1: what is waiting, last night, the month closing, a tired ad, the studio
//   afternoon  16:20 — S2: 7 of the morning's 8 things done (the 2 drafts for tomorrow wait);
//              «Anoche» gone; the tired ad paused; the competition appears; the plan is the one
//              the reader gets on opening again after seeing the morning's order
//   pill       09:30 — the morning page still open when a competitor launches: «1 novedad arriba»
//
// Three more are boards the beta check of 2026-12-30 found on real brands, rebuilt with invented
// names and figures in the same shapes (which reads were in, which said what is missing):
//   first-open  09:18 — a paid + organic brand opened right after Now added Ahora's new modules:
//               the order once their first reads landed («Lo que espera de ti» first)
//   lacking     09:22 — an organic brand whose brief and paid reads only say what is missing: lines
//   quiet       09:18 — a quiet brand, one network still to connect: Setup is a line

import {
  buildLiveAhoraPlan,
  LIVE_RECOMMENDED_ACTIONS_TYPE,
  liveAhoraSeenOrder,
  type LiveActionsListResponse,
  type LiveAgent,
  type LiveAhoraPlan,
  type LiveEnvelope,
  type LiveInboxAction,
  type LiveModule,
  type LiveNowPause,
  type LiveTone,
  plannerDraftHref,
} from '@continuum/contracts';
import { liveCatalogArchetype, liveCatalogSize } from '@/lib/live/catalogIndex';
import type { GalleryLocale } from './fixtures';

export const AHORA_TIME_ZONE = 'America/Mexico_City';
/** The boards found on real brands (see the header), rebuilt without their data. */
export const AHORA_BOARD_SCENES = ['first-open', 'lacking', 'quiet'] as const;
export type AhoraBoardScene = (typeof AHORA_BOARD_SCENES)[number];
export const AHORA_SCENES = [
  'morning',
  'afternoon',
  'pill',
  'paused',
  ...AHORA_BOARD_SCENES,
] as const;
export type AhoraScene = (typeof AHORA_SCENES)[number];
const isBoard = (scene: AhoraScene): scene is AhoraBoardScene =>
  (AHORA_BOARD_SCENES as readonly string[]).includes(scene);

/** The scene's clock: 08:40, 16:20 and 09:30 local; the paused morning is 08:40 too. */
export const AHORA_SCENE_NOW: Record<AhoraScene, string> = {
  morning: '2026-12-30T14:40:00.000Z',
  afternoon: '2026-12-30T22:20:00.000Z',
  pill: '2026-12-30T15:30:00.000Z',
  paused: '2026-12-30T14:40:00.000Z',
  'first-open': '2026-12-30T15:18:58.000Z',
  lacking: '2026-12-30T15:22:10.000Z',
  quiet: '2026-12-30T15:18:10.000Z',
};

/**
 * The paused morning (S5): the card was declined on the 20th and the paid period ended on the
 * 26th. The paid modules come as the Backend serves them then: no read, only the refusal.
 */
export const AHORA_PAUSE: Omit<LiveNowPause, 'payer'> = {
  since: '2026-12-20T15:00:00.000Z',
  paidThrough: '2026-12-26T06:00:00.000Z',
  // The Backend's counts from stored rows (now/pauseSummary.ts): the campaigns as the last stored
  // sync, four days old, saw them.
  summary: {
    postsWaiting: 4,
    week: { from: '2026-12-28', to: '2027-01-03' },
    approvalsWaiting: 5,
    campaignsRunning: { count: 3, platforms: ['meta'], asOf: '2026-12-26T09:00:00.000Z' },
  },
};
// What the Backend's plan gate (App/live/catalog/planGate.ts) serves without its read for a locked
// brand: Scout and Optimizer's night (Performance Plus), the planner's week (Organic), and the reads
// of a paid account or network.
const PAID_TYPES = new Set([
  'watchman-paid-alert',
  'home-overnight',
  'planner-week-glance',
  'paid-budget-pacing',
  'fading-creative-alert',
  'home-creative',
  'organic-top-posts',
  'home-organic-week',
  'competitor-new-ads-alert',
]);
const PAYMENT_REQUIRED: Record<GalleryLocale, string> = {
  es: 'El último pago de la suscripción de esta marca no se pudo cobrar y su periodo pagado terminó.',
  en: "This brand's last subscription payment failed and its paid period ended.",
};
function waitingForPayment(module: LiveModule, locale: GalleryLocale): LiveModule {
  if (!PAID_TYPES.has(module.type)) return module;
  return pausedForPayment(module, locale);
}

/** A module as the Backend serves it to a locked brand: no read, only the refusal (planGate.ts). */
export function pausedForPayment(module: LiveModule, locale: GalleryLocale): LiveModule {
  return {
    ...module,
    envelope: {
      status: 'missing',
      reasonCode: 'payment_required',
      reason: PAYMENT_REQUIRED[locale],
      fix: {
        label: locale === 'es' ? 'Actualizar pago' : 'Update payment',
        action: '/settings/billing',
      },
      source,
    },
  };
}

const BRAND = '00000000-0000-4000-8000-00000000a110';
const CANVAS = '00000000-0000-4000-8000-0000000000a7';
const READER = '00000000-0000-4000-8000-0000000000e5';
const source = { surface: 'http', endpoint: '/gallery' } as const;

const ready = (data: unknown, asOf: string): LiveEnvelope => ({
  status: 'ready',
  data,
  asOf,
  source,
});
const nothing: LiveEnvelope = { status: 'missing', reasonCode: 'no_data', source };

/** A flat swatch with a figure's silhouette: a thumbnail that needs no network and no real ad. */
function swatch(hue: number): string {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="160" height="200"><defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="hsl(${hue} 60% 62%)"/><stop offset="1" stop-color="hsl(${hue} 55% 34%)"/></linearGradient></defs><rect width="160" height="200" fill="url(#g)"/><circle cx="112" cy="54" r="30" fill="hsl(${hue} 70% 80%)" opacity="0.45"/><circle cx="80" cy="74" r="15" fill="hsl(${hue} 40% 18%)"/><rect x="62" y="92" width="36" height="58" rx="12" fill="hsl(${hue} 40% 18%)"/><rect x="58" y="146" width="14" height="48" rx="6" fill="hsl(${hue} 40% 18%)"/><rect x="88" y="146" width="14" height="48" rx="6" fill="hsl(${hue} 40% 18%)"/></svg>`;
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}

/** The catalog titles of the types the scenes draw (the gallery does not load the catalog's). */
const TITLES: Record<string, { en: string; es: string }> = {
  'publish-failed-alert': { en: 'Posts that did not go out', es: 'Publicaciones que no salieron' },
  'watchman-paid-alert': { en: 'Scout alert', es: 'Alerta de Scout' },
  'home-overnight': { en: 'Last night', es: 'Anoche' },
  'paid-budget-pacing': { en: 'Spend pacing', es: 'Ritmo de gasto' },
  'fading-creative-alert': { en: 'Ads wearing out', es: 'Anuncios que se cansan' },
  'library-review-queue': { en: 'To review', es: 'Para revisar' },
  'home-creative': { en: 'Ads', es: 'Anuncios' },
  'organic-top-posts': { en: 'Posts', es: 'Publicaciones' },
  'planner-week-glance': { en: 'The week', es: 'La semana' },
  'home-organic-week': { en: 'Organic week', es: 'Semana orgánica' },
  'competitor-new-ads-alert': { en: 'New competitor ads', es: 'Anuncios nuevos de la competencia' },
  'home-setup': { en: 'Setup', es: 'Configuración' },
  'home-brief': { en: 'Jaina brief', es: 'Resumen de Jaina' },
  'organic-tiktok-account': { en: 'TikTok account', es: 'Cuenta de TikTok' },
};

let made = 0;
function idOf(seed: string): string {
  let hash = 11;
  for (const char of seed) hash = (hash * 31 + char.charCodeAt(0)) % 4_294_967_291;
  return `00000000-0000-4000-8000-${hash.toString(16).padStart(12, '0').slice(-12)}`;
}

function moduleOf(
  type: string,
  envelope: LiveEnvelope,
  locale: GalleryLocale,
  extra: Partial<LiveModule> = {},
): LiveModule {
  made += 1;
  const size = liveCatalogSize(type) ?? 'M';
  const at = '2026-12-29T12:00:00.000Z';
  return {
    id: idOf(`${type}:${extra.ownerUserId ?? 'base'}`),
    brandId: BRAND,
    canvasId: CANVAS,
    type,
    archetype: liveCatalogArchetype(type) ?? 'narrative',
    title: TITLES[type]?.[locale] ?? type,
    reason: '',
    origin: 'system',
    sessionRef: null,
    params: {},
    spec: { tool: type, args: {} },
    envelope,
    zone: size === 'L' || size === 'XL' ? 'focus' : 'rail',
    size,
    pinned: false,
    locked: false,
    state: 'active',
    turn: 0,
    createdAt: at,
    updatedAt: at,
    seq: made,
    layer: extra.ownerUserId ? 'personal' : 'base',
    ...extra,
  };
}

const mxn = (label: string, value: number, extra: Record<string, unknown> = {}) => ({
  label,
  value,
  unit: 'currency' as const,
  currency: 'MXN',
  ...extra,
});
const count = (label: string, value: number, extra: Record<string, unknown> = {}) => ({
  label,
  value,
  unit: 'count' as const,
  ...extra,
});

function brief(scene: AhoraScene, locale: GalleryLocale): LiveModule {
  const s = (en: string, es: string) => (locale === 'es' ? es : en);
  const afternoon = scene === 'afternoon';
  const versus = afternoon
    ? s('vs last Wednesday', 'vs miércoles pasado')
    : s('vs previous 30 days', 'vs 30 días anteriores');
  const data = afternoon
    ? {
        headline: s(
          'You paused «Video 15s» and today each trial class cost 8% less',
          'Pausaste «Video 15s» y hoy cada clase de prueba costó 8% menos',
        ),
        paragraphs: [
          s(
            'Today brought 46[1] trial classes at $131 MXN[2] each, with $6,030 MXN[3] spent.',
            'Hoy llegaron 46[1] clases de prueba a $131 MXN[2] cada una, con $6,030 MXN[3] invertidos.',
          ),
          s(
            'You did 7 of this morning’s 8 things. The month closes tomorrow, 2% under the spend plan.',
            'Hiciste 7 de las 8 cosas de esta mañana. Mañana cierra el mes y vas 2% abajo del plan de gasto.',
          ),
        ],
        figures: [
          count(s('Trial classes · today', 'Clases de prueba · hoy'), 46, {
            delta: { value: 9, kind: 'percent', direction: 'up', good: true, versus },
          }),
          mxn(s('Cost per class · today', 'Costo por clase · hoy'), 131, {
            delta: { value: -8, kind: 'percent', direction: 'down', good: true, versus },
          }),
          mxn(s('Spend · today', 'Inversión · hoy'), 6030, {
            delta: { value: -2, kind: 'percent', direction: 'down', good: null, versus },
          }),
        ],
        attribution: 'Jaina',
      }
    : {
        headline: s(
          'Trial classes rose 6%, but each one cost 4% more',
          'Las clases de prueba subieron 6%, pero cada una costó 4% más',
        ),
        paragraphs: [
          s(
            'You are at 1,312[1] of December’s 1,350 classes: at this pace you reach the goal tomorrow.',
            'Vas en 1,312[1] de las 1,350 clases de la meta de diciembre: a este ritmo llegas mañana.',
          ),
          s(
            'The higher cost, $142 MXN[2] a class, comes from Prospecting – Video 15s; $41,300 MXN[3] spent in 7 days.',
            'El alza del costo, $142 MXN[2] por clase, viene de Prospección – Video 15s; $41,300 MXN[3] invertidos en 7 días.',
          ),
        ],
        figures: [
          count(s('Trial classes', 'Clases de prueba'), 1312, {
            delta: { value: 6, kind: 'percent', direction: 'up', good: true, versus },
          }),
          mxn(s('Cost per trial class', 'Costo por clase de prueba'), 142, {
            delta: { value: 4, kind: 'percent', direction: 'up', good: false, versus },
          }),
          mxn(s('Spend · 7 days', 'Inversión · 7 días'), 41_300, {
            delta: {
              value: 8,
              kind: 'percent',
              direction: 'up',
              good: null,
              versus: s('vs previous 7 days', 'vs 7 días anteriores'),
            },
          }),
        ],
        attribution: 'Jaina',
      };
  return moduleOf('home-brief', ready(data, AHORA_SCENE_NOW[scene]), locale, {
    title: s('Jaina brief', 'Resumen de Jaina'),
    size: 'L',
  });
}

const PLANNER = '/organic?tab=planner';

/**
 * The posts that did not go out, as the Backend's failedPosts.ts serves them: one row per post (its
 * name in «»), a dead connection grouped by network, each with its one action. By the afternoon
 * LinkedIn is reconnected and the TikTok post rescheduled: nothing failed is left.
 */
function failedPosts(scene: AhoraScene, locale: GalleryLocale): LiveModule {
  const s = (en: string, es: string) => (locale === 'es' ? es : en);
  if (scene === 'afternoon') return moduleOf('publish-failed-alert', nothing, locale);
  const data = {
    severity: 'critical',
    headline: s('5 posts did not go out', '5 publicaciones no salieron'),
    items: [
      {
        id: 'draft-tiktok-1',
        title: s('«15-min challenge: day 1»', '«Reto 15 min: día 1»'),
        when: s('Wed 30 · 07:00', 'mié 30 · 07:00'),
        body: s(
          'TikTok limits posts from apps: move it to today',
          'TikTok limita las publicaciones desde apps: reprográmala para hoy',
        ),
        tone: 'bad',
        platform: 'tiktok',
        href: `${PLANNER}&draft=draft-tiktok-1`,
        action: { label: s('Reschedule', 'Reprogramar'), kind: 'href', value: PLANNER },
        draftIds: ['draft-tiktok-1'],
        dayId: '2026-12-30',
        time: '07:00',
        failure: {
          kind: 'tiktok_format',
          action: 'reschedule',
          tone: 'error',
          platform: 'tiktok',
          storedReason: null,
        },
      },
      {
        id: 'linkedin:connection_expired',
        title: s('LinkedIn · 3 posts', 'LinkedIn · 3 publicaciones'),
        when: s('Tue 29', 'mar 29'),
        body: s('The connection expired on Mon 28', 'La conexión venció el lun 28'),
        tone: 'bad',
        platform: 'linkedin',
        href: `${PLANNER}&draft=draft-linkedin-1`,
        action: {
          label: s('Reconnect LinkedIn', 'Reconectar LinkedIn'),
          kind: 'href',
          value: '/settings/integrations',
        },
        draftIds: ['draft-linkedin-1', 'draft-linkedin-2', 'draft-linkedin-3'],
        failure: {
          kind: 'connection_expired',
          action: 'reconnect',
          tone: 'error',
          platform: 'linkedin',
          storedReason: null,
        },
      },
      {
        id: 'draft-facebook-1',
        title: s('«January promo»', '«Promo enero»'),
        when: s('Tue 29 · 18:00', 'mar 29 · 18:00'),
        body: s(
          'We do not know if Facebook published it: check before posting it again',
          'No sabemos si Facebook la publicó: revisa antes de repetirla',
        ),
        tone: 'warning',
        platform: 'facebook',
        href: `${PLANNER}&draft=draft-facebook-1`,
        action: {
          label: s('Check in the planner', 'Revisar en el planner'),
          kind: 'href',
          value: PLANNER,
        },
        draftIds: ['draft-facebook-1'],
        dayId: '2026-12-29',
        time: '18:00',
        failure: {
          kind: 'unconfirmed',
          action: 'check_account',
          tone: 'unconfirmed',
          platform: 'facebook',
          storedReason: null,
        },
      },
    ],
  };
  return moduleOf('publish-failed-alert', ready(data, '2026-12-30T13:00:00.000Z'), locale);
}

const ACTION_AT = '2026-12-30T12:30:00.000Z';
const actionId = (seed: string) => idOf(`action:${seed}`);

function inboxAction(
  over: Partial<LiveInboxAction> & Pick<LiveInboxAction, 'id' | 'title' | 'target'>,
): LiveInboxAction {
  return {
    brandId: BRAND,
    origin: 'optimizer',
    sourceRef: { id: over.id },
    kind: 'other',
    before: [],
    after: [],
    projectedImpact: null,
    status: 'proposed',
    confirm: { tool: 'gallery', action: 'none', args: {} },
    writesPlatform: true,
    requiresAdmin: false,
    adminReasons: [],
    sessionRef: null,
    proposedBy: { agent: 'optimizer', userId: null },
    decidedBy: null,
    decidedAt: null,
    note: null,
    error: null,
    receipt: null,
    revertOf: null,
    revertedBy: null,
    expiresAt: null,
    createdAt: ACTION_AT,
    updatedAt: ACTION_AT,
    seq: 1,
    ...over,
  };
}

/**
 * The approval queue the scene's «Lo que espera de ti» reads (the inbox's pending Actions), in the
 * shapes the Backend's sources.ts files them: the Optimizer's pause (its own fields are its
 * recommendation's status and effect), a budget raise Jaina proposed in a conversation, two drafts
 * the planner holds for Thursday and a rule Claude asked for. By the afternoon only the drafts wait.
 */
export function ahoraSceneInbox(scene: AhoraScene, locale: GalleryLocale): LiveActionsListResponse {
  const s = (en: string, es: string) => (locale === 'es' ? es : en);
  const pause = inboxAction({
    id: actionId('pause'),
    kind: 'pause',
    title: s('Pause «Prospecting – Video 15s»', 'Pausar «Prospección – Video 15s»'),
    target: {
      platform: 'meta',
      level: 'ad',
      id: '120000000000001',
      name: s('Prospecting – Video 15s', 'Prospección – Video 15s'),
    },
    before: [{ label: s('Recommendation', 'Recomendación'), value: s('pending', 'pendiente') }],
    after: [
      { label: s('Recommendation', 'Recomendación'), value: s('approved', 'aprobada') },
      {
        label: s('Effect', 'Efecto'),
        value: s('The Optimizer pauses the ad', 'El Optimizer pausa el anuncio'),
      },
    ],
    projectedImpact: {
      text: s(
        'Each trial class costs $214 MXN on this ad, 51% above the rest',
        'Cada clase de prueba cuesta $214 MXN en este anuncio, 51% arriba del resto',
      ),
      figures: [{ label: s('per class', 'por clase'), value: -11, currency: 'MXN' }],
      source: 'optimizer.recommendations.evidence.estImpactPerDay',
    },
  });
  const budget = inboxAction({
    id: actionId('budget'),
    origin: 'chat',
    kind: 'budget',
    title: s('Raise «Carousel – Free class»', 'Subir «Carrusel – Clase gratis»'),
    target: {
      platform: 'meta',
      level: 'adset',
      id: '120000000000002',
      name: s('Carousel – Free class', 'Carrusel – Clase gratis'),
    },
    before: [{ label: s('Daily budget', 'Presupuesto diario'), value: '$1,200' }],
    after: [{ label: s('Daily budget', 'Presupuesto diario'), value: '$1,440' }],
    spendEffect: {
      label: s('Daily budget', 'Presupuesto diario'),
      before: 1200,
      after: 1440,
      delta: 240,
      currency: 'MXN',
      cadence: 'per_day',
    },
    projectedImpact: {
      text: s('It brings the most classes per peso', 'Es el que trae más clases por peso'),
      figures: [{ label: s('classes a week', 'clases por semana'), value: 38, unit: 'count' }],
      source: 'jaina.forecast',
    },
    sessionRef: { agent: 'jaina', sessionId: 'gallery-session-budget' },
    proposedBy: { agent: 'jaina', userId: READER },
  });
  const draft = (seed: string, name: string, at: string) =>
    inboxAction({
      id: actionId(seed),
      origin: 'organic',
      kind: 'schedule',
      title: name,
      target: { platform: 'instagram', level: 'post', id: `draft-${seed}`, name },
      before: [{ label: s('Status', 'Estado'), value: s('draft', 'borrador') }],
      after: [
        { label: s('Status', 'Estado'), value: s(`scheduled for ${at}`, `programado para ${at}`) },
      ],
      proposedBy: { agent: 'organic', userId: null },
    });
  const drafts = [
    draft('reel', s('Train 15 min', 'Entrena 15 min'), '2026-12-31 12:00'),
    draft('carousel', s('January challenge', 'Reto de enero'), '2026-12-31 18:00'),
  ];
  const rule = inboxAction({
    id: actionId('rule'),
    origin: 'chat',
    kind: 'watch_rule',
    title: s(
      'Warn me if cost per class passes $150',
      'Avisarme si el costo por clase pasa de $150',
    ),
    target: { platform: 'continuum', level: 'watchman', id: 'gallery-scout', name: 'Scout' },
    after: [{ label: s('Rule', 'Regla'), value: s('on', 'activa') }],
    writesPlatform: false,
    sessionRef: { agent: 'mcp', sessionId: 'gallery-session-rule' },
    proposedBy: { agent: 'mcp', userId: READER },
  });
  // The real boards: drafts waiting for approval, nothing else (none on the quiet one).
  const actions = isBoard(scene)
    ? scene === 'quiet'
      ? []
      : drafts
    : scene === 'afternoon'
      ? drafts
      : [pause, budget, ...drafts, rule];
  return {
    actions,
    pending: actions.length,
    access: { role: 'owner', canApprove: true, canApproveAdmin: true },
    sources: [],
  };
}

/**
 * What the queue already decided (the inbox's history view): by the afternoon the reader approved
 * the morning's seven changes and each was applied; in the morning only yesterday's are there.
 */
export function ahoraSceneHistory(
  scene: AhoraScene,
  locale: GalleryLocale,
): LiveActionsListResponse {
  // The real boards had no decided history to show.
  if (isBoard(scene))
    return {
      actions: [],
      pending: 0,
      access: { role: 'owner', canApprove: true, canApproveAdmin: true },
      sources: [],
    };
  const s = (en: string, es: string) => (locale === 'es' ? es : en);
  const done = (seed: string, title: string, decidedAt: string, session?: [LiveAgent, string]) =>
    inboxAction({
      id: actionId(`done-${seed}`),
      ...(session ? { sessionRef: { agent: session[0], sessionId: session[1] } } : {}),
      title,
      target: { platform: 'meta', level: 'ad', id: `done-${seed}`, name: title },
      status: 'executed',
      decidedBy: READER,
      decidedAt,
      receipt: {
        before: [],
        after: [],
        executedAt: decidedAt,
        summary: s('Read back on Meta', 'Leído de vuelta en Meta'),
        revertPayload: null,
        platformRef: `done-${seed}`,
      },
      updatedAt: decidedAt,
    });
  const today = [
    done(
      'pause',
      s('Pause «Prospecting – Video 15s»', 'Pausar «Prospección – Video 15s»'),
      '2026-12-30T15:02:00.000Z',
    ),
    done(
      'budget',
      s('Raise «Carousel – Free class»', 'Subir «Carrusel – Clase gratis»'),
      '2026-12-30T15:03:00.000Z',
    ),
    done(
      'rule',
      s('Warn me if cost per class passes $150', 'Avisarme si el costo por clase pasa de $150'),
      '2026-12-30T15:12:00.000Z',
      ['mcp', 'gallery-session-rule'],
    ),
    done(
      'story',
      s('Pause «Retargeting – Story 6s»', 'Pausar «Remarketing – Historia 6s»'),
      '2026-12-30T16:10:00.000Z',
    ),
    done(
      'image',
      s('Lower «Prospecting – Image»', 'Bajar «Prospección – Imagen»'),
      '2026-12-30T16:12:00.000Z',
    ),
    done(
      'lookalike',
      s('Widen «Lookalike 2%»', 'Ampliar «Similar 2%»'),
      '2026-12-30T18:40:00.000Z',
    ),
    done(
      'promo',
      s('Pause «Promo – December»', 'Pausar «Promo – Diciembre»'),
      '2026-12-30T19:30:00.000Z',
    ),
  ];
  const yesterday = [
    done(
      'copy',
      s('Pause «Copy B – Offer»', 'Pausar «Copy B – Oferta»'),
      '2026-12-29T18:20:00.000Z',
      ['mcp', 'gallery-session-compare'],
    ),
  ];
  const actions = scene === 'afternoon' ? [...today, ...yesterday] : yesterday;
  return {
    actions,
    pending: 0,
    access: { role: 'owner', canApprove: true, canApproveAdmin: true },
    sources: [],
  };
}

/** «Acciones recomendadas» as the Backend's actions/mapper.ts stores it: the queue as a feed. */
function recommendedActions(scene: AhoraScene, locale: GalleryLocale): LiveModule {
  const { actions } = ahoraSceneInbox(scene, locale);
  const data = {
    items: actions.map((action) => ({
      id: action.id,
      at: action.createdAt,
      title: action.title,
      actor: action.proposedBy.agent,
      kind: action.kind,
      tone: action.requiresAdmin ? 'warning' : 'info',
    })),
  };
  return moduleOf(LIVE_RECOMMENDED_ACTIONS_TYPE, ready(data, ACTION_AT), locale, {
    title: locale === 'es' ? 'Acciones recomendadas' : 'Recommended actions',
  });
}

function scoutAlert(scene: AhoraScene, locale: GalleryLocale): LiveModule {
  const s = (en: string, es: string) => (locale === 'es' ? es : en);
  if (scene === 'afternoon') return moduleOf('watchman-paid-alert', nothing, locale);
  const data = {
    severity: 'warning',
    headline: s('Cost per class passed your rule', 'El costo por clase pasó tu regla'),
    body: s(
      '$160 MXN on Prospecting; your rule warns above $150 MXN',
      '$160 MXN en Prospección; tu regla avisa arriba de $150 MXN',
    ),
    observed: mxn(s('Cost per class', 'Costo por clase'), 160),
    threshold: mxn(s('Your rule', 'Tu regla'), 150),
    firedAt: '2026-12-30T13:10:00.000Z',
  };
  return moduleOf('watchman-paid-alert', ready(data, '2026-12-30T13:10:00.000Z'), locale, {
    origin: 'watchman',
  });
}

function overnight(locale: GalleryLocale): LiveModule {
  const s = (en: string, es: string) => (locale === 'es' ? es : en);
  const data = {
    items: [
      {
        id: 'night-1',
        at: '2026-12-30T08:00:00.000Z',
        title: s(
          'The Optimizer lowered «Remarketing – Video» from $900 to $800 a day',
          'El Optimizer bajó «Remarketing – Video» de $900 a $800 diarios',
        ),
        body: s(
          'Your cost-per-class rule · can be undone',
          'Tu regla de costo por clase · se puede deshacer',
        ),
        actor: 'Optimizer',
        entity: {
          level: 'adset',
          id: 'gallery-remarketing-video',
          name: s('Remarketing – Video', 'Remarketing – Video'),
          platform: 'meta',
        },
      },
      {
        id: 'night-2',
        at: '2026-12-30T12:00:00.000Z',
        title: s(
          '2 of the 3 morning posts went out',
          'Salieron 2 de las 3 publicaciones de la mañana',
        ),
        body: s(
          'The TikTok one is in «Waiting on you»',
          'La de TikTok está en «Lo que espera de ti»',
        ),
        actor: 'Planner',
      },
      {
        id: 'night-3',
        at: '2026-12-30T12:40:00.000Z',
        title: s(
          'Meta approved 2 new ads of «HIIT launch»',
          'Meta aprobó 2 anuncios nuevos de «Lanzamiento HIIT»',
        ),
        body: s('They start spending today at 9:00', 'Empiezan a gastar hoy a las 9:00'),
        actor: 'Meta',
        entity: {
          level: 'campaign',
          id: 'gallery-hiit-launch',
          name: s('HIIT launch', 'Lanzamiento HIIT'),
          platform: 'meta',
        },
      },
    ],
  };
  return moduleOf('home-overnight', ready(data, '2026-12-30T13:00:00.000Z'), locale);
}

function pacing(scene: AhoraScene, locale: GalleryLocale): LiveModule {
  const s = (en: string, es: string) => (locale === 'es' ? es : en);
  const afternoon = scene === 'afternoon';
  const data = {
    columns: [
      { key: 'scope', label: s('Account', 'Cuenta'), kind: 'text' },
      { key: 'spent', label: s('Spent', 'Gastado'), kind: 'figure', align: 'end' },
      { key: 'projected', label: s('Closes at', 'Cierra en'), kind: 'figure', align: 'end' },
      { key: 'plan', label: s('Plan', 'Plan'), kind: 'figure', align: 'end' },
      { key: 'status', label: s('Pace', 'Ritmo'), kind: 'badge' },
    ],
    rows: [
      {
        key: 'account:all',
        cells: {
          scope: { text: s('All accounts', 'Todas las cuentas') },
          spent: { figure: mxn(s('Spent', 'Gastado'), afternoon ? 179_900 : 174_600) },
          projected: { figure: mxn(s('Closes at', 'Cierra en'), afternoon ? 182_300 : 180_400) },
          plan: { figure: mxn('Plan', 186_000) },
          status: {
            badge: {
              label: afternoon ? s('2% under', '2% abajo') : s('3% under', '3% abajo'),
              tone: 'warning',
            },
          },
        },
      },
      {
        key: 'account:meta',
        cells: {
          scope: { text: 'Meta' },
          spent: { figure: mxn(s('Spent', 'Gastado'), afternoon ? 131_200 : 127_400) },
          projected: { figure: mxn(s('Closes at', 'Cierra en'), afternoon ? 133_000 : 131_600) },
          plan: { figure: mxn('Plan', 134_000) },
          status: { badge: { label: s('On plan', 'En plan'), tone: 'good' } },
        },
      },
      {
        key: 'account:google',
        cells: {
          scope: { text: 'Google' },
          spent: { figure: mxn(s('Spent', 'Gastado'), afternoon ? 48_700 : 47_200) },
          projected: { figure: mxn(s('Closes at', 'Cierra en'), afternoon ? 49_300 : 48_800) },
          plan: { figure: mxn('Plan', 52_000) },
          status: { badge: { label: s('6% under', '6% abajo'), tone: 'warning' } },
        },
      },
    ],
  };
  return moduleOf('paid-budget-pacing', ready(data, AHORA_SCENE_NOW[scene]), locale);
}

/** «Anuncios que se cansan» as the Backend's creative/strategy.ts fills it: the worst fading ad that
 *  still spends (its spend, the verdict's reason, swap or ask); by the afternoon none is. */
function fading(scene: AhoraScene, locale: GalleryLocale): LiveModule {
  const s = (en: string, es: string) => (locale === 'es' ? es : en);
  const asOf = '2026-12-30T12:00:00.000Z';
  const name = s('Prospecting – Video 15s', 'Prospección – Video 15s');
  const data =
    scene === 'afternoon'
      ? {
          severity: 'info',
          headline: s(
            'No spend is going to fading or kill-verdict ads',
            'Ninguna inversión va a anuncios en caída o por pausar',
          ),
          observed: count(s('Ads with spend', 'Anuncios con inversión'), 11),
        }
      : {
          severity: 'warning',
          headline: s('1 fading ad is still spending', '1 anuncio en caída sigue gastando'),
          body: s(
            'Frequency 4.6 and cost per class up 18% in 7 days, still spending.',
            'Frecuencia 4.6 y costo por clase 18% más alto en 7 días, y sigue gastando.',
          ),
          observed: mxn(s('Spend · 7 days', 'Inversión · 7 días'), 6_240, { asOf }),
          entity: { level: 'ad', id: 'ad-video-15s', name, platform: 'meta' },
          firedAt: asOf,
          // The Backend's case (creative/strategy.ts fadingFigures): the stored spotlight's ad.
          thumbnailUrl: swatch(212),
          figures: [
            count(s('Frequency', 'Frecuencia'), 4.6, {
              note: s('times per person', 'veces por persona'),
              asOf,
            }),
            mxn(s('Cost per trial class', 'Costo por clase de prueba'), 214, { asOf }),
            {
              label: s('Running', 'Activo'),
              value: 24,
              unit: 'days',
              note: s('seen since Dec 6', 'visto desde el 6 dic'),
            },
          ],
          actions: [
            {
              label: s('Swap the creative', 'Cambiar el creativo'),
              kind: 'execute',
              value: 'swap-ad-creative',
            },
            {
              label: s('Ask Jaina', 'Preguntar a Jaina'),
              kind: 'ask',
              value: s(`Should I pause ${name}?`, `¿Debería pausar ${name}?`),
            },
          ],
        };
  return moduleOf('fading-creative-alert', ready(data, asOf), locale);
}

/** «Tu estudio» as the Backend's creative/library.ts fills it: the Library's pieces in review. */
function studio(scene: AhoraScene, locale: GalleryLocale): LiveModule {
  const s = (en: string, es: string) => (locale === 'es' ? es : en);
  const n = scene === 'afternoon' ? 3 : 1;
  const data = {
    columns: [
      { key: 'asset', label: s('Asset', 'Pieza'), kind: 'text' },
      { key: 'kind', label: s('Kind', 'Tipo'), kind: 'badge' },
      {
        key: 'comments',
        label: s('Open comments', 'Comentarios abiertos'),
        kind: 'figure',
        align: 'end',
      },
      { key: 'added', label: s('Added', 'Agregada'), kind: 'date' },
    ],
    rows: [
      ...Array.from({ length: n }, (_, index) => ({
        key: `asset-${index + 1}`,
        cells: {
          asset: {
            text:
              n === 1
                ? s('Reel «15-minute routine»', 'Reel «Rutina de 15 min»')
                : s(`«Video 15s» variation ${index + 1}`, `Variación ${index + 1} de «Video 15s»`),
          },
          kind: { badge: { label: 'video', tone: 'neutral' } },
          comments: { figure: count(s('Open comments', 'Comentarios abiertos'), 0) },
          added: { date: '2026-12-30T15:00:00.000Z' },
        },
        action: { label: s('Review', 'Revisar'), kind: 'execute', value: 'review-decision' },
        thumbnailUrl: swatch(n === 1 ? 150 : 200 + index * 24),
      })),
      // The Backend's piece still being made (creative/library.ts): a render job, never «Lista».
      ...(scene === 'afternoon'
        ? []
        : [
            {
              key: 'making-job-1',
              cells: {
                asset: { text: s('Reel «New year challenge»', 'Reel «Reto de enero»') },
                making: {
                  badge: { label: s('Being made', 'Se está haciendo'), tone: 'info' },
                },
                added: { date: '2026-12-30T21:00:00.000Z' },
              },
            },
          ]),
    ],
  };
  return moduleOf('library-review-queue', ready(data, AHORA_SCENE_NOW[scene]), locale);
}

function topPieces(
  type: string,
  locale: GalleryLocale,
  hues: number[],
  fresh: boolean,
  scene: AhoraScene,
): LiveModule {
  const s = (en: string, es: string) => (locale === 'es' ? es : en);
  const values =
    type === 'home-creative'
      ? [scene === 'afternoon' ? 214 : 186, 142, 96]
      : [12_400, 8_900, 6_100];
  const data = {
    orderedBy:
      type === 'home-creative'
        ? s('Trial classes, 7 days', 'Clases de prueba, 7 días')
        : s('Reach, 7 days', 'Alcance, 7 días'),
    items: hues.map((hue, index) => ({
      id: `${type}-${index + 1}`,
      kind: index === 1 ? 'image' : 'video',
      thumbnailUrl: swatch(hue),
      caption:
        type === 'home-creative'
          ? [s('Train 15 min', 'Entrena 15 min'), s('Free class', 'Clase gratis'), 'HIIT'][index]
          : [
              s('Year end', 'Fin de año'),
              s('Coach tips', 'Tips del coach'),
              s('Morning class', 'Clase de la mañana'),
            ][index],
      figures: [
        type === 'home-creative'
          ? count(s('Trial classes', 'Clases de prueba'), values[index] ?? 0)
          : count(s('Reach', 'Alcance'), values[index] ?? 0),
      ],
      ...(fresh && index === 0 ? { badge: { label: s('New #1', 'Nuevo 1.º'), tone: 'info' } } : {}),
    })),
  };
  return moduleOf(type, ready(data, '2026-12-30T12:00:00.000Z'), locale);
}

function plannerWeek(scene: AhoraScene, locale: GalleryLocale): LiveModule {
  const s = (en: string, es: string) => (locale === 'es' ? es : en);
  // The Backend's words and tones per state (catalog/organic/weekGlance.ts) and its link to the
  // planner open on each post.
  const done = { status: s('Published', 'Publicada'), tone: 'good' } as const;
  const failed = { status: s('Did not go out', 'No salió'), tone: 'bad' } as const;
  const unsure = { status: s('Unconfirmed', 'Sin confirmar'), tone: 'warning' } as const;
  const set = { status: s('Scheduled', 'Programada'), tone: 'info' } as const;
  const draft = { status: s('Draft', 'Borrador'), tone: 'neutral' } as const;
  const afternoon = scene === 'afternoon';
  const post = (
    id: string,
    date: string,
    time: string,
    title: string,
    channel: string,
    stand: { status: string; tone: LiveTone },
    hue: number | null = null,
  ) => ({
    id,
    date,
    time,
    title,
    channel,
    // The Backend's picture is the post's first stored image; a video has none (weekGlance.ts).
    ...(hue === null ? {} : { thumbnailUrl: swatch(hue) }),
    ...stand,
    action: {
      label: s('Open in the planner', 'Abrir en el planner'),
      kind: 'href' as const,
      value: plannerDraftHref(`gallery-${id}`, { weekStartId: '2026-12-28' }),
    },
  });
  const events = [
    post(
      'w-1',
      '2026-12-28',
      '10:00',
      s('Group classes', 'Clases en grupo'),
      'instagram',
      done,
      28,
    ),
    post(
      'w-2',
      '2026-12-28',
      '19:00',
      s('3 on LinkedIn', '3 de LinkedIn'),
      'linkedin',
      failed,
      340,
    ),
    post(
      'w-3',
      '2026-12-29',
      '19:00',
      s('15-min challenge', 'Reto 15 min'),
      'tiktok',
      afternoon ? done : failed,
    ),
    post('w-9', '2026-12-29', '20:00', s('January promo', 'Promo enero'), 'facebook', unsure, 340),
    post(
      'w-4',
      '2026-12-30',
      '12:00',
      s('Train 15 min', 'Entrena 15 min'),
      'instagram',
      afternoon ? done : set,
      212,
    ),
    post(
      'w-5',
      '2026-12-30',
      '18:00',
      s('Your first class', 'Tu primera clase'),
      'facebook',
      set,
      150,
    ),
    post(
      'w-6',
      '2026-12-31',
      '12:00',
      s('Train 15 min reel', 'Reel «Entrena 15 min»'),
      'instagram',
      draft,
      265,
    ),
    post(
      'w-7',
      '2026-12-31',
      '18:00',
      s('«New year» carousel', 'Carrusel «Reto de enero»'),
      'instagram',
      draft,
      120,
    ),
    post('w-8', '2027-01-01', '10:00', s('New year', 'Año nuevo'), 'tiktok', set),
  ];
  return moduleOf(
    'planner-week-glance',
    ready({ from: '2026-12-28', to: '2027-01-03', events }, AHORA_SCENE_NOW[scene]),
    locale,
  );
}

function organicWeek(locale: GalleryLocale): LiveModule {
  const s = (en: string, es: string) => (locale === 'es' ? es : en);
  const versus = s('vs last week', 'vs semana anterior');
  // Four figures with their changes, as the place draws a read that has them: reach and
  // interactions against last week, what went out of what was planned (the Backend's «9 de 15 · 6
  // no salieron», homeTiles organicWeekToKpiStrip) and new followers. Today's Backend read carries
  // no week-over-week change and no followers (no stored follower history): Ahora shows what it has.
  const read = '2026-12-30';
  const until = '2027-01-03';
  const data = {
    window: '2026-12-28 – 2027-01-03',
    figures: [
      count(s('Reach', 'Alcance'), 48_200, {
        asOf: read,
        delta: { value: 9, kind: 'percent', direction: 'up', good: true, versus },
      }),
      count(s('Interactions', 'Interacciones'), 3140, {
        asOf: read,
        delta: { value: 4, kind: 'percent', direction: 'up', good: true, versus },
      }),
      count(s('Published', 'Publicadas'), 9, {
        outOf: 15,
        note: s('6 did not go out', '6 no salieron'),
        asOf: until,
      }),
      count(s('New followers', 'Seguidores nuevos'), 212, {
        asOf: read,
        delta: { value: -3, kind: 'percent', direction: 'down', good: false, versus },
      }),
      count(s('Scheduled', 'Programadas'), 4, { asOf: until }),
      count(s('Drafts', 'Borradores'), 2, { asOf: until }),
    ],
  };
  return moduleOf('home-organic-week', ready(data, '2026-12-30T12:00:00.000Z'), locale);
}

function competition(scene: AhoraScene, locale: GalleryLocale): LiveModule {
  const s = (en: string, es: string) => (locale === 'es' ? es : en);
  const launched = scene === 'morning' ? 0 : 2;
  // The Backend's shape (competition/mappers.ts): always info, the competitor named, «Ver la pared».
  const data = {
    severity: 'info',
    headline:
      launched > 0
        ? s('A competitor launched 2 ads', 'Un competidor lanzó 2 anuncios')
        : s('Nothing new since Monday', 'Nada nuevo desde el lunes'),
    ...(launched > 0
      ? {
          body: s(
            'Both offer a free first class, like yours.',
            'Los dos ofrecen la primera clase gratis, como la tuya.',
          ),
        }
      : {}),
    observed: count(s('New ads', 'Anuncios nuevos'), launched),
    firedAt: '2026-12-30T00:00:00.000Z',
    // The Backend's newest ads (competition/mappers.ts newestAds): a stored picture for an image
    // ad, none for a video.
    ...(launched > 0
      ? {
          items: [
            {
              id: 'gallery-ad-1',
              title: s('A competitor', 'Un competidor'),
              body: s('«January with no sign-up fee»', '«Enero sin inscripción»'),
              tone: 'neutral',
              thumbnailUrl: swatch(340),
            },
            {
              id: 'gallery-ad-2',
              title: s('A competitor', 'Un competidor'),
              body: s('«Group classes 2-for-1»', '«Clases en grupo 2×1»'),
              tone: 'neutral',
            },
          ],
        }
      : {}),
    ...(launched > 0
      ? {
          entity: {
            level: 'competitor',
            id: 'gallery-competitor',
            name: s('A competitor', 'Un competidor'),
          },
          actions: [
            {
              label: s('Open the wall', 'Ver la pared'),
              kind: 'ask',
              value: s(
                'Show me the competitor wall, ordered by days running.',
                'Muéstrame la pared de la competencia, ordenada por días activos.',
              ),
            },
          ],
        }
      : {}),
  };
  return moduleOf('competitor-new-ads-alert', ready(data, AHORA_SCENE_NOW[scene]), locale);
}

/**
 * The reader's own questions («Tus preguntas», always last), as approved S1 lists them: Claude's
 * question whose rule waits for approval, two of Jaina's with nothing to apply, yesterday's
 * comparison whose change was applied on Meta, and eight older ones (12 in all).
 */
type GalleryQuestion = {
  seed: string;
  agent: 'jaina' | 'mcp';
  session: string;
  at: string;
  title: [string, string];
  asked: [string, string];
  headline: [string, string];
};
const QUESTIONS: GalleryQuestion[] = [
  {
    seed: 'tired-ad',
    agent: 'mcp',
    session: 'gallery-session-rule',
    at: '2026-12-30T14:37:00.000Z',
    title: ['Why did cost per class rise?', '¿Por qué subió el costo por clase?'],
    asked: [
      'Why did cost per trial class rise this week?',
      '¿Por qué subió el costo por clase de prueba esta semana?',
    ],
    headline: [
      'One tired ad lifts the whole campaign',
      'Un anuncio cansado encarece toda la campaña',
    ],
  },
  {
    seed: 'top-campaign',
    agent: 'jaina',
    session: 'gallery-session-top',
    at: '2026-12-30T14:20:00.000Z',
    title: ['Campaigns by trial classes', 'Campañas por clases de prueba'],
    asked: [
      'Which campaign brings the most trial classes?',
      '¿Qué campaña trae más clases de prueba?',
    ],
    headline: ['Retargeting – Carousel, by far', 'Remarketing – Carrusel, por mucho'],
  },
  {
    seed: 'month-pace',
    agent: 'jaina',
    session: 'gallery-session-pace',
    at: '2026-12-30T13:40:00.000Z',
    title: ['Month spend', 'Gasto del mes'],
    asked: ['How is the month’s spend going?', '¿Cómo viene el gasto del mes?'],
    headline: ['3% under the plan', 'Va 3% abajo del plan'],
  },
  {
    seed: 'meta-google',
    agent: 'mcp',
    session: 'gallery-session-compare',
    at: '2026-12-29T18:00:00.000Z',
    title: ['Meta and Google in December', 'Meta y Google en diciembre'],
    asked: ['Compare Meta and Google in December', 'Compara Meta y Google en diciembre'],
    headline: ['Google costs 10% less per class', 'Google cuesta 10% menos por clase'],
  },
  ...(
    [
      [
        'best-day',
        '2026-12-28T17:00:00.000Z',
        ['Which day performs best?', '¿Qué día rinde más?'],
        ['Tuesdays bring the most classes', 'Los martes traen más clases'],
      ],
      [
        'best-format',
        '2026-12-28T15:30:00.000Z',
        ['Which format works best on organic?', '¿Qué formato funciona mejor en orgánico?'],
        ['Carousels beat videos on saves', 'El carrusel gana al video en guardados'],
      ],
      [
        'january',
        '2026-12-27T19:10:00.000Z',
        ['When does the January campaign start?', '¿Cuándo empieza la campaña de enero?'],
        ['The January campaign starts on the 2nd', 'La campaña de enero arranca el 2'],
      ],
      [
        'competitors',
        '2026-12-27T16:45:00.000Z',
        ['What are competitors doing?', '¿Qué está haciendo la competencia?'],
        ['Three competitor ads with a 2×1', 'Tres anuncios de tu competencia con 2×1'],
      ],
      [
        'organic-week',
        '2026-12-26T18:20:00.000Z',
        ['How is organic going this week?', '¿Cómo va el orgánico esta semana?'],
        ['Organic reach rose 9%', 'El alcance orgánico subió 9%'],
      ],
      [
        'sources',
        '2026-12-25T17:05:00.000Z',
        ['Where do trial classes come from?', '¿De dónde vienen las clases de prueba?'],
        ['Meta brings 70% of the classes', 'Meta trae 70% de las clases'],
      ],
      [
        'stories',
        '2026-12-24T16:00:00.000Z',
        ['Is it worth investing in stories?', '¿Conviene invertir en historias?'],
        ['Stories cost less per click', 'Las historias cuestan menos por clic'],
      ],
      [
        'budget',
        '2026-12-23T15:15:00.000Z',
        ['Will we spend the whole budget?', '¿Vamos a gastar todo el presupuesto?'],
        ['December closes near the plan', 'Diciembre cierra cerca del plan'],
      ],
    ] as const
  ).map(([seed, at, asked, headline]) => ({
    seed,
    agent: 'jaina' as const,
    session: `gallery-session-${seed}`,
    at,
    title: [asked[0], asked[1]] as [string, string],
    asked: [asked[0], asked[1]] as [string, string],
    headline: [headline[0], headline[1]] as [string, string],
  })),
];

function questions(locale: GalleryLocale): LiveModule[] {
  const pick = ([en, es]: readonly [string, string]) => (locale === 'es' ? es : en);
  return QUESTIONS.map((question, index) =>
    moduleOf(
      'paid-account-read',
      ready(
        {
          headline: pick(question.headline),
          paragraphs: [
            pick([
              'Prospecting – Video 15s carries 38% of the spend and its cost per class rose 18% in 7 days.',
              'Prospección – Video 15s lleva 38% del gasto y su costo por clase subió 18% en 7 días.',
            ]),
          ],
          attribution: question.agent === 'mcp' ? 'Claude' : 'Jaina',
        },
        question.at,
      ),
      locale,
      {
        id: idOf(`question:${question.seed}`),
        archetype: 'narrative',
        title: pick(question.title),
        origin: question.agent,
        sessionRef: { agent: question.agent, sessionId: question.session },
        turn: index + 1,
        ownerUserId: READER,
        createdAt: question.at,
        updatedAt: question.at,
        spec: { tool: 'paid-account-read', args: {}, asked: pick(question.asked) },
      },
    ),
  );
}

/** The scene's canvas: Ahora's base modules (in their seeded order), then the reader's question. */
export function ahoraSceneModules(scene: AhoraScene, locale: GalleryLocale): LiveModule[] {
  if (isBoard(scene)) return boardModules(scene, locale).landed;
  if (scene === 'paused')
    return ahoraSceneModules('morning', locale).map((module) => waitingForPayment(module, locale));
  made = 0;
  const modules = [
    brief(scene, locale),
    failedPosts(scene, locale),
    scoutAlert(scene, locale),
    recommendedActions(scene, locale),
    overnight(locale),
    pacing(scene, locale),
    fading(scene, locale),
    studio(scene, locale),
    // A new ad leads the top 3 (what lifts this slot over the planner, C1); by the afternoon it has
    // 214 classes (S2: «214 · nuevo 1.º»).
    topPieces('home-creative', locale, [14, 252, 158], true, scene),
    topPieces('organic-top-posts', locale, [214, 330, 38], false, scene),
    plannerWeek(scene, locale),
    organicWeek(locale),
    competition(scene, locale),
    ...questions(locale),
  ];
  return modules;
}

/** Ahora's plan for a scene, as the Backend would serve it. */
export function ahoraScenePlan(
  scene: AhoraScene,
  locale: GalleryLocale,
  lastSeen: readonly string[] | null = null,
): { modules: LiveModule[]; order: string[]; plan: LiveAhoraPlan } {
  const modules = ahoraSceneModules(scene, locale);
  const order = modules.map((module) => module.id);
  const plan = buildLiveAhoraPlan({
    modules,
    order,
    now: Date.parse(AHORA_SCENE_NOW[scene]),
    timeZone: AHORA_TIME_ZONE,
    lastSeen,
  });
  return { modules, order, plan };
}

/**
 * What a scene draws: the plan the page holds and the plan its modules give now. The afternoon is
 * opened again after the morning's order was seen; the pill scene is the morning page still open.
 */
export function ahoraScene(
  scene: AhoraScene,
  locale: GalleryLocale,
): { modules: LiveModule[]; order: string[]; shown: LiveAhoraPlan; live: LiveAhoraPlan } {
  if (isBoard(scene)) return boardScene(scene, locale);
  const morning = ahoraScenePlan('morning', locale);
  if (scene === 'morning') return { ...morning, shown: morning.plan, live: morning.plan };
  if (scene === 'paused') {
    const paused = ahoraScenePlan('paused', locale);
    return { ...paused, shown: paused.plan, live: paused.plan };
  }
  if (scene === 'afternoon') {
    const afternoon = ahoraScenePlan('afternoon', locale, morning.plan.order);
    return { ...afternoon, shown: afternoon.plan, live: afternoon.plan };
  }
  const later = ahoraScenePlan('pill', locale, morning.plan.order);
  return { modules: later.modules, order: later.order, shown: morning.plan, live: later.plan };
}

// ---------------------------------------------------------------------------------------------
// The boards found on real brands on 2026-12-30, rebuilt with invented names and figures.

const missing = (reasonCode: string, reason: string, fix?: { label: string; action: string }) =>
  ({ status: 'missing', reasonCode, reason, ...(fix ? { fix } : {}), source }) as LiveEnvelope;
const firstRead: LiveEnvelope = { status: 'pending', reasonCode: 'job_running', source };

/** Setup as the Backend's settleSeeds fills it: one row per network, its state and since when. */
function setup(locale: GalleryLocale, toConnect: readonly string[]): LiveModule {
  const s = (en: string, es: string) => (locale === 'es' ? es : en);
  const networks: [string, string][] = [
    ['google_ads', 'Google Ads'],
    ['meta_ads', 'Meta Ads'],
    ['instagram', 'Instagram'],
  ];
  const data = {
    columns: [
      { key: 'platform', label: s('Network', 'Red'), kind: 'text' },
      { key: 'status', label: s('State', 'Estado'), kind: 'badge' },
      { key: 'since', label: s('Since', 'Desde'), kind: 'date' },
    ],
    rows: networks.map(([key, name]) =>
      toConnect.includes(key)
        ? {
            key,
            cells: {
              platform: { text: name },
              status: { badge: { label: s('Not connected', 'Sin conectar'), tone: 'warning' } },
              since: { text: '—' },
            },
            action: {
              kind: 'href',
              label: s('Open integrations', 'Abrir integraciones'),
              value: '/settings/integrations',
            },
          }
        : {
            key,
            cells: {
              platform: { text: name },
              status: { badge: { label: s('Connected', 'Conectada'), tone: 'good' } },
              since: { date: '2026-11-10T12:00:00.000Z' },
            },
          },
    ),
  };
  return moduleOf('home-setup', ready(data, '2026-12-30T15:18:01.000Z'), locale);
}

/** A planner week with drafts every day from today: «Lo que espera de ti» counts them (M5). */
function draftsWeek(locale: GalleryLocale, drafts: number): LiveModule {
  const s = (en: string, es: string) => (locale === 'es' ? es : en);
  const days = ['2026-12-30', '2026-12-31', '2027-01-01', '2027-01-02', '2027-01-03'];
  const published = ['2026-12-28', '2026-12-29'].map((date, index) => ({
    id: `p-${index}`,
    date,
    time: '10:00',
    title: s('Open class', 'Clase abierta'),
    channel: 'instagram',
    status: s('Published', 'Publicada'),
    tone: 'good',
  }));
  const events = Array.from({ length: drafts }, (_, index) => ({
    id: `d-${index}`,
    date: days[index % days.length] ?? '2026-12-30',
    time: '18:00',
    title: s(`Course tip ${index + 1}`, `Tip del curso ${index + 1}`),
    channel: 'instagram',
    status: s('Draft', 'Borrador'),
    tone: 'neutral',
  }));
  return moduleOf(
    'planner-week-glance',
    ready(
      { from: '2026-12-28', to: '2027-01-03', events: [...published, ...events] },
      '2026-12-30T15:18:00.000Z',
    ),
    locale,
  );
}

/**
 * A post from weeks ago that did not go out, as a stored read from before 2026-12-30 held it: a
 * row, waiting at 35 points, not urgent (U1 is 100 only within 48 h). Since then the Backend lists
 * only the last 14 days (owner 2026-12-30), so a fresh read leaves it out.
 */
function oldFailure(locale: GalleryLocale, network: 'instagram' | 'tiktok'): LiveModule {
  const s = (en: string, es: string) => (locale === 'es' ? es : en);
  const tiktok = network === 'tiktok';
  const item = tiktok
    ? {
        id: 'draft-old-tiktok',
        title: s('«Tip of the week: backups»', '«Tip de la semana: respaldos»'),
        when: s('Mon 30 Nov · 12:00', 'lun 30 nov · 12:00'),
        body: s(
          'We do not know if it went out. Check the account before posting it again.',
          'No sabemos si salió. Revisa la cuenta antes de volver a publicarla.',
        ),
        tone: 'warning',
        platform: 'tiktok',
        action: {
          kind: 'href',
          label: s('Check in the planner', 'Revisar en el planner'),
          value: PLANNER,
        },
        draftIds: ['draft-old-tiktok'],
        dayId: '2026-11-30',
        time: '12:00',
        failure: {
          kind: 'unconfirmed',
          action: 'check_account',
          tone: 'unconfirmed',
          platform: 'tiktok',
          storedReason: null,
        },
      }
    : {
        id: 'draft-old-instagram',
        title: s('«October open class»', '«Clase abierta de octubre»'),
        when: s('Mon 19 Oct · 10:00', 'lun 19 oct · 10:00'),
        body: s('Meta asked for its permissions again', 'Meta volvió a pedir sus permisos'),
        tone: 'bad',
        platform: 'instagram',
        action: {
          kind: 'href',
          label: s('Connect with Facebook', 'Conectar con Facebook'),
          value: '/settings/integrations',
        },
        draftIds: ['draft-old-instagram'],
        dayId: '2026-10-19',
        time: '10:00',
        failure: {
          kind: 'meta_permission',
          action: 'reconnect',
          tone: 'error',
          platform: 'instagram',
          storedReason: null,
        },
      };
  return moduleOf(
    'publish-failed-alert',
    ready(
      {
        severity: 'warning',
        headline: s('1 post did not go out', '1 publicación no salió'),
        items: [item],
      },
      '2026-12-30T15:18:59.000Z',
    ),
    locale,
  );
}

/** The week's organic figures with reach and interactions not measured yet (null, never 0). */
function unmeasuredWeek(locale: GalleryLocale): LiveModule {
  const s = (en: string, es: string) => (locale === 'es' ? es : en);
  const data = {
    window: '2026-12-28 – 2027-01-03',
    figures: [
      { label: s('Reach', 'Alcance'), value: null, unit: 'count' },
      { label: s('Interactions', 'Interacciones'), value: null, unit: 'count' },
      count(s('Published', 'Publicadas'), 4, { outOf: 12 }),
      count(s('Scheduled', 'Programadas'), 6),
      count(s('Drafts', 'Borradores'), 2),
      count(s('With reach measured', 'Con alcance medido'), 0),
    ],
  };
  return moduleOf('home-organic-week', ready(data, '2026-12-30T10:29:05.000Z'), locale);
}

function boardModules(
  scene: AhoraBoardScene,
  locale: GalleryLocale,
): { served: LiveModule[]; landed: LiveModule[] } {
  const s = (en: string, es: string) => (locale === 'es' ? es : en);
  made = 0;
  const nothingOvernight = missing(
    'no_data',
    s(
      'The Optimizer did nothing in the last 24 hours.',
      'El Optimizer no registró ninguna acción en las últimas 24 horas.',
    ),
  );
  const nothingToReview = missing(
    'no_data',
    s('Nothing is waiting for review.', 'Nada está esperando revisión.'),
  );
  const nothingApproved = missing(
    'no_data',
    s(
      'No recommended action is waiting for your approval.',
      'No hay ninguna acción recomendada esperando tu aprobación.',
    ),
  );
  if (scene === 'first-open') {
    // What the stores held before the deploy, then Ahora's new modules: on the first opening they
    // were frames with no read yet, and their reads landed a few seconds later.
    const kept = [
      brief('morning', locale),
      moduleOf('home-overnight', nothingOvernight, locale),
      topPieces('home-creative', locale, [14, 252, 158], false, 'morning'),
      organicWeek(locale),
    ];
    const added = [
      oldFailure(locale, 'instagram'),
      pacing('morning', locale),
      fading('morning', locale),
      moduleOf('library-review-queue', nothingToReview, locale),
      topPieces('organic-top-posts', locale, [214, 330, 38], false, 'morning'),
      draftsWeek(locale, 9),
      competition('morning', locale),
    ];
    const asked = questions(locale);
    return {
      served: [...kept, ...added.map((module) => ({ ...module, envelope: firstRead })), ...asked],
      landed: [...kept, ...added, ...asked],
    };
  }
  if (scene === 'lacking') {
    const noAccount = s(
      'No Meta ad account is linked to this brand. Connect Meta Ads and this module will answer: which creatives are winning?',
      'No hay ninguna cuenta publicitaria de Meta vinculada a esta marca. Conecta Meta Ads y este módulo responderá: ¿Qué creativos están ganando?',
    );
    const board = [
      setup(locale, []),
      moduleOf(
        'home-brief',
        missing(
          'no_data',
          s(
            'No stored result, Optimizer read or portfolio summary yet.',
            'Ningún resultado guardado, lectura del Optimizer ni resumen de cartera todavía.',
          ),
        ),
        locale,
      ),
      moduleOf(LIVE_RECOMMENDED_ACTIONS_TYPE, nothingApproved, locale, {
        title: s('Recommended actions', 'Acciones recomendadas'),
      }),
      oldFailure(locale, 'tiktok'),
      moduleOf('home-overnight', nothingOvernight, locale),
      moduleOf(
        'fading-creative-alert',
        missing('no_data', noAccount.split('. ')[0] ?? noAccount),
        locale,
      ),
      moduleOf('library-review-queue', nothingToReview, locale),
      moduleOf(
        'home-creative',
        missing('no_ad_account', noAccount, {
          label: s('Connect Meta Ads', 'Conectar Meta Ads'),
          action: '/settings?section=integrations&platform=meta_ads',
        }),
        locale,
      ),
      draftsWeek(locale, 10),
      unmeasuredWeek(locale),
      moduleOf(
        'competitor-new-ads-alert',
        ready(
          {
            severity: 'info',
            headline: s(
              '3 competitors launched 28 new ads in the last 7 days',
              '3 competidores lanzaron 28 anuncios nuevos en los últimos 7 días',
            ),
            observed: count(s('New ads', 'Anuncios nuevos'), 28),
            firedAt: '2026-12-26T00:00:00.000Z',
          },
          '2026-12-30T15:22:08.000Z',
        ),
        locale,
      ),
      moduleOf(
        'organic-tiktok-account',
        ready(
          {
            window: s('TikTok · last 30 days', 'TikTok · últimos 30 días'),
            figures: [
              count(s('Followers', 'Seguidores'), 24),
              count(s('Likes', 'Me gusta'), 310),
              count(s('Videos', 'Videos'), 41),
            ],
          },
          '2026-12-30T00:26:25.000Z',
        ),
        locale,
      ),
    ];
    return { served: board, landed: board };
  }
  const board = [
    setup(locale, ['google_ads']),
    moduleOf(LIVE_RECOMMENDED_ACTIONS_TYPE, nothingApproved, locale, {
      title: s('Recommended actions', 'Acciones recomendadas'),
    }),
    moduleOf(
      'publish-failed-alert',
      missing(
        'no_data',
        s(
          'No post failed among the latest drafts.',
          'Ninguna publicación falló entre los últimos borradores.',
        ),
      ),
      locale,
    ),
    moduleOf('home-overnight', nothingOvernight, locale),
    moduleOf(
      'fading-creative-alert',
      missing(
        'no_data',
        s(
          'No ad of the linked account is wearing out.',
          'Ningún anuncio de la cuenta vinculada se está cansando.',
        ),
      ),
      locale,
    ),
    moduleOf('library-review-queue', nothingToReview, locale),
    topPieces('organic-top-posts', locale, [24, 190, 300], false, 'morning'),
    moduleOf(
      'planner-week-glance',
      missing('no_data', s('Nothing is planned this week.', 'No hay nada planeado esta semana.')),
      locale,
    ),
    moduleOf(
      'home-organic-week',
      missing(
        'no_data',
        s(
          'Nothing was posted, scheduled or drafted this week.',
          'No se publicó, programó ni redactó nada esta semana.',
        ),
      ),
      locale,
    ),
    // As the Backend's competition mapper answers a brand that follows no one: its one fix.
    moduleOf(
      'competitor-new-ads-alert',
      missing(
        'no_data',
        s('No competitor is tracked yet.', 'Todavía no se sigue a ningún competidor.'),
        { label: s('Track a competitor', 'Seguir un competidor'), action: '/competitor-spy' },
      ),
      locale,
    ),
  ];
  return { served: board, landed: board };
}

/**
 * A real board's scene: the plan as the page draws it. On the first opening that is the order the
 * landed reads give, the slots that were still reading ranked from scratch (useAhora's settling);
 * `served` is what the Backend answered with them still reading.
 */
function boardScene(
  scene: AhoraBoardScene,
  locale: GalleryLocale,
): { modules: LiveModule[]; order: string[]; shown: LiveAhoraPlan; live: LiveAhoraPlan } {
  const { served, landed } = boardModules(scene, locale);
  const now = Date.parse(AHORA_SCENE_NOW[scene]);
  const order = landed.map((module) => module.id);
  const plan = (modules: LiveModule[], lastSeen: readonly string[] | null) =>
    buildLiveAhoraPlan({ modules, order, now, timeZone: AHORA_TIME_ZONE, lastSeen });
  const first = plan(served, null);
  const settled = plan(landed, liveAhoraSeenOrder(first));
  return { modules: landed, order, shown: settled, live: settled };
}

/** What the Backend served on a real board's first opening (its modules still reading). */
export function ahoraBoardServed(
  scene: AhoraBoardScene,
  locale: GalleryLocale,
): { modules: LiveModule[]; landed: LiveModule[]; order: string[]; plan: LiveAhoraPlan } {
  const { served, landed } = boardModules(scene, locale);
  const order = served.map((module) => module.id);
  const plan = buildLiveAhoraPlan({
    modules: served,
    order,
    now: Date.parse(AHORA_SCENE_NOW[scene]),
    timeZone: AHORA_TIME_ZONE,
  });
  return { modules: served, landed, order, plan };
}
