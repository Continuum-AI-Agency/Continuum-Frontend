// Continuum Live — what is happening to the brand, as points (design ahora-adaptativo.md §3.2).
//
// A SIGNAL is one thing the brand has going on that a slot of Ahora is about: a post that did not
// go out (100), a money change to approve (80), the month off its plan (70)… Each one is read from
// the STORED reads of Ahora's own modules (their envelopes, as the database holds them): the order
// never asks Meta, Google or any platform anything, and it costs no query of its own. A module that
// is being read again keeps the signals its stored read carries; a module with no read yet has none.
//
// The points are fixed rules, not a model, so the order can always say why.
//
// Pure. Byte-identical in both contracts copies.

import type {
  AlertData,
  CalendarData,
  FeedData,
  KpiStripData,
  LiveFigure,
  MediaGridData,
  TableData,
} from '../archetypes';
import type { LiveModule } from '../module';
import {
  type LiveAhoraClock,
  liveAhoraAddDays,
  liveAhoraDaysBetween,
  liveAhoraLocalDate,
  liveAhoraLocalInstant,
} from './clock';
import type { LiveAhoraSlotId } from './slots';

export const LIVE_AHORA_SIGNAL_CODES = [
  'U1',
  'U2',
  'U3',
  'U4',
  'U5',
  'M1',
  'M2',
  'M3',
  'M4',
  'M5',
  'C1',
  'C2',
  'C3',
  'C4',
  'C5',
] as const;
export type LiveAhoraSignalCode = (typeof LIVE_AHORA_SIGNAL_CODES)[number];

/** The points of each signal at its base (§3.2); the rules below raise or lower a few. */
export const LIVE_AHORA_POINTS: Readonly<Record<LiveAhoraSignalCode, number>> = {
  U1: 100, // a post that did not go out or is unconfirmed (≤ 48 h; older: 35, it still waits)
  U2: 100, // a dead connection with something scheduled on it (≤ 48 h; older: 35)
  U3: 90, // a Scout alert not resolved (≤ 24 h)
  U4: 80, // a money change to approve (Optimizer, a conversation)
  U5: 80, // an execution waiting for approval
  M1: 70, // the month off its plan by 10% or more, or its last 3 days
  M2: 65, // an ad wearing out
  M3: 75, // something ran on its own between 22:00 and 07:00
  M4: 55, // pieces ready to review
  M5: 55, // drafts that go out within 48 h or whose day passed (later: 35; +10 after 15:00 when they go out tomorrow)
  C1: 45, // a new winner in the top 3 (base 30)
  C2: 40, // gaps in this week's planner, Monday to Wednesday (Thursday to Sunday: 25)
  C3: 30, // the organic week (+20 on Mondays and Fridays)
  C4: 25, // a competitor's new ad (≤ 72 h)
  C5: 20, // pieces being made
};

/** Lower and raised points the rules use besides the base. */
export const LIVE_AHORA_DRAFTS_LATER = 35;
export const LIVE_AHORA_DRAFTS_TOMORROW_AFTERNOON = 10;
/** A post that did not go out more than 48 h ago: it still waits on you, it is not urgent. */
export const LIVE_AHORA_FAILED_OLDER = 35;
export const LIVE_AHORA_TOP_BASE = 30;
export const LIVE_AHORA_GAPS_LATE_WEEK = 25;
export const LIVE_AHORA_WEEK_EDGE = 20;

export type LiveAhoraSignal = {
  code: LiveAhoraSignalCode;
  /** The slot the signal raises (not always the slot of the module it was read from: drafts
   *  read in the planner wait on you). */
  slot: LiveAhoraSlotId;
  points: number;
  /** When it happened, ms since the epoch (the newest breaks a tie); 0 when not known. */
  at: number;
  /** What it is about: an item, a row, a module. */
  ref: string;
  /** The module it was read from. */
  from: string;
  /** How many things it stands for (drafts of one day, new competitor ads, planner gaps). */
  count?: number;
  /** The local day it is about (YYYY-MM-DD), when it is about one. */
  day?: string;
};

