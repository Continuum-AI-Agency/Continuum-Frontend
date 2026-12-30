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
//
// A slot or module with nothing of its own to say is a line under «Sin novedades», never a card
// (design rule 5): one whose every read says what is missing (no data yet, an account to connect
// or to choose), the summary when Jaina had nothing to write, and Setup, which says what is still
// to connect or that everything is. A line that lacks something carries the module's reason and
// its one fix. This holds for any plan the page is served, whichever contracts built it.

import {
  LIVE_AHORA_SETUP_TYPE,
  type LiveAction,
  type LiveAhoraPlan,
  type LiveAhoraWidth,
  type LiveLocale,
  type LiveModule,
  liveAhoraRisen,
  liveAhoraSlot,
  liveAhoraSlotOrder,
  packLiveAhoraRows,
  type TableData,
} from '@continuum/contracts';
import { fixToAction } from '../archetypes/actions';
import {
  drawsInFlow,
  type LiveContentOf,
  type LivePlacement,
  type LiveRowHeight,
  type LiveStream,
  type LiveStreamSection,
  moduleNeedsTall,
} from '../layout/solver';
import { ahoraPlaceCopy, joinWords } from './places/copy';

/** The part of a plan the layout reads (the page's held plan, or the one the modules give now). */
export type AhoraPlanView = Pick<
  LiveAhoraPlan,
  'order' | 'quiet' | 'hidden' | 'pinned' | 'demoted' | 'urgent' | 'slots'
>;

/** What a line that lacks something offers: the module's own fix (connect, choose an account). */
export type AhoraLineFix = { module: LiveModule; action: LiveAction };

/** A slot drawn as one line: folded («Sin novedades») or taken off Ahora by the reader. */
export type AhoraLine = {
  id: string;
  title: string;
  note: string | null;
  /** Something is missing (an account, a connection): the line says so instead of «nothing new». */
  lacks?: boolean;
  fix?: AhoraLineFix | null;
};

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

/** Paid, and the brand stopped paying: the Backend serves it without its read. */
const waitsForPayment = (module: LiveModule) =>
  module.envelope.status === 'missing' && module.envelope.reasonCode === 'payment_required';

/**
 * A member whose read only says what is missing (no data yet, an account to connect or choose):
 * inside a slot where another member speaks it is not drawn, and alone it folds to a line.
 */
const saysNothing = (module: LiveModule) =>
  module.envelope.status === 'missing' && !waitsForPayment(module);

const isSetup = (module: LiveModule) => module.type === LIVE_AHORA_SETUP_TYPE;
const reads = (module: LiveModule) => module.envelope.status === 'pending';

/** A machine code is not a reason a person reads (as the archetypes' own missing state says). */
const MACHINE_REASON = /^[\w.:/-]+$/;

/** A reason's first sentence, without its full stop (the line adds its own). */
function firstSentence(text: string | undefined): string | null {
  const trimmed = text?.trim();
  if (!trimmed || MACHINE_REASON.test(trimmed)) return null;
  const sentence = /^(.+?[.!?])(\s|$)/.exec(trimmed)?.[1] ?? trimmed;
  return sentence.replace(/[.!?]+$/, '');
}

/** Setup's rows not connected yet: their platforms, and the first one's way to connect. */
function setupLine(
  module: LiveModule,
  locale: LiveLocale,
): Pick<AhoraLine, 'note' | 'lacks' | 'fix'> {
  const copy = ahoraPlaceCopy(locale);
  const data = module.envelope.status === 'ready' ? (module.envelope.data as TableData) : null;
  const rows = Array.isArray(data?.rows) ? data.rows : [];
  const missing = rows.filter((row) => {
    const tone = row.cells.status?.badge?.tone;
    return tone === 'warning' || tone === 'bad';
  });
  if (missing.length === 0) return { note: copy.lines.allConnected, lacks: false, fix: null };
  const platforms = missing.map((row) => row.cells.platform?.text ?? row.key);
  const way = missing.find((row) => row.action)?.action;
  return {
    note: copy.lines.toConnect(joinWords(platforms, copy.waiting.and)),
    lacks: true,
    fix: way ? { module, action: { ...way, label: copy.lines.connect } } : null,
  };
}

function widthOfModule(module: LiveModule | undefined): LiveAhoraWidth {
  if (!module) return 'narrow';
  if (module.size === 'XL') return 'full';
  return module.size === 'L' ? 'wide' : 'narrow';
}

/** Where a line goes among «Sin novedades»: the summary's, Setup's, then the slot table's order. */
function lineRank(id: string, byId: ReadonlyMap<string, LiveModule>): number {
  if (liveAhoraSlot(id)?.first) return -2;
  const module = id.startsWith(MODULE_KEY) ? byId.get(id.slice(MODULE_KEY.length)) : undefined;
  if (module && isSetup(module)) return -1;
  return id.startsWith(MODULE_KEY) ? Number.MAX_SAFE_INTEGER : liveAhoraSlotOrder(id);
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
  scoutQuiet = false,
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
  /** Scout read the night and found nothing: «Anoche»'s line says so for both. */
  scoutQuiet?: boolean;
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
  // Held as a card, but with nothing of its own to say: a line. Setup always is once read; a slot
  // the page now has a signal for (Scout's night in «Anoche») still speaks.
  const folds = (id: string) => {
    const members = membersHere(id);
    if (members.length === 0 || members.some(reads) || isPaused(id)) return false;
    if (members.every(isSetup)) return true;
    if (live.slots[id]?.standing === 'signals') return false;
    return members.every((module) => saysNothing(module) || waitsForPayment(module));
  };

  const held = drawnOrder(shown, live);
  const folded = held.filter(folds);
  const order = held.filter((id) => !folded.includes(id));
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
  // A folded line: what the slot says when it has nothing new, or what its module says is missing
  // with its one fix (an account to connect or choose); Setup says what is left to connect.
  const quietLine = (id: string): AhoraLine => {
    const members = membersHere(id);
    const setup = members.find(isSetup);
    if (setup) return { ...line(id, null), ...setupLine(setup, locale) };
    const lacking = members.find(
      (module) => saysNothing(module) && module.envelope.reasonCode !== 'no_data',
    );
    if (lacking) {
      const fix = lacking.envelope.fix;
      return {
        ...line(
          id,
          firstSentence(lacking.envelope.reason) ?? liveAhoraSlot(id)?.quiet[locale] ?? null,
        ),
        lacks: true,
        fix: fix ? { module: lacking, action: fixToAction(fix) } : null,
      };
    }
    if (id === 'overnight' && scoutQuiet)
      return line(id, ahoraPlaceCopy(locale).overnight.quietWithScout);
    const slotQuiet = liveAhoraSlot(id)?.quiet[locale];
    if (slotQuiet) return line(id, slotQuiet);
    return line(id, firstSentence(members[0]?.envelope.reason));
  };
  const drawn = new Set(order);
  const quiet = [...new Set([...shown.quiet, ...folded])]
    .filter((id) => !drawn.has(id) && !live.hidden.includes(id) && !isPaused(id))
    .filter((id) => membersHere(id).length > 0 || liveAhoraSlot(id) !== undefined)
    .sort((a, b) => lineRank(a, byId) - lineRank(b, byId))
    .map(quietLine);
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
