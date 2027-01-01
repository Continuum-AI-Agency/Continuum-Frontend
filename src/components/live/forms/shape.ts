// The shape of what a module says, read from its archetype payload, so a visual form can draw it
// without knowing which archetype produced it. A ranked list, a table, a breakdown and a
// one-figure comparison are all "items ranked by one metric"; a metric hero is "a figure"; a
// timeseries is "a series". The forms draw shapes; the archetype renderers stay the data view
// ("Ver datos").
//
// Pure: no React, no locale. Null means the payload has nothing a form can draw honestly (no
// measured value, one item, mixed units) and the module keeps its archetype renderer.

import {
  ArchetypeDataSchemas,
  type BubbleMapData,
  type LiveAnomaly,
  type LiveArchetype,
  type LiveBubble,
  type LiveBubbleAxis,
  type LiveEventMark,
  type LiveFigure,
  type LiveProjection,
  type LiveSankeyFlow,
  type LiveSankeyNode,
  type LiveTone,
  type LiveUnit,
  type SankeyData,
  type TableData,
} from '@continuum/contracts';

export type VisualMetric = {
  label: string;
  unit: LiveUnit;
  currency?: string;
  /** A smaller value is the better one (a cost per result, a CPM). */
  lowIsGood: boolean;
  /** Neither more nor less is better (spend, budget): drawn in the accent, never green or red. */
  neutral?: boolean;
  /** Values add up to a meaningful whole (spend, results), so parts-of-a-whole forms may draw them. */
  additive: boolean;
};

export type VisualPoint = { t: string; value: number | null };

export type VisualItem = {
  key: string;
  label: string;
  /** The metric's value for this item; null = not measured. */
  value: number | null;
  figure: LiveFigure;
  /** Other figures the payload carried for the item (secondary metrics, other table columns). */
  extra: LiveFigure[];
  thumbnailUrl?: string;
  tone?: LiveTone;
};

export type FigureShape = {
  kind: 'figure';
  figure: LiveFigure;
  spark: VisualPoint[];
  target?: LiveFigure;
};
export type FiguresShape = { kind: 'figures'; figures: LiveFigure[]; window?: string };
export type SeriesShape = {
  kind: 'series';
  metric: VisualMetric;
  granularity: 'hour' | 'day' | 'week' | 'month' | 'cycle';
  series: { key: string; label: string; points: VisualPoint[] }[];
  reference?: LiveFigure;
  events: LiveEventMark[];
  /** Out-of-normal points the read marked (stage 6); empty when the read was not annotated. */
  anomalies: LiveAnomaly[];
  /** The week ahead of a single daily series (stage 6.7), or why there is none. */
  projection?: LiveProjection;
};
export type ItemsShape = {
  kind: 'items';
  metric: VisualMetric;
  items: VisualItem[];
  more: number;
  /** The items are slices of one whole (a breakdown): parts-of-a-whole forms draw it first. */
  whole?: boolean;
};
export type SubjectsShape = {
  kind: 'subjects';
  subjects: { key: string; label: string; figures: LiveFigure[] }[];
  winnerKey?: string;
};
export type StagesShape = {
  kind: 'stages';
  stages: { key: string; label: string; figure: LiveFigure; fromPrevious: number | null }[];
};

/** A measured flow that can be drawn: both ends known, an amount above zero, no loop. */
export type DrawableFlow = { key: string; from: string; to: string; value: number };
export type FlowsShape = {
  kind: 'flows';
  metric: VisualMetric;
  nodes: { key: string; label: string; kind: LiveSankeyNode['kind'] }[];
  /** Every flow of the payload, drawn or not (its reason and amount, for the readout). */
  flows: LiveSankeyFlow[];
  links: DrawableFlow[];
  total?: LiveFigure;
  highlightKey?: string;
};
/** A bubble with both coordinates measured; its size falls back to 0 (the smallest mark). */
export type PlacedBubble = { x: number; y: number; z: number; bubble: LiveBubble };
export type BubblesShape = {
  kind: 'bubbles';
  x: LiveBubbleAxis;
  y: LiveBubbleAxis;
  sizeLabel: string;
  placed: PlacedBubble[];
  unplaced: LiveBubble[];
  quadrants?: BubbleMapData['quadrants'];
};

export type VisualShape =
  | FigureShape
  | FiguresShape
  | SeriesShape
  | ItemsShape
  | SubjectsShape
  | StagesShape
  | FlowsShape
  | BubblesShape;
export type ShapeKind = VisualShape['kind'];
export type ShapeOf<K extends ShapeKind> = Extract<VisualShape, { kind: K }>;