/** What a signal is read from: a stored module of Ahora's shared base. */
export type LiveAhoraModule = Pick<LiveModule, 'id' | 'type' | 'envelope' | 'state'> & {
  ownerUserId?: string | null;
};

const timeOf = (iso: string | undefined): number => {
  const ms = iso ? Date.parse(iso) : Number.NaN;
  return Number.isFinite(ms) ? ms : 0;
};

const HOUR = 3_600_000;

type Draft = Omit<LiveAhoraSignal, 'from'>;

type Reader = (module: LiveAhoraModule, data: unknown, clock: LiveAhoraClock) => Draft[];

const signal = (
  code: LiveAhoraSignalCode,
  slot: LiveAhoraSlotId,
  ref: string,
  at: number,
  extra: Partial<Pick<LiveAhoraSignal, 'points' | 'count' | 'day'>> = {},
): Draft => ({
  code,
  slot,
  points: extra.points ?? LIVE_AHORA_POINTS[code],
  at,
  ref,
  ...(extra.count === undefined ? {} : { count: extra.count }),
  ...(extra.day === undefined ? {} : { day: extra.day }),
});

/** Failures that are a dead connection: what fixes them is connecting again (U2). */
const CONNECTION_FAILURES: ReadonlySet<string> = new Set([
  'connection_expired',
  'meta_permission',
  'account_missing',
]);

/**
 * U1 / U2: one signal per post that did not go out. In the last 48 h it is urgent; an older one
 * still waits on you (owner 2026-12-30: the card lists it, so it never folds to «Nada espera tu
 * decisión»), at 35.
 */
const failedPosts: Reader = (module, data, clock) => {
  const alert = data as AlertData;
  const asOf = timeOf(module.envelope.asOf);
  return (Array.isArray(alert.items) ? alert.items : []).flatMap((item) => {
    const day = item.dayId && /^\d{4}-\d{2}-\d{2}$/.test(item.dayId) ? item.dayId : null;
    const older = day !== null && liveAhoraDaysBetween(day, clock.date) > 2;
    const at = day ? (liveAhoraLocalInstant(day, item.time, clock) ?? asOf) : asOf;
    const code = item.failure && CONNECTION_FAILURES.has(item.failure.kind) ? 'U2' : 'U1';
    return [
      signal(code, 'waiting', item.id, at, {
        ...(day ? { day } : {}),
        ...(older ? { points: LIVE_AHORA_FAILED_OLDER } : {}),
      }),
    ];
  });
};

/** U3: a Scout alert fired in the last 24 h. */
const scoutAlert: Reader = (module, data, clock) => {
  const alert = data as AlertData;
  const at = timeOf(alert.firedAt) || timeOf(module.envelope.asOf);
  if (!at || clock.nowMs - at > 24 * HOUR) return [];
  return [signal('U3', 'waiting', module.id, at)];
};

// A post going out (a draft to schedule or publish) is not a money change: it is a draft (M5).
const POST_KINDS: ReadonlySet<string> = new Set(['schedule', 'publish']);

/**
 * When an inbox draft goes out, as the inbox writes it («programado para 2026-12-31 18:00»), on the
 * brand's clock (Backend #380 writes the planner's local day and time). Read as UTC, a Mexico City
 * draft came out 6 h early and counted again as one whose day passed (pr-review X-1).
 */
const SCHEDULED_AT = /(\d{4}-\d{2}-\d{2})[ T](\d{2}:\d{2})/;

/** The ref suffixes of the queue's drafts with no day of their own (see `draftsOnce`). */
const DUE = 'due';
const UNDATED = 'undated';

/** M5's points for drafts that go out at `at`, on the local `day` (§3.2). */
function draftPoints(at: number, day: string, clock: LiveAhoraClock): number {
  const soon = at - clock.nowMs <= 48 * HOUR;
  const afternoon = clock.hour >= 15 && day === liveAhoraAddDays(clock.date, 1);
  return (
    (soon ? LIVE_AHORA_POINTS.M5 : LIVE_AHORA_DRAFTS_LATER) +
    (afternoon ? LIVE_AHORA_DRAFTS_TOMORROW_AFTERNOON : 0)
  );
}

