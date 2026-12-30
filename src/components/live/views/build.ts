// The pure half of the composed-view renderer: a validated LiveComposedView read into what the
// blocks draw. A form block becomes the archetype payload the renderer already knows (timeseries,
// ranked_list, breakdown, funnel), so its shape and form are picked exactly as a module's are
// (forms/shape.ts, forms/choose.ts); an annotation rides its target series as a marked point; a
// text block is cut into words and cited figures. No React, no locale state.

import {
  type BreakdownData,
  type FunnelData,
  formatLiveDate,
  type LiveAnomaly,
  type LiveComposedBlock,
  type LiveComposedFigure,
  type LiveComposedView,
  type LiveDelta,
  type LiveFigure,
  type LiveLocale,
  liveFigureOfComposed,
  type RankedListData,
  type TimeseriesData,
} from '@continuum/contracts';
import { chooseForm } from '../forms/choose';
import { metricOf, shapeOf, type VisualShape } from '../forms/shape';
import type { AnyFormSpec } from '../forms/types';

export type FormBlock = Extract<LiveComposedBlock, { kind: 'form' }>;
export type AnnotationBlock = Extract<LiveComposedBlock, { kind: 'annotation' }>;
export type FiguresById = ReadonlyMap<string, LiveComposedFigure>;

export function figuresById(view: Pick<LiveComposedView, 'figures'>): FiguresById {
  return new Map(view.figures.map((figure) => [figure.id, figure]));
}

/** The annotations of a view, by the block they annotate. */
export function annotationsByTarget(
  view: Pick<LiveComposedView, 'blocks'>,
): Map<string, AnnotationBlock[]> {
  const out = new Map<string, AnnotationBlock[]>();
  for (const block of view.blocks) {
    if (block.kind !== 'annotation') continue;
    out.set(block.target, [...(out.get(block.target) ?? []), block]);
  }
  return out;
}

/** The blocks that take a grid cell: an annotation draws on its target, unless its target is gone. */
export function cellBlocks(view: Pick<LiveComposedView, 'blocks'>): LiveComposedBlock[] {
  const forms = new Set(view.blocks.filter((block) => block.kind === 'form').map((b) => b.id));
  return view.blocks.filter((block) => block.kind !== 'annotation' || !forms.has(block.target));
}

/** A block's span, never wider than the grid. */
export function spanOf(block: Pick<LiveComposedBlock, 'span'>, columns: number): number {
  return Math.max(1, Math.min(block.span ?? 1, columns));
}

const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;

const figureOf = (figures: FiguresById, ref: string): LiveFigure | null => {
  const figure = figures.get(ref);
  return figure ? liveFigureOfComposed(figure) : null;
};

/** The series an annotation names: by label, the block's first when it names none. */
function seriesIndexOf(block: FormBlock, annotation: AnnotationBlock): number {
  if (!annotation.series) return 0;
  return block.series.findIndex((series) => series.label === annotation.series);
}

function anomaliesOf(
  block: FormBlock,
  annotations: readonly AnnotationBlock[],
  figures: FiguresById,
): LiveAnomaly[] {
  const out: LiveAnomaly[] = [];
  for (const annotation of annotations) {
    const index = seriesIndexOf(block, annotation);
    const series = block.series[index];
    const at = series?.points.findIndex((point) => point.x === annotation.x) ?? -1;
    const point = series?.points[at];
    const figure = point ? figures.get(point.figure) : undefined;
    if (!series || !point || !figure) continue;
    const before = at > 0 ? figures.get(series.points[at - 1]?.figure ?? '') : undefined;
    out.push({
      t: annotation.x,
      value: figure.value,
      direction: before && before.value > figure.value ? 'down' : 'up',
      severity: 'medium',
      reason: { es: annotation.note, en: annotation.note },
      series: `s${index}`,
      good: null,
    });
  }
  return out;
}