// A cost per something, a price per thousand, an average: a rate. Rates never add up, and a low
// one is the good one when it is a cost.
const COST_RATE =
  /\b(cpa|cpc|cpm|cpl|cpr|cpv|cpi)\b|cost(o)?\s+(per|por)|per\s+(result|lead|click|conversation|contact)|por\s+(resultado|lead|clic|conversaci[oó]n|contacto)/i;
// Money put in: more of it is neither good nor bad by itself.
const SPEND_WORDS = /\b(spend|spent|budget|investment|inversi[oó]n|gasto|gastado|presupuesto)\b/i;
const RATE_WORDS =
  /\b(avg|average|promedio|media|rate|tasa|ctr|roas|frequency|frecuencia|share)\b|%|\bper\b|\bpor\b/i;

export function metricOf(figure: Pick<LiveFigure, 'label' | 'unit' | 'currency'>): VisualMetric {
  const cost = COST_RATE.test(figure.label);
  const rate =
    cost ||
    RATE_WORDS.test(figure.label) ||
    figure.unit === 'percent' ||
    figure.unit === 'ratio' ||
    figure.unit === 'multiplier' ||
    figure.unit === 'score' ||
    figure.unit === 'days' ||
    figure.unit === 'seconds';
  return {
    label: figure.label,
    unit: figure.unit,
    ...(figure.currency ? { currency: figure.currency } : {}),
    lowIsGood: cost,
    ...(!cost && SPEND_WORDS.test(figure.label) ? { neutral: true } : {}),
    additive: !rate && (figure.unit === 'currency' || figure.unit === 'count'),
  };
}

const sameUnit = (figures: ReadonlyArray<Pick<LiveFigure, 'unit' | 'currency'>>) =>
  new Set(figures.map((figure) => `${figure.unit}:${figure.currency ?? ''}`)).size <= 1;

const measured = (items: ReadonlyArray<{ value: number | null }>) =>
  items.filter((item) => item.value != null && Number.isFinite(item.value)).length;

function itemsShape(items: VisualItem[], more: number): ItemsShape | null {
  const first = items.find((item) => item.value != null);
  if (!first || measured(items) < 2 || !sameUnit(items.map((item) => item.figure))) return null;
  return { kind: 'items', metric: metricOf(first.figure), items, more };
}

function fromTable(data: TableData): ItemsShape | null {
  const labelColumn =
    data.columns.find((column) => column.kind === 'entity') ??
    data.columns.find((column) => column.kind === 'text');
  const figureColumns = data.columns.filter((column) => column.kind === 'figure');
  const metricColumn = figureColumns.find(
    (column) => data.rows.filter((row) => row.cells[column.key]?.figure?.value != null).length >= 2,
  );
  if (!labelColumn || !metricColumn) return null;
  const badgeColumn = data.columns.find((column) => column.kind === 'badge');
  const items: VisualItem[] = [];
  for (const row of data.rows) {
    const cell = row.cells[labelColumn.key];
    const label = cell?.entity?.name ?? cell?.text;
    const figure = row.cells[metricColumn.key]?.figure;
    if (!label || !figure) continue;
    const extra = figureColumns
      .filter((column) => column !== metricColumn)
      .map((column) => row.cells[column.key]?.figure)
      .filter((value): value is LiveFigure => value != null);
    const tone = badgeColumn ? row.cells[badgeColumn.key]?.badge?.tone : undefined;
    items.push({
      key: row.key,
      label,
      value: figure.value,
      figure,
      extra,
      ...(tone ? { tone } : {}),
      ...(row.thumbnailUrl ? { thumbnailUrl: row.thumbnailUrl } : {}),
    });
  }
  return itemsShape(items, data.more ?? 0);
}

