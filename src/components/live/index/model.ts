// The index of a Live tab (owner pick A, "Lista bajo la pestaña", 2026-12-28): every part of the
// open tab in page order, grouped by the sections the page draws, each with what it holds on its
// right ("2 por decidir", "7", "leyendo", "no pude leer"). Pure: it is built from what the canvas
// already drew (the solved stream, its modules and the section titles it rendered) or from what
// Ejecutar already counted, never from a read of its own, so opening it costs no request.
//
//   canvas   the opening (a base tab's conclusion) or the headline module, then one group per
//            solved section (Cifras clave, Lo destacado, the families), then the reader's own
//            questions ("Tus preguntas"), one row per question, newest first.
//   Ejecutar the week's sentence, then its sections in the order the page draws them.
//
// A part that is still reading, could not be read or holds nothing stays listed (grey when empty)
// and still takes the reader to its notice.

import {
  LIVE_RECOMMENDED_ACTIONS_TYPE,
  type LiveArchetype,
  type LiveModule,
  type LiveReasonCode,
} from '@continuum/contracts';
import { type LiveStream, streamOrder } from '../layout/solver';

/** What kind of part a row is: its icon. A module's archetype, or one of the fixed parts. */
export type TabIndexIcon =
  | LiveArchetype
  | 'opening'
  | 'question'
  | 'execute-hero'
  | 'execute-acciones'
  | 'execute-plan'
  | 'execute-falta'
  | 'execute-lanzamientos'
  | 'execute-funciono';

export type TabIndexState = 'ready' | 'loading' | 'failed' | 'empty';

/** Where a row goes: a module's cell, the tab's opening, or an element of the page by id. */
export type TabIndexTarget =
  | { kind: 'module'; id: string }
  | { kind: 'opening' }
  | { kind: 'element'; id: string };

/** What a ready row says on its right. A row that is not ready says its state instead. */
export type TabIndexTrail =
  | { kind: 'count'; value: number; tone?: 'hot' | 'accent'; unit?: 'decide' }
  | { kind: 'time'; at: string };

export type TabIndexRow = {
  key: string;
  target: TabIndexTarget;
  title: string;
  icon: TabIndexIcon;
  state: TabIndexState;
  trail: TabIndexTrail | null;
  /** The note an empty row says ("nada listo"); the chrome's own words when absent. */
  emptyNote?: string;
  /**
   * The page section the part sits in (`data-section`). A section that draws its modules itself
   * (Ahora's slots) does not mark each one, so the row goes to its section instead.
   */
  section?: string;
};

export type TabIndexGroup = {
  key: string;
  /** The section's title as the page draws it; null for the opening row, which has none. */
  label: string | null;
  /** "Tus preguntas · 12": how many rows the group holds, said beside its label. */
  count: number | null;
  rows: TabIndexRow[];
  /** A long group shows its newest rows and a "Ver las N" row (Tus preguntas). */
  collapsible: boolean;
};

export type TabIndexModel = {
  /** The tab's parts (the opening and every module of the shared page). */
  parts: number;
  /** The reader's own questions. */
  questions: number;
  groups: TabIndexGroup[];
};

/** One layer of a canvas as it was drawn: what CanvasLayer publishes once it has laid it out. */
export type CanvasLayerIndex = {
  stream: LiveStream;
  modules: readonly LiveModule[];
  /** The section titles the page drew, by section key (`kpis`, `lead`, `family:performance`). */
  sectionLabels: Readonly<Record<string, string>>;
  /** The layer's own title ("Tus preguntas"): the personal layer is one group under it. */
  label?: string;
  /** The page opens with a base tab's conclusion (4B) instead of a headline module. */
  opening?: { label: string } | null;
  /** Groups the layer draws after its sections (Ahora's «Sin novedades» and what was taken off). */
  groups?: readonly TabIndexGroup[];
};

/** Ejecutar's parts as its page draws them: the sentence, then the sections in page order. */
export type ExecuteIndexInput = {
  hero: { id: string; label: string };
  sectionsLabel: string;
  sections: ReadonlyArray<{
    id: string;
    icon: TabIndexIcon;
    label: string;
    count: number;
    /** The count is something waiting on someone (Qué falta del cliente): drawn in red. */
    hot?: boolean;
    emptyNote: string;
  }>;
};