export type FormPayload =
  | { archetype: 'timeseries'; data: TimeseriesData }
  | { archetype: 'ranked_list'; data: RankedListData }
  | { archetype: 'breakdown'; data: BreakdownData }
  | { archetype: 'funnel'; data: FunnelData };

/** A form block as the archetype payload its form names; null when a figure it cites is missing. */
export function formPayloadOf(
  block: FormBlock,
  figures: FiguresById,
  annotations: readonly AnnotationBlock[] = [],
): FormPayload | null {
  const lines = block.series.map((series) => ({
    label: series.label,
    points: series.points.map((point) => ({ x: point.x, figure: figureOf(figures, point.figure) })),
  }));
  if (lines.some((line) => line.points.some((point) => !point.figure))) return null;
  const first = lines[0];
  const head = first?.points[0]?.figure;
  if (!first || !head) return null;
  const points = first.points as Array<{ x: string; figure: LiveFigure }>;
  const title = block.title ?? first.label;

  switch (block.form) {
    case 'timeseries': {
      const anomalies = anomaliesOf(block, annotations, figures);
      return {
        archetype: 'timeseries',
        data: {
          unit: head.unit,
          ...(head.currency ? { currency: head.currency } : {}),
          granularity: points.every((point) => ISO_DAY.test(point.x)) ? 'day' : 'cycle',
          series: lines.map((line, index) => ({
            key: `s${index}`,
            label: line.label,
            points: line.points.map((point) => ({
              t: point.x,
              value: point.figure?.value ?? null,
            })),
          })),
          ...(anomalies.length > 0 ? { anomalies } : {}),
        },
      };
    }
    case 'ranked_list': {
      const others = lines.slice(1, 4);
      const items = points.map((point, index) => {
        const secondary = others
          .map((line) => line.points.find((other) => other.x === point.x)?.figure)
          .filter((figure): figure is LiveFigure => figure != null);
        return {
          key: `i${index}`,
          label: point.x,
          figure: point.figure,
          ...(secondary.length > 0 ? { secondary } : {}),
        };
      });
      const ascending = block.order === 'asc';
      items.sort((a, b) => {
        const gap = (a.figure.value ?? 0) - (b.figure.value ?? 0);
        return ascending ? gap : -gap;
      });
      return { archetype: 'ranked_list', data: { rankedBy: title, items } };
    }
    case 'breakdown': {
      const whole = block.whole ? figureOf(figures, block.whole) : null;
      return {
        archetype: 'breakdown',
        data: {
          dimension: title,
          ...(whole ? { total: whole } : {}),
          slices: points.map((point, index) => ({
            key: `p${index}`,
            label: point.x,
            figure: point.figure,
            share:
              whole?.value && point.figure.value != null
                ? Math.min(1, Math.max(0, point.figure.value / whole.value))
                : null,
          })),
        },
      };
    }
    case 'funnel': {
      if (points.length < 2) return null;
      return {
        archetype: 'funnel',
        data: {
          stages: points.map((point, index) => {
            const previous = index > 0 ? points[index - 1]?.figure.value : null;
            const value = point.figure.value;
            return {
              key: `f${index}`,
              label: point.x,
              figure: point.figure,
              fromPrevious: previous && value != null ? value / previous : null,
            };
          }),
        },
      };
    }
  }
}

export type DrawnForm = {
  payload: FormPayload;
  shape: VisualShape | null;
  form: AnyFormSpec | null;
};

/** The payload, its shape and the best form for it — the way ArchetypeBody picks for a module. */
export function drawnFormOf(
  block: FormBlock,
  figures: FiguresById,
  annotations: readonly AnnotationBlock[] = [],
): DrawnForm | null {
  const payload = formPayloadOf(block, figures, annotations);
  if (!payload) return null;
  const shape = shapeOf(payload.archetype, payload.data);
  return { payload, shape, form: shape ? chooseForm(shape) : null };
}

export type FlowBlock = Extract<LiveComposedBlock, { kind: 'flow' }>;

