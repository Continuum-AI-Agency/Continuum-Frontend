// Ahora, laid out (owner pick B, adaptive order approved 2026-12-29). Pure: the plan the page holds,
// the plan the modules on screen give now, and the modules in; the canvas stream LiveGrid draws,
// the folded «Sin novedades» lines and the slots the reader took off Ahora out.
//
// The order is the plan the page HOLDS (`shown`): it was set when Ahora opened and does not move
// while the reader looks (design §3.3 rule 6). What changes underneath — a read landing, a new
// alert — moves only the modules inside their slot (`live` says which modules each slot holds now);
// a slot that would climb, or one that now has something to say, waits for the pill «N novedades
// arriba» (`risenSlots`). A module Ahora has no slot for that was not on the page when it opened
// is drawn after the ranked slots, so nothing new hides.
//
// Each slot is one section of the stream, titled with its slot's title; the sections fill rows in
// the plan's order (`packLiveAhoraRows`: wide + narrow, narrow + wide, narrow + narrow, full
// alone), one band per row. The summary is the canvas headline.

import {
  type LiveAhoraPlan,
  type LiveAhoraWidth,
  type LiveLocale,
  type LiveModule,
  liveAhoraRisen,
  liveAhoraSlot,
  packLiveAhoraRows,
} from '@continuum/contracts';
import {
  drawsInFlow,
  type LiveContentOf,
  type LivePlacement,
  type LiveRowHeight,
  type LiveStream,
  type LiveStreamSection,
  moduleNeedsTall,
} from '../layout/solver';

/** The part of a plan the layout reads (the page's held plan, or the one the modules give now). */
export type AhoraPlanView = Pick<
  LiveAhoraPlan,
  'order' | 'quiet' | 'hidden' | 'pinned' | 'demoted' | 'urgent' | 'slots'
>;

/** A slot drawn as one line: folded («Sin novedades») or taken off Ahora by the reader. */
export type AhoraLine = { id: string; title: string; note: string | null };

/**
 * The paused line for what watches the campaigns: Scout's alerts and Optimizer's night, one line
 * («Scout y Optimizer · no vigilan tus campañas desde el 26 dic», approved S5).
 */
export const AHORA_WATCH_LINE = 'watch';
const WATCH_TYPES = new Set(['watchman-paid-alert', 'home-overnight']);
const WATCH_TITLE: Record<LiveLocale, string> = {
  es: 'Scout y Optimizer',
  en: 'Scout and Optimizer',
};

export type AhoraLayout = {
  stream: LiveStream;
  /** «Sin novedades»: slots with nothing to say, in the slot table's order. */
  quiet: AhoraLine[];
  /** The slots the reader took off Ahora («Quitar de Ahora»), to bring back. */
  hidden: AhoraLine[];
  /**
   * «En pausa hasta que se pague» (S5): slots whose every module waits for the brand to pay. They
   * are one line each, never a figure: a last read would look like today's.
   */
  paused: AhoraLine[];
  /** Modules whose own title only repeats their slot's («Anoche» under «Anoche»): said once. */
  echoes: ReadonlySet<string>;
};

const sameTitle = (a: string, b: string) =>
  a.trim().toLocaleLowerCase() === b.trim().toLocaleLowerCase();

const MODULE_KEY = 'module:';
const SUMMARY = 'summary';

/** A plan entry's modules: a slot's members, or the one module a `module:<id>` entry is. */
function membersOf(id: string, live: AhoraPlanView, shown: AhoraPlanView): string[] {
  if (id.startsWith(MODULE_KEY)) return [id.slice(MODULE_KEY.length)];
  return live.slots[id]?.modules ?? shown.slots[id]?.modules ?? [];
}

/** A member with no data, inside a slot where another member has something to show. */
const saysNothing = (module: LiveModule) =>
  module.envelope.status === 'missing' && module.envelope.reasonCode === 'no_data';

/** Paid, and the brand stopped paying: the Backend serves it without its read. */
const waitsForPayment = (module: LiveModule) =>
  module.envelope.status === 'missing' && module.envelope.reasonCode === 'payment_required';

function widthOfModule(module: LiveModule | undefined): LiveAhoraWidth {
  if (!module) return 'narrow';
  if (module.size === 'XL') return 'full';
  return module.size === 'L' ? 'wide' : 'narrow';
}

function titleOf(id: string, locale: LiveLocale, byId: ReadonlyMap<string, LiveModule>): string {
  const slot = liveAhoraSlot(id);
  if (slot) return slot.title[locale];
  return byId.get(id.slice(MODULE_KEY.length))?.title ?? id;
}

/**
 * The order the page draws: the held order (minus what left Ahora), then what is new on the canvas
 * and was neither folded nor taken off when the page opened.
 */
export function drawnOrder(shown: AhoraPlanView, live: AhoraPlanView): string[] {
  const present = new Set([...live.order, ...live.quiet]);
  const held = shown.order.filter((id) => present.has(id) && !live.hidden.includes(id));
  const known = new Set([...shown.order, ...shown.quiet, ...shown.hidden]);
  const fresh = live.order.filter((id) => !known.has(id));
  return [...held, ...fresh];
}

/**
 * What would sit higher if the reader took the new order: a slot new to the ranked part (it had
 * nothing to say, or was not there), or one that climbed past another. A slot that only left does
 * not lift the ones under it.
 */