/**
 * U4 / U5: every change waiting for approval in the inbox queue. A draft in it waits too (owner
 * 2026-12-30), as M5: one per local day it goes out on; one for the drafts whose day passed or never
 * was (they go out on approval, at 55); one for those whose day the queue does not name (35). The
 * days the planner's drafts already count are left to it (`draftsOnce`).
 */
const approvals: Reader = (module, data, clock) => {
  const feed = data as FeedData;
  if (!Array.isArray(feed.items)) return [];
  const out: Draft[] = [];
  const drafts = new Map<string, { at: number; count: number; day?: string }>();
  // A day's drafts go out with its first one; the others are as new as the newest proposal.
  const hold = (key: string, at: number, day?: string) => {
    const held = drafts.get(key);
    drafts.set(key, {
      at: held ? (day ? Math.min(held.at, at) : Math.max(held.at, at)) : at,
      count: (held?.count ?? 0) + 1,
      ...(day ? { day } : {}),
    });
  };
  for (const item of feed.items) {
    if (!item.kind || !POST_KINDS.has(item.kind)) {
      out.push(
        signal(item.kind?.includes('execution') ? 'U5' : 'U4', 'waiting', item.id, timeOf(item.at)),
      );
      continue;
    }
    const named = SCHEDULED_AT.exec(item.body ?? '');
    const at = named ? (liveAhoraLocalInstant(named[1], named[2], clock) ?? Number.NaN) : Number.NaN;
    const day = Number.isFinite(at) ? liveAhoraLocalDate(new Date(at).toISOString(), clock) : null;
    if (day && at >= clock.nowMs) hold(day, at, day);
    else if (item.kind === 'publish' || day) hold(DUE, timeOf(item.at));
    else hold(UNDATED, timeOf(item.at));
  }
  for (const [key, { at, count, day }] of drafts) {
    const points = day
      ? draftPoints(at, day, clock)
      : key === DUE
        ? LIVE_AHORA_POINTS.M5
        : LIVE_AHORA_DRAFTS_LATER;
    out.push(
      signal('M5', 'waiting', `${module.id}:${key}`, at, {
        points,
        count,
        ...(day ? { day } : {}),
      }),
    );
  }
  return out;
};

/** The night «Anoche» is about: from 22:00 yesterday to 07:00 today, local, in ms. */
function nightOf(clock: LiveAhoraClock): readonly [number, number] | null {
  const from = liveAhoraLocalInstant(liveAhoraAddDays(clock.date, -1), '22:00', clock);
  const to = liveAhoraLocalInstant(clock.date, '07:00', clock);
  return from === null || to === null ? null : [from, to];
}

/** M3: one signal per thing that ran on its own between 22:00 and 07:00 local. */
const overnight: Reader = (_module, data, clock) => {
  const feed = data as FeedData;
  const night = nightOf(clock);
  if (!Array.isArray(feed.items) || !night) return [];
  return feed.items.flatMap((item) => {
    const at = timeOf(item.at);
    return at >= night[0] && at < night[1] ? [signal('M3', 'overnight', item.id, at)] : [];
  });
};

/**
 * M3 for what Scout found overnight (its own read, not a module of Now): «Anoche» is one place for
 * what ran on its own and what Scout saw while the brand slept. `from` names the read it came from.
 */
export function liveAhoraNightSignals(
  found: readonly { id: string; at: string }[],
  clock: LiveAhoraClock,
  from: string,
): LiveAhoraSignal[] {
  const night = nightOf(clock);
  if (!night) return [];
  return found.flatMap((item) => {
    const at = timeOf(item.at);
    return at >= night[0] && at < night[1]
      ? [{ ...signal('M3', 'overnight', item.id, at), from }]
      : [];
  });
}

const figureValue = (figure: LiveFigure | undefined): number | null =>
  typeof figure?.value === 'number' && Number.isFinite(figure.value) ? figure.value : null;

/** Off plan when the projection or the spend to date is 10% or more away from its plan. */
const OFF_PLAN = 0.1;