/** What a module's payload says, as a shape a visual form can draw; null when none can. */
export function shapeOf(archetype: LiveArchetype, data: unknown): VisualShape | null {
  switch (archetype) {
    case 'metric_hero': {
      const parsed = ArchetypeDataSchemas.metric_hero.safeParse(data);
      if (!parsed.success || parsed.data.figure.value == null) return null;
      const { figure, spark, target } = parsed.data;
      return { kind: 'figure', figure, spark: spark ?? [], ...(target ? { target } : {}) };
    }
    case 'gauge': {
      const parsed = ArchetypeDataSchemas.gauge.safeParse(data);
      if (!parsed.success || parsed.data.figure.value == null) return null;
      const { figure, target } = parsed.data;
      return {
        kind: 'figure',
        figure,
        spark: [],
        ...(target != null ? { target: { ...figure, value: target, delta: undefined } } : {}),
      };
    }
    case 'kpi_strip': {
      const parsed = ArchetypeDataSchemas.kpi_strip.safeParse(data);
      if (!parsed.success) return null;
      // Every figure stays (an unmeasured one reads as the em dash); one measured figure is enough.
      const figures = parsed.data.figures;
      const measuredFigures = figures.filter((figure) => figure.value != null);
      if (measuredFigures.length === 0) return null;
      if (figures.length === 1 && measuredFigures[0])
        return { kind: 'figure', figure: measuredFigures[0], spark: [] };
      return {
        kind: 'figures',
        figures,
        ...(parsed.data.window ? { window: parsed.data.window } : {}),
      };
    }
    case 'timeseries': {
      const parsed = ArchetypeDataSchemas.timeseries.safeParse(data);
      if (!parsed.success) return null;
      const series = parsed.data.series.filter((line) => measured(line.points) >= 2);
      const first = series[0];
      if (!first) return null;
      const label = parsed.data.summary?.label ?? first.label;
      return {
        kind: 'series',
        metric: metricOf({ label, unit: parsed.data.unit, currency: parsed.data.currency }),
        granularity: parsed.data.granularity,
        series,
        ...(parsed.data.reference ? { reference: parsed.data.reference } : {}),
        events: parsed.data.eventMarks?.events ?? [],
        anomalies: parsed.data.anomalies ?? [],
        ...(parsed.data.projection ? { projection: parsed.data.projection } : {}),
      };
    }
    case 'ranked_list': {
      const parsed = ArchetypeDataSchemas.ranked_list.safeParse(data);
      if (!parsed.success) return null;
      return itemsShape(
        parsed.data.items.map((item) => ({
          key: item.key,
          label: item.label,
          value: item.figure.value,
          figure: item.figure,
          extra: item.secondary ?? [],
          ...(item.thumbnailUrl ? { thumbnailUrl: item.thumbnailUrl } : {}),
          ...(item.badge ? { tone: item.badge.tone } : {}),
        })),
        parsed.data.more ?? 0,
      );
    }
    case 'breakdown': {
      const parsed = ArchetypeDataSchemas.breakdown.safeParse(data);
      if (!parsed.success) return null;
      const shape = itemsShape(
        parsed.data.slices.map((slice) => ({
          key: slice.key,
          label: slice.label,
          value: slice.figure.value,
          figure: slice.figure,
          extra: [],
        })),
        0,
      );
      // A breakdown is a whole cut into slices: its parts add up even when the label reads as a rate.
      if (
        shape &&
        parsed.data.slices.some((slice) => slice.share != null) &&
        !shape.metric.lowIsGood
      ) {
        shape.metric.additive = shape.metric.unit === 'currency' || shape.metric.unit === 'count';
      }
      if (shape?.metric.additive) shape.whole = true;
      return shape;
    }
    case 'media_grid': {
      const parsed = ArchetypeDataSchemas.media_grid.safeParse(data);
      if (!parsed.success) return null;
      // A grouped grid ("Escalar" / "Apagar") is its sections: no single ranking draws it.
      if (parsed.data.groups?.length) return null;
      const items: VisualItem[] = [];
      for (const media of parsed.data.items) {
        const figure = media.figures?.[0];
        if (!figure) continue;
        items.push({
          key: media.id,
          label: media.entity?.name ?? media.caption ?? media.id,
          value: figure.value,
          figure,
          extra: media.figures?.slice(1) ?? [],
          ...(media.thumbnailUrl ? { thumbnailUrl: media.thumbnailUrl } : {}),
          ...(media.badge ? { tone: media.badge.tone } : {}),
        });
      }
      return itemsShape(items, parsed.data.more ?? 0);
    }
    case 'table': {
      const parsed = ArchetypeDataSchemas.table.safeParse(data);
      return parsed.success ? fromTable(parsed.data) : null;
    }
    case 'comparison': {
      const parsed = ArchetypeDataSchemas.comparison.safeParse(data);
      if (!parsed.success) return null;
      const subjects = parsed.data.subjects.map((subject) => ({
        key: subject.key,
        label: subject.label,
        figures: subject.figures,
      }));
      if (subjects.every((subject) => subject.figures.length === 1)) {
        return itemsShape(
          subjects.map((subject) => {
            const figure = subject.figures[0] as LiveFigure;
            return {
              key: subject.key,
              label: subject.label,
              value: figure.value,
              figure,
              extra: [],
            };
          }),
          0,
        );
      }
      return {
        kind: 'subjects',
        subjects,
        ...(parsed.data.winnerKey ? { winnerKey: parsed.data.winnerKey } : {}),
      };
    }
    case 'funnel': {
      const parsed = ArchetypeDataSchemas.funnel.safeParse(data);
      if (!parsed.success) return null;
      return { kind: 'stages', stages: parsed.data.stages };
    }
    case 'sankey': {
      const parsed = ArchetypeDataSchemas.sankey.safeParse(data);
      return parsed.success ? flowsShape(parsed.data) : null;
    }
    case 'bubble_map': {
      const parsed = ArchetypeDataSchemas.bubble_map.safeParse(data);
      if (!parsed.success) return null;
      const shape = bubblesShape(parsed.data);
      // One placed bubble is a dot, not a map: the list says it better.
      return shape.placed.length >= 2 ? shape : null;
    }
    default:
      return null;
  }
}

