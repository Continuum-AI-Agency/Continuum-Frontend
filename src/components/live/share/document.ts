// A canvas read as a document (stage 7: "PDF del tablero" and the client link): Jaina's brief as
// the cover, then the canvas's sections in the order the page reads them (key figures, highlights,
// then one per family), each module with its window and the source of its figures. Pure: the
// print view and the shared page draw from it, and the tests read it without a DOM.

import type { LiveModule, NarrativeData } from '@continuum/contracts';
import type { LiveFamily } from '../layout/families';
import { type LiveSectionKind, solveLiveStream } from '../layout/solver';
import { briefDataOf } from '../now/BriefHeadline';

export type CanvasDocumentSection = {
  /** `kpis`, `lead` or `family:<family>` (the solver's own keys). */
  key: string;
  kind: LiveSectionKind;
  family: LiveFamily | null;
  modules: LiveModule[];
};

export type CanvasDocument = {
  /** Jaina's brief, when the canvas's headline is a ready one: the cover. */
  brief: { module: LiveModule; data: NarrativeData } | null;
  sections: CanvasDocumentSection[];
};

/** The canvas's sections in reading order; a headline that is not a brief leads the highlights. */
export function canvasDocumentOf(
  modules: readonly LiveModule[],
  order: readonly string[] = [],
): CanvasDocument {
  const stream = solveLiveStream(modules, order);
  const byId = new Map(modules.map((module) => [module.id, module]));
  const headline = stream.headline ? (byId.get(stream.headline) ?? null) : null;
  const briefData = headline ? briefDataOf(headline) : null;
  const sections: CanvasDocumentSection[] = stream.sections.map((section) => ({
    key: section.key,
    kind: section.kind,
    family: section.family,
    modules: [...section.placements]
      .sort((a, b) => a.row - b.row || a.col - b.col)
      .flatMap((placement) => byId.get(placement.id) ?? []),
  }));
  if (headline && !briefData) {
    const lead = sections.find((section) => section.kind === 'lead');
    if (lead) lead.modules.unshift(headline);
    else {
      const at = sections[0]?.kind === 'kpis' ? 1 : 0;
      sections.splice(at, 0, { key: 'lead', kind: 'lead', family: null, modules: [headline] });
    }
  }
  return {
    brief: headline && briefData ? { module: headline, data: briefData } : null,
    sections: sections.filter((section) => section.modules.length > 0),
  };
}

export type ModuleWindow =
  | { kind: 'days'; days: number }
  | { kind: 'month'; month: 'this_month' | 'last_month' }
  | { kind: 'dates'; from: string; to: string };

const DAYS = /^last_(\d{1,3})d$/;
const DATES = /^(\d{4}-\d{2}-\d{2})\.\.(\d{4}-\d{2}-\d{2})$/;
const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;

/** The window a module's figures cover, when its read names one. */
export function moduleWindowOf(module: Pick<LiveModule, 'params' | 'spec'>): ModuleWindow | null {
  const range = module.params.range ?? module.spec.range ?? '';
  const days = DAYS.exec(range);
  if (days) return { kind: 'days', days: Number(days[1]) };
  if (range === 'this_month' || range === 'last_month') return { kind: 'month', month: range };
  const dates = DATES.exec(range);
  if (dates) return { kind: 'dates', from: dates[1] as string, to: dates[2] as string };
  const { since, until } = module.params;
  if (since && until && ISO_DAY.test(since) && ISO_DAY.test(until)) {
    return { kind: 'dates', from: since, to: until };
  }
  return null;
}

export type ModuleSource = {
  /** The platform the read is over (`meta`, `google`…), when its params name one. */
  platform: string | null;
  /** The tool that read it (`analytics_query`…), as the spec or the envelope names it. */
  tool: string | null;
  /** When the figures are true as of. */
  asOf: string | null;
};

/** Where a module's figures come from. */
export function moduleSourceOf(
  module: Pick<LiveModule, 'params' | 'spec' | 'envelope'>,
): ModuleSource {
  const tool =
    module.spec.tool?.trim() ||
    module.envelope.source.tool?.trim() ||
    module.envelope.source.action?.trim() ||
    null;
  return {
    platform: module.params.platform?.trim() || null,
    tool,
    asOf: module.envelope.asOf ?? null,
  };
}

/** A tool id as a person reads it: `analytics_query` → `analytics query`. */
export function readableTool(tool: string): string {
  return tool.replace(/[_-]+/g, ' ').trim();
}

/** The latest moment any figure on the canvas is true as of (the document's date). */
export function latestAsOf(
  modules: readonly Pick<LiveModule, 'envelope' | 'updatedAt'>[],
): string | null {
  let best: number | null = null;
  for (const module of modules) {
    const at = Date.parse(module.envelope.asOf ?? module.updatedAt);
    if (Number.isFinite(at) && (best === null || at > best)) best = at;
  }
  return best === null ? null : new Date(best).toISOString();
}
