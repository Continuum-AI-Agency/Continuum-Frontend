// Continuum Live — Ahora's plan: what the Backend serves with Now so the page draws it in order.
//
// The Backend builds it from the STORED rows of Now's shared base (signals.ts), the person's own
// arrangement and the order they saw last time (rank.ts), in the brand's timezone (clock.ts), and
// serves it as `LiveNowResponse.ahora`. The page draws it and holds that order while it is open:
// when a module's read lands it ranks again with this same function, holding what is on screen
// as the order last seen, and says «1 novedad arriba» instead of moving anything.
//
// Pure. Byte-identical in both contracts copies.

import { z } from 'zod';
import { type LiveAhoraClock, liveAhoraClock } from './clock';
import {
  LIVE_AHORA_MAX_PINS,
  LIVE_AHORA_NO_PREFS,
  type LiveAhoraCandidate,
  type LiveAhoraPrefs,
  type LiveAhoraRanking,
  type LiveAhoraScore,
  type LiveAhoraStanding,
  rankLiveAhora,
} from './rank';
import {
  LIVE_AHORA_SIGNAL_CODES,
  type LiveAhoraModule,
  type LiveAhoraSignal,
  liveAhoraHasRead,
  liveAhoraOneTop,
  liveAhoraSignals,
} from './signals';
import { LIVE_AHORA_SLOT_IDS, LIVE_AHORA_SLOTS, liveAhoraSlot, liveAhoraSlotOfType } from './slots';

/** The base module that leads when the brand still has something to connect (Backend settleSeeds). */
export const LIVE_AHORA_SETUP_TYPE = 'home-setup';

const slotKeySchema = z.string().min(1).max(80);

export const liveAhoraSignalSchema = z.object({
  code: z.enum(LIVE_AHORA_SIGNAL_CODES),
  slot: z.enum(LIVE_AHORA_SLOT_IDS),
  points: z.number().int().nonnegative(),
  at: z.number().nonnegative(),
  ref: z.string().min(1).max(200),
  from: z.string().min(1).max(200),
  count: z.number().int().nonnegative().optional(),
  day: z.string().optional(),
});

export const liveAhoraPrefsSchema = z.object({
  pins: z.array(slotKeySchema).max(LIVE_AHORA_MAX_PINS),
  demoted: z.record(slotKeySchema, z.string()),
  hidden: z.array(slotKeySchema).max(40),
});

const standingSchema = z.enum(['signals', 'quiet', 'reading', 'shown']);

export const liveAhoraSlotPlanSchema = z.object({
  /** The module ids the slot draws, in drawing order. */
  modules: z.array(z.string()).max(40),
  standing: standingSchema,
  score: z.number(),
  strongest: z.number(),
  count: z.number().int().nonnegative(),
  newest: z.number().nonnegative(),
  signals: z.array(liveAhoraSignalSchema).max(60),
});
export type LiveAhoraSlotPlan = z.infer<typeof liveAhoraSlotPlanSchema>;

export const liveAhoraPlanSchema = z.object({
  version: z.literal(1),
  /** When the plan was built (ISO). */
  at: z.string(),
  timeZone: z.string(),
  /** Drawn slots, top to bottom: the summary, Setup, urgent, pinned, ranked, then «Bajar». */
  order: z.array(slotKeySchema),
  /** «Sin novedades», in table order. */
  quiet: z.array(slotKeySchema),
  /** Off Ahora for this reader («Quitar de Ahora»), restorable. */
  hidden: z.array(slotKeySchema),
  urgent: z.array(slotKeySchema),
  pinned: z.array(slotKeySchema),
  demoted: z.array(slotKeySchema),
  slots: z.record(slotKeySchema, liveAhoraSlotPlanSchema),
  /** The reader's own arrangement, as stored. */
  prefs: liveAhoraPrefsSchema,
});
export type LiveAhoraPlan = z.infer<typeof liveAhoraPlanSchema>;

/** The key a base module no slot draws stands under (kept, after the ranked slots). */
export const liveAhoraModuleKey = (moduleId: string) => `module:${moduleId}`;

type Group = { id: string; members: LiveAhoraModule[] };

const isOnBase = (module: LiveAhoraModule) => !module.ownerUserId && module.state !== 'removed';

/** Whether a slot's hours hold at this clock (a slot without hours always does). */
export function liveAhoraSlotOpen(id: string, clock: LiveAhoraClock): boolean {
  const hours = liveAhoraSlot(id)?.hours;
  return !hours || (clock.hour >= hours[0] && clock.hour < hours[1]);
}

/** Ahora's slots on this canvas (members present, in their hours), then the unslotted base. */
function groupsOf(
  modules: readonly LiveAhoraModule[],
  order: readonly string[],
  clock: LiveAhoraClock,
): { slots: Group[]; others: Group[]; setup: Group[] } {
  const position = new Map(order.map((id, index) => [id, index]));
  const byPosition = (a: LiveAhoraModule, b: LiveAhoraModule) =>
    (position.get(a.id) ?? Number.MAX_SAFE_INTEGER) -
    (position.get(b.id) ?? Number.MAX_SAFE_INTEGER);
  const base = modules.filter(isOnBase);
  const slots: Group[] = [];
  for (const slot of LIVE_AHORA_SLOTS) {
    if (!liveAhoraSlotOpen(slot.id, clock)) continue;
    const members = slot.members.flatMap((type) =>
      base.filter((module) => module.type === type).sort(byPosition),
    );
    if (members.length > 0) slots.push({ id: slot.id, members });
  }
  const loose = base.filter((module) => !liveAhoraSlotOfType(module.type)).sort(byPosition);
  const group = (module: LiveAhoraModule): Group => ({
    id: liveAhoraModuleKey(module.id),
    members: [module],
  });
  return {
    slots,
    setup: loose.filter((module) => module.type === LIVE_AHORA_SETUP_TYPE).map(group),
    others: loose.filter((module) => module.type !== LIVE_AHORA_SETUP_TYPE).map(group),
  };
}