/**
 * The flows a sankey can draw: both ends are nodes, the amount is measured and above zero, and
 * the flow does not close a loop (a band has to stand for a real amount moving one way).
 */
export function drawableFlows(data: SankeyData): DrawableFlow[] {
  const nodes = new Set(data.nodes.map((node) => node.key));
  const adjacency = new Map<string, Set<string>>();
  const reaches = (from: string, to: string): boolean => {
    const stack = [from];
    const seen = new Set<string>();
    while (stack.length) {
      const current = stack.pop() as string;
      if (current === to) return true;
      if (seen.has(current)) continue;
      seen.add(current);
      for (const next of adjacency.get(current) ?? []) stack.push(next);
    }
    return false;
  };
  const out: DrawableFlow[] = [];
  for (const flow of data.flows) {
    const value = flow.amount.value;
    if (!nodes.has(flow.from) || !nodes.has(flow.to) || flow.from === flow.to) continue;
    if (value == null || !Number.isFinite(value) || value <= 0) continue;
    if (reaches(flow.to, flow.from)) continue;
    adjacency.set(flow.from, new Set([...(adjacency.get(flow.from) ?? []), flow.to]));
    out.push({ key: flow.key, from: flow.from, to: flow.to, value });
  }
  return out;
}

/** A sankey as a shape; null when no flow can be drawn. */
export function flowsShape(data: SankeyData): FlowsShape | null {
  const links = drawableFlows(data);
  const first = data.flows.find((flow) => links.some((link) => link.key === flow.key));
  if (!first) return null;
  return {
    kind: 'flows',
    metric: metricOf(first.amount),
    nodes: data.nodes.map((node) => ({ key: node.key, label: node.label, kind: node.kind })),
    flows: data.flows,
    links,
    ...(data.total ? { total: data.total } : {}),
    ...(data.highlightKey ? { highlightKey: data.highlightKey } : {}),
  };
}

/** Bubbles split into placed (x and y measured) and unplaced, never drawn at zero. */
export function placeBubbles(data: BubbleMapData): {
  own: PlacedBubble[];
  competitor: PlacedBubble[];
  unplaced: LiveBubble[];
} {
  const own: PlacedBubble[] = [];
  const competitor: PlacedBubble[] = [];
  const unplaced: LiveBubble[] = [];
  for (const bubble of data.bubbles) {
    if (bubble.x.value == null || bubble.y.value == null) {
      unplaced.push(bubble);
      continue;
    }
    const placed = {
      x: bubble.x.value,
      y: bubble.y.value,
      z: Math.max(0, bubble.size.value ?? 0),
      bubble,
    };
    (bubble.owner === 'own' ? own : competitor).push(placed);
  }
  return { own, competitor, unplaced };
}

/** A bubble map as a shape, however many bubbles it can place (the data view draws even one). */
export function bubblesShape(data: BubbleMapData): BubblesShape {
  const { own, competitor, unplaced } = placeBubbles(data);
  return {
    kind: 'bubbles',
    x: data.x,
    y: data.y,
    sizeLabel: data.sizeLabel,
    // Competitors first, so the brand's own bubbles are drawn on top.
    placed: [...competitor, ...own],
    unplaced,
    ...(data.quadrants ? { quadrants: data.quadrants } : {}),
  };
}

/** Items with a measured value, in the payload's order. */
export function measuredItems(shape: ItemsShape): (VisualItem & { value: number })[] {
  return shape.items.filter(
    (item): item is VisualItem & { value: number } =>
      item.value != null && Number.isFinite(item.value),
  );
}

/** The best item first: lowest for a cost, highest otherwise. */
export function rankedItems(shape: ItemsShape): (VisualItem & { value: number })[] {
  const items = measuredItems(shape);
  return [...items].sort((a, b) =>
    shape.metric.lowIsGood ? a.value - b.value : b.value - a.value,
  );
}

export function meanOf(values: readonly number[]): number {
  return values.length === 0 ? 0 : values.reduce((sum, value) => sum + value, 0) / values.length;
}

/** The measured points of a series, with their index in the full series kept. */
export function measuredPoints(
  points: readonly VisualPoint[],
): { t: string; value: number; index: number }[] {
  const out: { t: string; value: number; index: number }[] = [];
  points.forEach((point, index) => {
    if (point.value != null && Number.isFinite(point.value))
      out.push({ t: point.t, value: point.value, index });
  });
  return out;
}