/** A flow block as the canvas's own sankey; null when no band of it can be drawn. */
export function drawnFlowOf(
  block: FlowBlock,
  figures: FiguresById,
): Pick<DrawnForm, 'form' | 'shape'> | null {
  const sources = new Set(block.links.map((link) => link.from));
  const targets = new Set(block.links.map((link) => link.to));
  const names = [...new Set([...sources, ...targets])];
  const keyOf = (name: string) => `n${names.indexOf(name)}`;
  const flows = block.links.flatMap((link, index) => {
    const amount = figureOf(figures, link.figure);
    return amount ? [{ key: `l${index}`, from: keyOf(link.from), to: keyOf(link.to), amount }] : [];
  });
  if (flows.length !== block.links.length) return null;
  const shape = shapeOf('sankey', {
    nodes: names.map((name) => ({
      key: keyOf(name),
      label: name,
      kind: !targets.has(name) ? 'budget' : sources.has(name) ? 'other' : 'result',
    })),
    flows,
  });
  const form = shape ? chooseForm(shape) : null;
  return shape && form ? { form, shape } : null;
}

/** The change from `previous` to `current`, as a delta the shared formatter prints. */
export function deltaBetween(
  current: Pick<LiveComposedFigure, 'value' | 'label' | 'unit' | 'currency'>,
  previous: Pick<LiveComposedFigure, 'value'>,
): LiveDelta | null {
  if (previous.value === 0) return null;
  const value = ((current.value - previous.value) / Math.abs(previous.value)) * 100;
  const direction = value > 0 ? 'up' : value < 0 ? 'down' : 'flat';
  const metric = metricOf(current);
  const good =
    direction === 'flat' || metric.neutral ? null : (direction === 'down') === metric.lowIsGood;
  return { value, kind: 'percent', direction, good };
}

/** The days a figure covers, as a short label ("2 dic – 8 dic"); null for a current-state read. */
export function windowLabel(
  figure: Pick<LiveComposedFigure, 'window'>,
  locale: LiveLocale,
): string | null {
  if (!figure.window) return null;
  const { since, until } = figure.window;
  return since === until
    ? formatLiveDate(since, locale)
    : `${formatLiveDate(since, locale)} – ${formatLiveDate(until, locale)}`;
}

export type TextSegment =
  | { kind: 'words'; text: string; emphasis: 'strong' | 'em' | null }
  | { kind: 'figure'; ref: string; emphasis: 'strong' | 'em' | null };

const CITATION = /\{\{\s*([a-z][a-z0-9_]{0,31})\s*\}\}/g;
const MARKUP = /\*\*([^*]+)\*\*|\*([^*]+)\*/g;

function citationsIn(text: string, emphasis: TextSegment['emphasis']): TextSegment[] {
  const out: TextSegment[] = [];
  let last = 0;
  for (const match of text.matchAll(CITATION)) {
    const at = match.index ?? 0;
    if (at > last) out.push({ kind: 'words', text: text.slice(last, at), emphasis });
    out.push({ kind: 'figure', ref: match[1] as string, emphasis });
    last = at + match[0].length;
  }
  if (last < text.length) out.push({ kind: 'words', text: text.slice(last), emphasis });
  return out;
}

/** A text block's body (markdown-lite: **bold**, *italic*) cut into words and cited figures. */
export function textSegmentsOf(body: string): TextSegment[] {
  const out: TextSegment[] = [];
  let last = 0;
  for (const match of body.matchAll(MARKUP)) {
    const at = match.index ?? 0;
    if (at > last) out.push(...citationsIn(body.slice(last, at), null));
    if (match[1] != null) out.push(...citationsIn(match[1], 'strong'));
    else out.push(...citationsIn(match[2] as string, 'em'));
    last = at + match[0].length;
  }
  if (last < body.length) out.push(...citationsIn(body.slice(last), null));
  return out;
}