/** A collapsible group shows this many rows, unless only one more would hide behind "Ver las N". */
export const TAB_INDEX_SHOWN = 4;

/** Reasons a missing read gives when the platform refused or the read broke: "no pude leer". */
const FAILED_REASONS: ReadonlySet<LiveReasonCode> = new Set([
  'platform_error',
  'permission_denied',
  'read_failed',
  'not_deployed',
]);

/** What a module's row says about its read: still reading, could not read, nothing to show. */
export function rowStateOf(module: Pick<LiveModule, 'envelope'>): TabIndexState {
  const { status, reasonCode } = module.envelope;
  if (status === 'pending') return 'loading';
  if (status === 'unavailable') return 'failed';
  if (status === 'missing')
    return reasonCode && FAILED_REASONS.has(reasonCode) ? 'failed' : 'empty';
  return 'ready';
}

function moduleRow(module: LiveModule, pendingDecisions: number): TabIndexRow {
  const state = rowStateOf(module);
  const decide =
    state === 'ready' && module.type === LIVE_RECOMMENDED_ACTIONS_TYPE && pendingDecisions > 0;
  return {
    key: `module:${module.id}`,
    target: { kind: 'module', id: module.id },
    title: module.title,
    icon: module.archetype,
    state,
    trail: decide
      ? { kind: 'count', value: pendingDecisions, tone: 'accent', unit: 'decide' }
      : null,
  };
}

/** The modules of a stream by section, each in the order its cells read (row, then column). */
function sectionGroups(
  layer: CanvasLayerIndex,
  byId: ReadonlyMap<string, LiveModule>,
  pendingDecisions: number,
): TabIndexGroup[] {
  return layer.stream.sections.flatMap((section) => {
    const rows = [...section.placements]
      .sort((a, b) => a.row - b.row || a.col - b.col)
      .flatMap((placement) => {
        const module = byId.get(placement.id);
        return module ? [{ ...moduleRow(module, pendingDecisions), section: section.key }] : [];
      });
    if (rows.length === 0) return [];
    return [
      {
        key: section.key,
        label: layer.sectionLabels[section.key] ?? section.key,
        count: null,
        rows,
        collapsible: false,
      },
    ];
  });
}

/** The latest of some ISO times; an unreadable one counts as the oldest. */
function latest(times: readonly string[]): string {
  let best = times[0] ?? '';
  for (const time of times) {
    if ((Date.parse(time) || 0) > (Date.parse(best) || 0)) best = time;
  }
  return best;
}

/**
 * The reader's own layer as one row per question (`spec.asked`), newest first. A question goes to
 * the first of its modules in the order the layer reads; a module no question brought (a person's
 * own place) is a row of its own, under its title.
 */
function questionRows(layer: CanvasLayerIndex): TabIndexRow[] {
  const byId = new Map(layer.modules.map((module) => [module.id, module]));
  const asked = new Map<string, LiveModule[]>();
  const order: string[] = [];
  for (const id of streamOrder(layer.stream)) {
    const module = byId.get(id);
    if (!module) continue;
    const question = module.spec.asked?.trim();
    const key = question ? `question:${question}` : `module:${module.id}`;
    const list = asked.get(key);
    if (list) list.push(module);
    else {
      asked.set(key, [module]);
      order.push(key);
    }
  }
  const rows = order.map((key) => {
    const modules = asked.get(key) ?? [];
    const first = modules[0] as LiveModule;
    const states = modules.map(rowStateOf);
    const state: TabIndexState = states.includes('ready')
      ? 'ready'
      : states.includes('loading')
        ? 'loading'
        : states.includes('failed')
          ? 'failed'
          : 'empty';
    const question = key.startsWith('question:');
    const at = latest(modules.map((module) => module.createdAt));
    return {
      row: {
        key,
        target: { kind: 'module', id: first.id },
        title: question ? key.slice('question:'.length) : first.title,
        icon: question ? 'question' : first.archetype,
        state,
        trail: state === 'ready' ? { kind: 'time', at } : null,
      } satisfies TabIndexRow,
      at: Date.parse(at) || 0,
    };
  });
  // Newest first; the layer's own order breaks a tie.
  return rows
    .map((entry, index) => ({ ...entry, index }))
    .sort((a, b) => b.at - a.at || a.index - b.index)
    .map((entry) => entry.row);
}