/** M1: the month off its plan, or its last three days. */
const pacing: Reader = (module, data, clock) => {
  const table = data as TableData;
  const head = Array.isArray(table.rows) ? table.rows[0] : undefined;
  if (!head || typeof head.key !== 'string' || typeof head.cells !== 'object') return [];
  const value = (key: string) => figureValue(head.cells[key]?.figure);
  const off = (actual: number | null, planned: number | null) =>
    actual !== null &&
    planned !== null &&
    planned > 0 &&
    Math.abs(actual / planned - 1) >= OFF_PLAN;
  const lastDays = clock.daysLeftInMonth <= 2;
  if (
    !lastDays &&
    !off(value('projected'), value('plan')) &&
    !off(value('spent'), value('expected'))
  )
    return [];
  return [signal('M1', 'pacing', head.key, timeOf(module.envelope.asOf))];
};

/** M2: an ad still spending while it wears out (two when the alert names several). */
const fading: Reader = (module, data) => {
  const alert = data as AlertData;
  if (alert.severity === 'info') return [];
  const at = timeOf(alert.firedAt) || timeOf(module.envelope.asOf);
  const many = alert.severity === 'critical';
  return [
    signal('M2', 'fading', `${module.id}:1`, at),
    ...(many ? [signal('M2', 'fading', `${module.id}:2`, at)] : []),
  ];
};

/** M4: every piece waiting for review in the studio; a piece still being made (`making`) is not. */
const reviewQueue: Reader = (_module, data) => {
  const table = data as TableData;
  if (!Array.isArray(table.rows)) return [];
  return table.rows.flatMap((row) =>
    row.cells.making ? [] : [signal('M4', 'studio', row.key, timeOf(row.cells.added?.date))],
  );
};

/** C1: what worked best, 45 when a new piece is in the top 3, 30 otherwise. */
const top: Reader = (module, data) => {
  const grid = data as MediaGridData;
  if (!Array.isArray(grid.items) || grid.items.length === 0) return [];
  const fresh = grid.items.slice(0, 3).some((item) => item.badge?.tone === 'info');
  return [
    signal('C1', 'best', module.id, timeOf(module.envelope.asOf), {
      points: fresh ? LIVE_AHORA_POINTS.C1 : LIVE_AHORA_TOP_BASE,
    }),
  ];
};

/** The planner's words for a draft (weekGlance STAND_WORDS), in either language it was read in. */
const DRAFT_WORDS: ReadonlySet<string> = new Set(['Borrador', 'Draft']);

/** M5 (drafts that go out soon, raised on «Lo que espera de ti») and C2 (the week's gaps). */
const planner: Reader = (module, data, clock) => {
  const week = data as CalendarData;
  if (!Array.isArray(week.events)) return [];
  const out: Draft[] = [];
  const drafts = new Map<string, { at: number; count: number }>();
  for (const event of week.events) {
    if (!event.status || !DRAFT_WORDS.has(event.status)) continue;
    const at = liveAhoraLocalInstant(event.date, event.time, clock);
    if (at === null || at < clock.nowMs) continue;
    const held = drafts.get(event.date);
    drafts.set(event.date, { at: Math.min(held?.at ?? at, at), count: (held?.count ?? 0) + 1 });
  }
  for (const [day, { at, count }] of drafts)
    out.push(
      signal('M5', 'waiting', `${module.id}:${day}`, at, {
        points: draftPoints(at, day, clock),
        count,
        day,
      }),
    );
  if (clock.date >= week.from && clock.date <= week.to) {
    const busy = new Set(week.events.map((event) => event.date));
    let gaps = 0;
    for (let day = clock.date; day <= week.to; day = liveAhoraAddDays(day, 1))
      if (!busy.has(day)) gaps += 1;
    if (gaps > 0)
      out.push(
        signal('C2', 'planner', module.id, timeOf(module.envelope.asOf), {
          points: clock.weekday <= 3 ? LIVE_AHORA_POINTS.C2 : LIVE_AHORA_GAPS_LATE_WEEK,
          count: gaps,
        }),
      );
  }
  return out;
};