/** A member that read and has nothing to say: a ready read, or a read that found no data. */
const settled = (module: LiveAhoraModule) =>
  liveAhoraHasRead(module) ||
  (module.envelope.status === 'missing' && module.envelope.reasonCode === 'no_data');

function standingOf(group: Group, signals: readonly LiveAhoraSignal[]): LiveAhoraStanding {
  if (signals.length > 0) return 'signals';
  if (group.id.startsWith('module:')) return 'shown';
  if (group.members.every(settled)) return 'quiet';
  if (group.members.some((module) => module.envelope.status === 'pending')) return 'reading';
  return 'shown';
}

export type LiveAhoraPlanInput = {
  modules: readonly LiveAhoraModule[];
  /** The canvas order (`canvas.moduleIds`): a slot's members draw in it. */
  order: readonly string[];
  now: Date | number;
  timeZone?: string | null;
  prefs?: LiveAhoraPrefs | null;
  lastSeen?: readonly string[] | null;
  /**
   * The signals of the plan the page was served. A module the page holds without a read (being
   * read again) keeps the signals its stored read gave; every module with a read speaks for itself.
   */
  heldSignals?: readonly LiveAhoraSignal[];
};

/** Builds Ahora's plan: the slots on the canvas, their signals and standing, and the order. */
export function buildLiveAhoraPlan(input: LiveAhoraPlanInput): LiveAhoraPlan {
  const clock = liveAhoraClock(input.now, input.timeZone);
  const prefs = input.prefs ?? LIVE_AHORA_NO_PREFS;
  const { slots, setup, others } = groupsOf(input.modules, input.order, clock);
  const unread = new Set(
    input.modules.filter((module) => !liveAhoraHasRead(module)).map((module) => module.id),
  );
  const all = liveAhoraOneTop([
    ...liveAhoraSignals(input.modules, clock),
    ...(input.heldSignals ?? []).filter((item) => unread.has(item.from)),
  ]);
  const signalsOf = (group: Group): LiveAhoraSignal[] =>
    all.filter((item) => item.slot === group.id);
  const candidates: (LiveAhoraCandidate & { group: Group })[] = [...slots, ...others].map(
    (group) => {
      const signals = signalsOf(group);
      return { id: group.id, standing: standingOf(group, signals), signals, group };
    },
  );
  const ranking: LiveAhoraRanking = rankLiveAhora({
    candidates,
    prefs,
    lastSeen: input.lastSeen ?? null,
    nowMs: clock.nowMs,
  });
  // Unslotted base modules keep the room they had, after the ranked slots; Setup leads them all.
  const otherIds = new Set(others.map((group) => group.id));
  const ranked = ranking.order.filter((id) => !otherIds.has(id));
  const summary = ranked[0] && liveAhoraSlot(ranked[0])?.first ? [ranked[0]] : [];
  const order = [
    ...summary,
    ...setup.map((group) => group.id),
    ...ranked.slice(summary.length),
    ...ranking.order.filter((id) => otherIds.has(id)),
  ];
  const plans: Record<string, LiveAhoraSlotPlan> = {};
  const setupCandidates = setup.map((group) => ({
    id: group.id,
    standing: 'shown' as const,
    signals: [] as LiveAhoraSignal[],
    group,
  }));
  for (const candidate of [...candidates, ...setupCandidates]) {
    const score: LiveAhoraScore = ranking.scores[candidate.id] ?? {
      score: 0,
      strongest: 0,
      count: 0,
      newest: 0,
    };
    plans[candidate.id] = {
      modules: candidate.group.members.map((module) => module.id),
      standing: candidate.standing,
      ...score,
      signals: [...candidate.signals].slice(0, 60),
    };
  }
  return {
    version: 1,
    at: new Date(clock.nowMs).toISOString(),
    timeZone: clock.timeZone,
    order,
    quiet: ranking.quiet,
    hidden: ranking.hidden,
    urgent: ranking.urgent,
    pinned: ranking.pinned,
    demoted: ranking.demoted,
    slots: plans,
    prefs: {
      pins: [...prefs.pins].slice(0, LIVE_AHORA_MAX_PINS),
      demoted: { ...prefs.demoted },
      hidden: [...prefs.hidden],
    },
  };
}

/** The slots that would move up against the order on screen (or are new above its end). */
export function liveAhoraRisen(shown: readonly string[], next: readonly string[]): string[] {
  const was = new Map(shown.map((id, index) => [id, index]));
  return next.filter((id, index) => {
    const before = was.get(id);
    return before === undefined ? true : index < before;
  });
}

/** Whether a module id is drawn by a slot of the plan (in order, quiet or hidden). */
export function liveAhoraModuleSlot(plan: LiveAhoraPlan, moduleId: string): string | null {
  for (const [id, slot] of Object.entries(plan.slots))
    if (slot.modules.includes(moduleId)) return id;
  return null;
}
