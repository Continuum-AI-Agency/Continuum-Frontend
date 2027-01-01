// Continuum Live — Ahora's modules (owner pick B, adaptive order approved 2026-12-29).
//
// Ahora is a fixed set of modules, each read from catalog entries that already exist (design
// ahora-adaptativo.md §3.1). A SLOT is one module on Ahora: its title, the catalog types it draws
// (a container such as «Lo que espera de ti» draws several, each row from its own product), and its
// width on the grid. The order the slots are listed in is the fixed tie-break of the ranking
// (rank.ts): it is never random.
//
// What Ahora does NOT do (owner 2026-12-29): no upsell locks. A brand without the product a slot's
// types need simply does not have those modules (Backend settleSeeds / `needs_plan`): the slot has
// no member on the canvas and is not drawn.
//
// Pure. Byte-identical in both contracts copies.

import type { LiveLocale } from '../catalog';

export const LIVE_AHORA_SLOT_IDS = [
  'summary',
  'waiting',
  'overnight',
  'pacing',
  'fading',
  'studio',
  'best',
  'planner',
  'organicWeek',
  'competition',
] as const;
export type LiveAhoraSlotId = (typeof LIVE_AHORA_SLOT_IDS)[number];

/** How a slot sits on the 12-column grid: across (12), wide (8) or narrow (4; 6 beside another). */
export type LiveAhoraWidth = 'full' | 'wide' | 'narrow';

export type LiveAhoraSlot = {
  id: LiveAhoraSlotId;
  title: Record<LiveLocale, string>;
  /** The catalog types the slot draws, in drawing order. */
  members: readonly string[];
  width: LiveAhoraWidth;
  /**
   * The local hours the slot shows in, [from, to) in the brand's timezone; outside them it is not
   * on Ahora at all, not even folded («Anoche» only from 06:00 to 12:00).
   */
  hours?: readonly [number, number];
  /** Always first, outside the ranking (the summary). */
  first?: true;
  /** «Quitar de Ahora» does not apply (the summary and «Lo que espera de ti»). */
  kept?: true;
  /**
   * Whenever it has something (a signal), it goes right under the summary: above urgent, pins,
   * «Bajar al final» and the order seen («Lo que espera de ti», owner 2026-12-30).
   */
  leads?: true;
  /** What the slot's folded line says when it has nothing to say («Sin novedades»). */
  quiet: Record<LiveLocale, string>;
};

export const LIVE_AHORA_SLOTS: readonly LiveAhoraSlot[] = [
  {
    id: 'summary',
    title: { es: 'Resumen de Jaina', en: 'Jaina brief' },
    members: ['home-brief'],
    width: 'full',
    first: true,
    kept: true,
    quiet: { es: 'Sin resumen todavía', en: 'No brief yet' },
  },
  {
    id: 'waiting',
    title: { es: 'Lo que espera de ti', en: 'Waiting on you' },
    // Each row keeps its own product: Optimizer and conversation approvals (the inbox queue), the
    // posts that did not go out (and the connections behind them), and Scout's alerts.
    members: ['actions-recommended', 'publish-failed-alert', 'watchman-paid-alert'],
    width: 'wide',
    kept: true,
    leads: true,
    quiet: { es: 'Nada espera tu decisión', en: 'Nothing is waiting on you' },
  },
  {
    id: 'overnight',
    title: { es: 'Anoche', en: 'Overnight' },
    members: ['home-overnight'],
    width: 'narrow',
    hours: [6, 12],
    quiet: { es: 'Nada corrió solo anoche', en: 'Nothing ran on its own overnight' },
  },
  {
    id: 'pacing',
    title: { es: 'Ritmo del mes', en: 'Month pacing' },
    members: ['paid-budget-pacing'],
    width: 'narrow',
    quiet: { es: 'Vas en línea con el plan', en: 'On plan' },
  },
  {
    id: 'fading',
    title: { es: 'Anuncios que se cansan', en: 'Ads wearing out' },
    members: ['fading-creative-alert'],
    width: 'wide',
    quiet: { es: 'Ningún anuncio se está cansando', en: 'No ad is wearing out' },
  },
  {
    id: 'studio',
    title: { es: 'Tu estudio', en: 'Your studio' },
    members: ['library-review-queue'],
    width: 'narrow',
    quiet: { es: 'Nada espera tu revisión', en: 'Nothing is waiting for review' },
  },
  {
    id: 'best',
    title: { es: 'Lo que mejor funcionó', en: 'What worked best' },
    members: ['home-creative', 'organic-top-posts'],
    width: 'narrow',
    quiet: { es: 'Todavía no hay un top de esta semana', en: 'No top pieces this week yet' },
  },
  {
    id: 'planner',
    title: { es: 'Esta semana en el planner', en: 'This week in the planner' },
    members: ['planner-week-glance'],
    width: 'full',
    quiet: { es: 'Tu semana ya está llena', en: 'Your week is already full' },
  },
  {
    id: 'organicWeek',
    title: { es: 'Semana orgánica', en: 'Organic week' },
    members: ['home-organic-week'],
    width: 'full',
    quiet: { es: 'Sin publicaciones medidas esta semana', en: 'No measured posts this week' },
  },
  {
    id: 'competition',
    title: { es: 'Lo nuevo de tu competencia', en: 'New from your competitors' },
    members: ['competitor-new-ads-alert'],
    width: 'narrow',
    quiet: { es: 'Nada nuevo en los últimos 3 días', en: 'Nothing new in the last 3 days' },
  },
];

const SLOT_BY_ID: ReadonlyMap<string, LiveAhoraSlot> = new Map(
  LIVE_AHORA_SLOTS.map((slot) => [slot.id, slot]),
);
const SLOT_BY_TYPE: ReadonlyMap<string, LiveAhoraSlot> = new Map(
  LIVE_AHORA_SLOTS.flatMap((slot) => slot.members.map((type) => [type, slot] as const)),
);

export const liveAhoraSlot = (id: string): LiveAhoraSlot | undefined => SLOT_BY_ID.get(id);

/** The slot a catalog type is drawn in on Ahora; undefined for a type no slot draws. */
export const liveAhoraSlotOfType = (type: string): LiveAhoraSlot | undefined =>
  SLOT_BY_TYPE.get(type);

/** The fixed order of the slot table (the last tie-break). */
export const liveAhoraSlotOrder = (id: string): number => {
  const at = LIVE_AHORA_SLOTS.findIndex((slot) => slot.id === id);
  return at === -1 ? LIVE_AHORA_SLOTS.length : at;
};

/**
 * The catalog types Ahora's shared base is seeded with, in table order (LIVE_DEFAULT_NOW_TYPES):
 * every slot member a brand can be given without a parameter. Scout's alerts (`watchman-paid-alert`,
 * one per rule) are placed by Scout itself.
 */
export const LIVE_AHORA_BASE_TYPES: readonly string[] = LIVE_AHORA_SLOTS.flatMap((slot) =>
  slot.members.filter((type) => type !== 'watchman-paid-alert'),
);
