// Continuum Live — compare side by side (V2, lane S: F10). Byte-identical in both contracts copies.
//
// "Duplicar cualquier Module cambiando un solo ingrediente (rango, plataforma o cuenta). Los dos
// quedan juntos con la misma escala."
//
// A compare copies a module through its Recipe (F03): the Backend reads the module's Recipe, takes
// the one chip the person picked — `range`, or `filter` (account or platform) — and places a second
// module with that statement, re-read by its own real mapper. The copy carries the link in its
// spec (`spec.args[LIVE_COMPARE_ARG]`), which the store keeps with the row, so the pair survives a
// reload and a refresh without a schema change. The Frontend draws a linked pair together, on one
// scale computed from both payloads (`liveSharedScale`).

import { z } from 'zod';
import {
  type ArchetypeData,
  type LiveArchetype,
  liveUnitSchema,
  parseArchetypeData,
} from '../archetypes';
import { liveLocalizedSchema } from '../catalog';
import { type LiveModule, liveModuleSchema, liveParamsSchema } from '../module';

/** The key in the copy's `spec.args` that names the module it compares against. */
export const LIVE_COMPARE_ARG = 'liveCompare';

/** The ingredients a compare may change: the range, or the account / platform filter. */
export const liveCompareIngredientSchema = z.enum(['range', 'filter']);
export type LiveCompareIngredient = z.infer<typeof liveCompareIngredientSchema>;

export const liveCompareLinkSchema = z.object({
  /** The module the copy compares against. */
  with: z.string().uuid(),
  /** That module's statement: saving a canvas gives its modules new ids, and the pair is found
   *  again by statement on the new canvas. */
  withType: z.string().min(1),
  withParams: liveParamsSchema,
  ingredient: liveCompareIngredientSchema,
  /** The chip's value on each side, in words ("Últimos 7 días" vs "Últimos 30 días"). */
  from: liveLocalizedSchema,
  to: liveLocalizedSchema,
});
export type LiveCompareLink = z.infer<typeof liveCompareLinkSchema>;

/** One value range both modules of a pair are drawn on. */
export const liveSharedScaleSchema = z.object({
  unit: liveUnitSchema,
  currency: z.string().length(3).optional(),
  min: z.number(),
  max: z.number(),
});
export type LiveSharedScale = z.infer<typeof liveSharedScaleSchema>;

// --- HTTP ----------------------------------------------------------------------------------------

/** POST LIVE_SHARE_HTTP_PATHS.compare (`:id` = the module to copy). Flat (agent-safe). */
export const liveCompareRequestSchema = z.object({
  brandId: z.string().uuid(),
  ingredient: liveCompareIngredientSchema,
  /** The picked alternative's `value`, from the module's Recipe chip. */
  value: z.string().min(1).max(200),
});
export type LiveCompareRequest = z.infer<typeof liveCompareRequestSchema>;

export const liveCompareResponseSchema = z.object({
  original: liveModuleSchema,
  copy: liveModuleSchema,
  link: liveCompareLinkSchema,
  /** Null when the two payloads have no common numeric scale (different units, nothing ready). */
  scale: liveSharedScaleSchema.nullable(),
});
export type LiveCompareResponse = z.infer<typeof liveCompareResponseSchema>;

// --- reading a pair ------------------------------------------------------------------------------

/** The link a module carries when it is the copy side of a compare pair. */
export function liveCompareLinkOf(module: Pick<LiveModule, 'spec'>): LiveCompareLink | null {
  const raw = module.spec.args[LIVE_COMPARE_ARG];
  const parsed = liveCompareLinkSchema.safeParse(raw);
  return parsed.success ? parsed.data : null;
}

export type LiveComparePair<T extends LiveModule = LiveModule> = {
  original: T;
  copy: T;
  link: LiveCompareLink;
};

const sameParams = (a: Readonly<Record<string, string>>, b: Readonly<Record<string, string>>) => {
  const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
  for (const key of keys) if (a[key] !== b[key]) return false;
  return true;
};

/**
 * The compare pairs among one canvas's modules: a copy whose original is also there — by id, or
 * by statement after the canvas was saved under new ids (first copy wins).
 */