/** A canvas tab's index: its opening or headline, its sections, then the reader's questions. */
export function buildCanvasIndex({
  base,
  personal = null,
  pendingDecisions = 0,
}: {
  base: CanvasLayerIndex | null;
  personal?: CanvasLayerIndex | null;
  /** Recommended actions waiting for a decision (the inbox count the page already read). */
  pendingDecisions?: number;
}): TabIndexModel {
  const groups: TabIndexGroup[] = [];
  if (base) {
    const byId = new Map(base.modules.map((module) => [module.id, module]));
    const headline = base.stream.headline ? byId.get(base.stream.headline) : undefined;
    const first: TabIndexRow | null = base.opening
      ? {
          key: 'opening',
          target: { kind: 'opening' },
          title: base.opening.label,
          icon: 'opening',
          state: 'ready',
          trail: null,
        }
      : headline
        ? moduleRow(headline, pendingDecisions)
        : null;
    if (first)
      groups.push({ key: 'top', label: null, count: null, rows: [first], collapsible: false });
    groups.push(...sectionGroups(base, byId, pendingDecisions));
    groups.push(...(base.groups ?? []).filter((group) => group.rows.length > 0));
  }
  const parts = groups.reduce((sum, group) => sum + group.rows.length, 0);
  const questions = personal ? questionRows(personal) : [];
  if (personal && questions.length > 0) {
    groups.push({
      key: 'personal',
      label: personal.label ?? null,
      count: questions.length,
      rows: questions,
      collapsible: true,
    });
  }
  return { parts, questions: questions.length, groups };
}

/** Ejecutar's index: the week's sentence, then each section with its count. */
export function buildExecuteIndex(input: ExecuteIndexInput): TabIndexModel {
  const hero: TabIndexRow = {
    key: input.hero.id,
    target: { kind: 'element', id: input.hero.id },
    title: input.hero.label,
    icon: 'execute-hero',
    state: 'ready',
    trail: null,
  };
  const sections = input.sections.map<TabIndexRow>((section) => {
    const empty = section.count <= 0;
    return {
      key: section.id,
      target: { kind: 'element', id: section.id },
      title: section.label,
      icon: section.icon,
      state: empty ? 'empty' : 'ready',
      trail: empty
        ? null
        : { kind: 'count', value: section.count, ...(section.hot ? { tone: 'hot' as const } : {}) },
      emptyNote: section.emptyNote,
    };
  });
  return {
    parts: 1 + sections.length,
    questions: 0,
    groups: [
      { key: 'top', label: null, count: null, rows: [hero], collapsible: false },
      {
        key: 'sections',
        label: input.sectionsLabel,
        count: null,
        rows: sections,
        collapsible: false,
      },
    ],
  };
}

/** The rows a group draws: a long collapsible one shows its first TAB_INDEX_SHOWN until opened. */
export function shownRows(group: TabIndexGroup, expanded: boolean): TabIndexRow[] {
  if (!group.collapsible || expanded || group.rows.length <= TAB_INDEX_SHOWN + 1) return group.rows;
  return group.rows.slice(0, TAB_INDEX_SHOWN);
}

/** Every row of a model, in page order. */
export function allRows(model: TabIndexModel): TabIndexRow[] {
  return model.groups.flatMap((group) => group.rows);
}

/** Where a part's box is on screen, top and bottom in px; null when it is not drawn. */
export type PartBox = { top: number; bottom: number } | null;

/**
 * "aquí": the part the reader is looking at, the first one in page order whose box still reaches
 * below the top of the view (`viewTop`, past a small margin). Null when none is drawn.
 */
export function currentRowKey(
  rows: readonly TabIndexRow[],
  boxOf: (row: TabIndexRow) => PartBox,
  viewTop: number,
  margin = 24,
): string | null {
  for (const row of rows) {
    const box = boxOf(row);
    if (box && box.bottom > viewTop + margin) return row.key;
  }
  return null;
}

/** The key a target glows under once the reader lands on it (store.ts `markArrival`). */
export function targetKey(target: TabIndexTarget): string {
  if (target.kind === 'module') return `module:${target.id}`;
  if (target.kind === 'opening') return 'opening';
  return `element:${target.id}`;
}
