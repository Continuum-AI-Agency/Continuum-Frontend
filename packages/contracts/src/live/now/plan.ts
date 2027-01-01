// Continuum Live — Ahora's plan: what the Backend serves with Now so the page draws it in order.
//
// The Backend builds it from the STORED rows of Now's shared base (signals.ts), the person's own
// arrangement and the order they saw last time (rank.ts), in the brand's timezone (clock.ts), and
// serves it as `LiveNowResponse.ahora`. The page draws it and holds that order while it is open:
// when a module's read lands it ranks again with this same function, holding what is on screen
// as the order last seen, and says «1 novedad arriba» instead of moving anything. A slot whose
// first read has not landed yet stands «reading»: its place is not an order anyone has seen, so
// the page settles it when the read lands (`liveAhoraReading`) and it is never remembered as seen
// (`liveAhoraSeenOrder`).
//
// A module with nothing of its own to say is a line under «Sin novedades», never a card: a read
// with no signal, or one that says what is missing (no data yet, an account to connect or to
// choose); the line carries the module's reason and its one fix. Setup is a line too, first after
// the summary's: what is still to connect, or that everything is connected.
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
  /**
   * Drawn slots, top to bottom: the summary, Setup while it reads, «Lo que espera de ti» when
   * something waits, urgent, pinned, ranked, then «Bajar».
   */
  order: z.array(slotKeySchema),
  /** «Sin novedades»: the summary's line, Setup's, then the slots in table order. */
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

/**
 * A member whose read landed: a ready read, or one that says what is missing (no data yet, an
 * account to connect or to choose, the brand not paying). Without a signal it has nothing to say.
 */
const settled = (module: LiveAhoraModule) =>
  liveAhoraHasRead(module) || module.envelope.status === 'missing';

const lacks = (module: LiveAhoraModule) => module.envelope.status === 'missing';
const reads = (module: LiveAhoraModule) => module.envelope.status === 'pending';

function standingOf(
  group: Group,
  signals: readonly LiveAhoraSignal[],
  heldQuiet: ReadonlySet<string>,
): LiveAhoraStanding {
  if (signals.length > 0) return 'signals';
  const standing = ((): LiveAhoraStanding => {
    if (group.members.some(reads)) return 'reading';
    // The summary and a module no slot draws speak for themselves, unless all they say is what
    // is missing.
    if (group.id.startsWith('module:') || liveAhoraSlot(group.id)?.first)
      return group.members.every(lacks) ? 'quiet' : 'shown';
    return group.members.every(settled) ? 'quiet' : 'shown';
  })();
  // Read again with nothing new: it stays the line the page holds instead of climbing as «Leyendo…».
  return standing === 'reading' && heldQuiet.has(group.id) ? 'quiet' : standing;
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
  /** The slots the page holds folded: one only being read again stays folded. */
  heldQuiet?: readonly string[];
  /** Signals read outside Now's modules (what Scout found overnight, `liveAhoraNightSignals`). */
  extraSignals?: readonly LiveAhoraSignal[];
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
    ...(input.extraSignals ?? []),
  ]);
  const heldQuiet = new Set(input.heldQuiet ?? []);
  const signalsOf = (group: Group): LiveAhoraSignal[] =>
    all.filter((item) => item.slot === group.id);
  const candidates: (LiveAhoraCandidate & { group: Group })[] = [...slots, ...others].map(
    (group) => {
      const signals = signalsOf(group);
      return { id: group.id, standing: standingOf(group, signals, heldQuiet), signals, group };
    },
  );
  const ranking: LiveAhoraRanking = rankLiveAhora({
    candidates,
    prefs,
    lastSeen: input.lastSeen ?? null,
    nowMs: clock.nowMs,
  });
  // Unslotted base modules keep the room they had, after the ranked slots. Setup is a line of «Sin
  // novedades» once it has read; while it reads it holds its place under the summary.
  const otherIds = new Set(others.map((group) => group.id));
  const ranked = ranking.order.filter((id) => !otherIds.has(id));
  const summary = ranked[0] && liveAhoraSlot(ranked[0])?.first ? [ranked[0]] : [];
  const setupCandidates = setup.map((group) => ({
    id: group.id,
    standing: (group.members.some(reads) ? 'reading' : 'quiet') as LiveAhoraStanding,
    signals: [] as LiveAhoraSignal[],
    group,
  }));
  const setupReading = setupCandidates.filter((item) => item.standing === 'reading');
  const setupQuiet = setupCandidates.filter((item) => item.standing === 'quiet');
  const order = [
    ...summary,
    ...setupReading.map((item) => item.id),
    ...ranked.slice(summary.length),
    ...ranking.order.filter((id) => otherIds.has(id)),
  ];
  const plans: Record<string, LiveAhoraSlotPlan> = {};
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
    // The summary's line (when it has nothing) stays first; Setup's leads the rest.
    quiet: [
      ...ranking.quiet.filter((id) => liveAhoraSlot(id)?.first),
      ...setupQuiet.map((item) => item.id),
      ...ranking.quiet.filter((id) => !liveAhoraSlot(id)?.first),
    ],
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

/** The slots drawn where they are only until their first read lands (`reading`). */
export function liveAhoraReading(plan: Pick<LiveAhoraPlan, 'order' | 'slots'>): string[] {
  return plan.order.filter((id) => plan.slots[id]?.standing === 'reading');
}

/**
 * The order a reader has seen: the plan's, without the slots still waiting on their first read
 * (their place is provisional). Stored as the order seen last (rank rule 8).
 */
export function liveAhoraSeenOrder(plan: Pick<LiveAhoraPlan, 'order' | 'slots'>): string[] {
  const reading = new Set(liveAhoraReading(plan));
  return plan.order.filter((id) => !reading.has(id));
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