export function risenSlots(shown: AhoraPlanView, live: AhoraPlanView): string[] {
  const next = live.order;
  const both = new Set(next.filter((id) => shown.order.includes(id)));
  const fresh = next.filter((id) => !both.has(id));
  const climbed = liveAhoraRisen(
    shown.order.filter((id) => both.has(id)),
    next.filter((id) => both.has(id)),
  );
  return [...fresh, ...climbed].filter((id) => id !== SUMMARY);
}

export function ahoraLayout({
  shown,
  live,
  modules,
  locale,
  contentOf,
  paused: brandPaused = false,
}: {
  shown: AhoraPlanView;
  live: AhoraPlanView;
  /** The base layer's modules (as the layout sees them: a module reading holds its last answer). */
  modules: readonly LiveModule[];
  locale: LiveLocale;
  contentOf: LiveContentOf;
  /**
   * The brand is paused for non-payment (S5): the summary folds to a line too, since its figures are
   * a last read that would look like today's.
   */
  paused?: boolean;
}): AhoraLayout {
  const byId = new Map(
    modules.filter((module) => module.state !== 'removed').map((module) => [module.id, module]),
  );
  const drawnMembers = (id: string): LiveModule[] => {
    const members = membersOf(id, live, shown).flatMap((moduleId) => byId.get(moduleId) ?? []);
    const speaking = members.filter((module) => !saysNothing(module) && !waitsForPayment(module));
    return speaking.length > 0 ? speaking : members.slice(0, 1);
  };
  const membersHere = (id: string) =>
    membersOf(id, live, shown).flatMap((moduleId) => byId.get(moduleId) ?? []);
  const isPaused = (id: string) => {
    const members = membersHere(id);
    return members.length > 0 && members.every(waitsForPayment);
  };

  const order = drawnOrder(shown, live);
  const headline =
    !brandPaused && order.includes(SUMMARY) ? (drawnMembers(SUMMARY)[0]?.id ?? null) : null;
  const ranked = order.filter(
    (id) => id !== SUMMARY && !isPaused(id) && drawnMembers(id).length > 0,
  );
  const widthOf = (id: string): LiveAhoraWidth =>
    liveAhoraSlot(id)?.width ?? widthOfModule(drawnMembers(id)[0]);

  const sections: LiveStreamSection[] = [];
  const echoes = new Set<string>();
  packLiveAhoraRows(ranked, widthOf).forEach((row, band) => {
    let col = 1;
    for (const { id, span } of row.slots) {
      const members = drawnMembers(id);
      const placements: LivePlacement[] = members.map((module, index) => ({
        id: module.id,
        col: 1,
        colSpan: span,
        row: index + 1,
        rowSpan: 1,
        tall: moduleNeedsTall(module, contentOf),
        ...(drawsInFlow(module) ? { flow: true } : {}),
      }));
      const rows: LiveRowHeight[] = placements.map((placement) =>
        placement.flow ? 'fit' : placement.tall ? 'tall' : 'short',
      );
      const lead = [...members].sort((a, b) =>
        a.updatedAt === b.updatedAt ? 0 : a.updatedAt < b.updatedAt ? 1 : -1,
      )[0];
      const slot = liveAhoraSlot(id);
      const title = titleOf(id, locale, byId);
      for (const module of members) if (sameTitle(module.title, title)) echoes.add(module.id);
      sections.push({
        key: `ahora:${id}`,
        kind: 'ahora',
        family: null,
        title,
        ...(slot ? { slot: slot.id } : {}),
        placements,
        rows,
        columns: span,
        band,
        col,
        leadId: lead?.id ?? '',
        updatedAt: lead?.updatedAt ?? '',
      });
      col += span;
    }
  });

  const line = (id: string, note: string | null): AhoraLine => ({
    id,
    title: titleOf(id, locale, byId),
    note,
  });
  const drawn = new Set(order);
  const quiet = shown.quiet
    .filter((id) => !drawn.has(id) && !live.hidden.includes(id) && !isPaused(id))
    .map((id) => line(id, liveAhoraSlot(id)?.quiet[locale] ?? null));
  const hidden = [...new Set([...live.hidden])].map((id) => line(id, null));
  // «En pausa hasta que se pague»: the summary first when the brand is paused, then each slot whose
  // every module waits for payment, and each paused module of a slot that still says something (a
  // Scout alert inside «Lo que espera de ti»). What watches the campaigns is one line.
  const paused: AhoraLine[] = [];
  const said = new Set<string>();
  const add = (next: AhoraLine) => {
    if (said.has(next.id)) return;
    said.add(next.id);
    paused.push(next);
  };
  if (brandPaused && order.includes(SUMMARY) && !live.hidden.includes(SUMMARY))
    add(line(SUMMARY, null));
  for (const id of new Set([...order, ...shown.quiet])) {
    if (id === SUMMARY || live.hidden.includes(id)) continue;
    const waiting = membersHere(id).filter(waitsForPayment);
    if (waiting.length === 0) continue;
    const whole = isPaused(id);
    const watching = waiting.every((module) => WATCH_TYPES.has(module.type));
    if (watching) add({ id: AHORA_WATCH_LINE, title: WATCH_TITLE[locale], note: null });
    else if (whole) add(line(id, null));
    else for (const module of waiting) add(line(`${MODULE_KEY}${module.id}`, null));
  }

  return {
    stream: { headline, latestTurn: null, sections },
    quiet,
    hidden,
    paused,
    echoes,
  };
}