export function liveComparePairs<T extends LiveModule>(
  modules: readonly T[],
): LiveComparePair<T>[] {
  const byId = new Map(modules.map((module) => [module.id, module]));
  const taken = new Set<string>();
  const pairs: LiveComparePair<T>[] = [];
  for (const copy of modules) {
    const link = liveCompareLinkOf(copy);
    if (!link || link.with === copy.id) continue;
    const original =
      byId.get(link.with) ??
      modules.find(
        (candidate) =>
          candidate.id !== copy.id &&
          candidate.canvasId === copy.canvasId &&
          candidate.type === link.withType &&
          sameParams(candidate.params, link.withParams),
      );
    if (!original || taken.has(original.id) || taken.has(copy.id)) continue;
    taken.add(original.id);
    taken.add(copy.id);
    pairs.push({ original, copy, link });
  }
  return pairs;
}

// --- the shared scale ----------------------------------------------------------------------------

type Extent = { unit: LiveSharedScale['unit']; currency?: string; values: number[] };

const finite = (values: ReadonlyArray<number | null | undefined>): number[] =>
  values.filter((value): value is number => typeof value === 'number' && Number.isFinite(value));

function extentOf(archetype: LiveArchetype, data: unknown): Extent | null {
  const parsed = parseArchetypeData(archetype, data);
  if (!parsed.ok) return null;
  const figureExtent = (
    figures: ReadonlyArray<ArchetypeData['metric_hero']['figure']>,
  ): Extent | null => {
    const first = figures[0];
    if (!first) return null;
    const same = figures.filter(
      (figure) => figure.unit === first.unit && figure.currency === first.currency,
    );
    return {
      unit: first.unit,
      ...(first.currency ? { currency: first.currency } : {}),
      values: finite(same.map((f) => f.value)),
    };
  };
  switch (archetype) {
    case 'timeseries': {
      const d = parsed.data as ArchetypeData['timeseries'];
      return {
        unit: d.unit,
        ...(d.currency ? { currency: d.currency } : {}),
        values: finite(d.series.flatMap((series) => series.points.map((point) => point.value))),
      };
    }
    case 'metric_hero': {
      const d = parsed.data as ArchetypeData['metric_hero'];
      const extent = figureExtent([d.figure]);
      return (
        extent && {
          ...extent,
          values: [...extent.values, ...finite((d.spark ?? []).map((p) => p.value))],
        }
      );
    }
    case 'gauge':
      return figureExtent([(parsed.data as ArchetypeData['gauge']).figure]);
    case 'kpi_strip': {
      const first = (parsed.data as ArchetypeData['kpi_strip']).figures[0];
      return first ? figureExtent([first]) : null;
    }
    case 'comparison': {
      const d = parsed.data as ArchetypeData['comparison'];
      const label = d.subjects[0]?.figures[0]?.label;
      return figureExtent(
        d.subjects.flatMap((subject) => subject.figures.filter((figure) => figure.label === label)),
      );
    }
    case 'ranked_list':
      return figureExtent(
        (parsed.data as ArchetypeData['ranked_list']).items.map((item) => item.figure),
      );
    case 'breakdown':
      return figureExtent(
        (parsed.data as ArchetypeData['breakdown']).slices.map((slice) => slice.figure),
      );
    case 'funnel':
      return figureExtent(
        (parsed.data as ArchetypeData['funnel']).stages.map((stage) => stage.figure),
      );
    default:
      return null;
  }
}

/**
 * One scale for both modules of a pair: the lowest and highest measured value across both
 * payloads (from zero when every value is positive), when both are ready, draw the same archetype
 * and measure in the same unit and currency. Null otherwise — the pair is then drawn side by side,
 * each on its own scale, and says so.
 */
export function liveSharedScale(
  a: Pick<LiveModule, 'archetype' | 'envelope'>,
  b: Pick<LiveModule, 'archetype' | 'envelope'>,
): LiveSharedScale | null {
  if (a.archetype !== b.archetype) return null;
  if (a.envelope.status !== 'ready' || b.envelope.status !== 'ready') return null;
  const left = extentOf(a.archetype, a.envelope.data);
  const right = extentOf(b.archetype, b.envelope.data);
  if (!left || !right || left.unit !== right.unit || left.currency !== right.currency) return null;
  const values = [...left.values, ...right.values];
  if (values.length === 0) return null;
  const min = Math.min(0, ...values);
  const max = Math.max(...values);
  return {
    unit: left.unit,
    ...(left.currency ? { currency: left.currency } : {}),
    min,
    max: max === min ? min + 1 : max,
  };
}

/** Where a value sits on a shared scale, 0..1 (for bars and markers drawn on it). */
export function liveScalePosition(scale: LiveSharedScale, value: number): number {
  const span = scale.max - scale.min;
  if (span <= 0) return 0;
  return Math.min(1, Math.max(0, (value - scale.min) / span));
}