/** C3: the organic week, raised on Mondays and Fridays (the week closes and starts). */
const organicWeek: Reader = (module, data, clock) => {
  const strip = data as KpiStripData;
  if (
    !Array.isArray(strip.figures) ||
    !strip.figures.some((figure) => (figureValue(figure) ?? 0) > 0)
  )
    return [];
  const edge = clock.weekday === 1 || clock.weekday === 5;
  return [
    signal('C3', 'organicWeek', module.id, timeOf(module.envelope.asOf), {
      points: LIVE_AHORA_POINTS.C3 + (edge ? LIVE_AHORA_WEEK_EDGE : 0),
    }),
  ];
};

/** C4: a competitor launched ads in the last 72 h. */
const competitorAds: Reader = (module, data, clock) => {
  const alert = data as AlertData;
  const launched = figureValue(alert.observed) ?? 0;
  if (launched <= 0) return [];
  // The launch alert dates a launch by its day (T00:00 UTC): its local day is that day.
  const day = alert.firedAt?.slice(0, 10) ?? liveAhoraLocalDate(module.envelope.asOf, clock);
  if (!day || liveAhoraDaysBetween(day, clock.date) > 3) return [];
  return [signal('C4', 'competition', module.id, timeOf(alert.firedAt), { count: launched, day })];
};

const READERS: Readonly<Record<string, Reader>> = {
  'publish-failed-alert': failedPosts,
  'watchman-paid-alert': scoutAlert,
  'actions-recommended': approvals,
  'home-overnight': overnight,
  'paid-budget-pacing': pacing,
  'fading-creative-alert': fading,
  'library-review-queue': reviewQueue,
  'home-creative': top,
  'organic-top-posts': top,
  'planner-week-glance': planner,
  'home-organic-week': organicWeek,
  'competitor-new-ads-alert': competitorAds,
};

/** Whether a stored module carries a read the order can look at. */
export const liveAhoraHasRead = (module: LiveAhoraModule): boolean =>
  module.envelope.status === 'ready' && module.envelope.data !== undefined;

/**
 * Every signal Ahora's base modules carry at this clock. Only the shared base counts (a person's
 * own answers are «Tus preguntas»); a removed module, or one with no stored read, says nothing.
 */
export function liveAhoraSignals(
  modules: readonly LiveAhoraModule[],
  clock: LiveAhoraClock,
): LiveAhoraSignal[] {
  const out: LiveAhoraSignal[] = [];
  for (const module of modules) {
    if (module.ownerUserId || module.state === 'removed' || !liveAhoraHasRead(module)) continue;
    const read = READERS[module.type];
    if (!read) continue;
    try {
      for (const item of read(module, module.envelope.data, clock))
        out.push({ ...item, from: module.id });
    } catch {
      // A stored read of another shape says nothing to the order; it never breaks Ahora.
    }
  }
  return liveAhoraOneTop(draftsOnce(out, modules));
}

/**
 * Drafts count once (M5): a day the planner's drafts count is not counted again from the approval
 * queue, and the queue's drafts with no day it names are the planner's when it counts any. Drafts
 * whose day passed are only the queue's (the planner counts what is still to go out).
 */
function draftsOnce(
  signals: readonly LiveAhoraSignal[],
  modules: readonly LiveAhoraModule[],
): LiveAhoraSignal[] {
  const typeOf = new Map(modules.map((module) => [module.id, module.type]));
  const from = (item: LiveAhoraSignal, type: string) =>
    item.code === 'M5' && typeOf.get(item.from) === type;
  const planned = new Set(
    signals.filter((item) => from(item, 'planner-week-glance')).map((item) => item.day),
  );
  return signals.filter((item) => {
    if (!from(item, 'actions-recommended')) return true;
    if (item.day) return !planned.has(item.day);
    return !(item.ref.endsWith(`:${UNDATED}`) && planned.size > 0);
  });
}

/** One C1 per slot (the strongest): the two halves of «Lo que mejor funcionó» are one top. */
export function liveAhoraOneTop(signals: readonly LiveAhoraSignal[]): LiveAhoraSignal[] {
  const tops = signals.filter((item) => item.code === 'C1');
  if (tops.length <= 1) return [...signals];
  const best = [...tops].sort((a, b) => b.points - a.points || b.at - a.at)[0] as LiveAhoraSignal;
  return signals.filter((item) => item.code !== 'C1' || item === best);
}
