// Continuum Live — a view Jaina composes for one question ("Composición validada", stage 6).
// Byte-identical in both contracts copies.
//
// An agent never writes chart code. It combines APPROVED pieces — a KPI, a chart form the renderer
// already draws, a table, a period comparison, a short text, an annotation on a series, progress
// to a goal, a heat grid, a flow, steps, findings and what to ask next — into
// a small grid tailored to the question, and the Backend validates the whole view before anything
// is placed (`Continuum-Backend/App/live/view/validate.ts`): the schema below, block limits,
// chart-appropriateness rules, and grounding — every figure must equal (or be derived from) a value
// the turn actually read.
//
// Numbers never float free in a block: every number is a REFERENCE (`ref`) into the view's
// `figures` table, and each figure carries its value, unit, currency, window and the read it came
// from (tool, action, a hash of the read's arguments, and when it was read). A text block cites a
// figure as `{{ref}}` and states no number of its own.
//
// Two shapes: the DRAFT is what the agent sends (a figure's source names only the tool and
// action); the VIEW is what validation returns, with each source pinned to the read that grounded
// it (`argsHash`, `asOf`). Only a view is ever placed.
//
// On the canvas the view is the `composed-view` module (catalog/composed.ts): no read of its own,
// the validated view rides in `spec.args[LIVE_COMPOSED_VIEW_ARG]` (kept with the row, like a
// compare link), and the envelope holds a narrative rendering of it, so a renderer that does not
// know the view yet still draws its title, text and figures.

import { z } from 'zod';
import {
  type LiveArchetype,
  type LiveFigure,
  liveUnitSchema,
  type NarrativeData,
} from '../archetypes';
import type { LiveLocale } from '../catalog';
import { formatFigureValue } from '../format';
import type { LiveModule } from '../module';

/** The catalog type of a composed view on the canvas. */
export const LIVE_COMPOSED_VIEW_TYPE = 'composed-view';
/** The key in the module's `spec.args` that holds the validated view. */
export const LIVE_COMPOSED_VIEW_ARG = 'composedView';
/** The module param that tells two views apart on one canvas ("one module per question"). */
export const LIVE_COMPOSED_VIEW_PARAM = 'viewId';

export const LIVE_COMPOSED_VIEW_LIMITS = {
  blocks: 8,
  figures: 64,
  columns: 3,
  seriesPerForm: 4,
  pointsPerSeries: 60,
  tableColumns: 6,
  tableRows: 20,
  compareRows: 6,
  textChars: 280,
  textSentences: 2,
  noteChars: 140,
  labelChars: 80,
  tabs: 4,
  progressItems: 6,
  heatColumns: 8,
  heatRows: 7,
  flowLinks: 16,
  steps: 7,
  findings: 5,
  choices: 4,
  lineChars: 200,
} as const;

/** A figure id: `f1`, `spend_7d`, … — what a block and a text cite. */
export const liveComposedRefSchema = z.string().regex(/^[a-z][a-z0-9_]{0,31}$/);
/** A block id; an annotation names the block it annotates by it. */
export const liveComposedBlockIdSchema = z.string().regex(/^[a-z][a-z0-9_]{0,31}$/);

const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;
const label = z.string().trim().min(1).max(LIVE_COMPOSED_VIEW_LIMITS.labelChars);

/** The days a figure covers, both ends included; null for a figure that reads current state. */
export const liveComposedWindowSchema = z
  .object({ since: z.string().regex(ISO_DAY), until: z.string().regex(ISO_DAY) })
  .strict();
export type LiveComposedWindow = z.infer<typeof liveComposedWindowSchema>;

/** Where a figure came from, as the agent names it. */
export const liveComposedDraftSourceSchema = z
  .object({ tool: z.string().min(1).max(80), action: z.string().min(1).max(80).optional() })
  .strict();
/** Where a figure came from, pinned by validation to the one read that grounds it. */
export const liveComposedSourceSchema = liveComposedDraftSourceSchema
  .extend({
    /** Hex hash of the read's arguments (the same read twice hashes the same). */
    argsHash: z.string().regex(/^[0-9a-f]{8,64}$/),
    /** ISO datetime the read was made. */
    asOf: z.string().min(10),
  })
  .strict();
export type LiveComposedSource = z.infer<typeof liveComposedSourceSchema>;

const figureShape = {
  id: liveComposedRefSchema,
  label,
  value: z.number().finite(),
  unit: liveUnitSchema,
  /** ISO 4217, required exactly when `unit` is `currency`. */
  currency: z
    .string()
    .regex(/^[A-Z]{3}$/)
    .optional(),
  window: liveComposedWindowSchema.nullable(),
  /** The campaign, ad set, platform… the figure is about, when it is not the account. */
  entity: label.optional(),
};

export const liveComposedDraftFigureSchema = z
  .object({ ...figureShape, source: liveComposedDraftSourceSchema })
  .strict();
export const liveComposedFigureSchema = z
  .object({ ...figureShape, source: liveComposedSourceSchema })
  .strict();
export type LiveComposedDraftFigure = z.infer<typeof liveComposedDraftFigureSchema>;
export type LiveComposedFigure = z.infer<typeof liveComposedFigureSchema>;

/**
 * Every block takes one to `columns` grid cells. Blocks that name a `tab` show one tab at a time
 * (by platform, by age and gender…); a block with none stays in sight above them.
 */
const blockBase = {
  id: liveComposedBlockIdSchema,
  span: z.number().int().min(1).max(LIVE_COMPOSED_VIEW_LIMITS.columns).optional(),
  tab: label.optional(),
};

/** One line under a label: markdown-lite, figures cited as `{{ref}}`, no number of its own. */
const line = z.string().trim().min(1).max(LIVE_COMPOSED_VIEW_LIMITS.lineChars);

/** One headline figure, optionally against another (the same metric, another period or entity). */
export const liveComposedKpiBlockSchema = z
  .object({
    ...blockBase,
    kind: z.literal('kpi'),
    figure: liveComposedRefSchema,
    compareTo: liveComposedRefSchema.optional(),
  })
  .strict();

/**
 * The chart forms a view may draw — archetypes the renderer already has. `breakdown` is a share
 * of a whole (bar or donut), so it names the whole it splits.
 */
export const LIVE_COMPOSED_FORMS = [
  'timeseries',
  'ranked_list',
  'breakdown',
  'funnel',
] as const satisfies readonly LiveArchetype[];
export const liveComposedFormSchema = z.enum(LIVE_COMPOSED_FORMS);
export type LiveComposedForm = z.infer<typeof liveComposedFormSchema>;

export const liveComposedPointSchema = z
  .object({
    /** A day (YYYY-MM-DD) on a timeseries; a category label (campaign, age band, step) otherwise. */
    x: z.string().trim().min(1).max(LIVE_COMPOSED_VIEW_LIMITS.labelChars),
    figure: liveComposedRefSchema,
  })
  .strict();

export const liveComposedSeriesSchema = z
  .object({
    label,
    points: z.array(liveComposedPointSchema).min(1).max(LIVE_COMPOSED_VIEW_LIMITS.pointsPerSeries),
  })
  .strict();

export const liveComposedFormBlockSchema = z
  .object({
    ...blockBase,
    kind: z.literal('form'),
    form: liveComposedFormSchema,
    title: label.optional(),
    series: z.array(liveComposedSeriesSchema).min(1).max(LIVE_COMPOSED_VIEW_LIMITS.seriesPerForm),
    /** breakdown: the whole the parts split. */
    whole: liveComposedRefSchema.optional(),
    /** ranked_list: which end leads; `desc` (largest first) when absent. */
    order: z.enum(['desc', 'asc']).optional(),
  })
  .strict();

export const liveComposedTableBlockSchema = z
  .object({
    ...blockBase,
    kind: z.literal('table'),
    title: label.optional(),
    columns: z.array(label).min(1).max(LIVE_COMPOSED_VIEW_LIMITS.tableColumns),
    rows: z
      .array(
        z
          .object({
            label,
            /** One figure per column, in column order. */
            cells: z
              .array(liveComposedRefSchema)
              .min(1)
              .max(LIVE_COMPOSED_VIEW_LIMITS.tableColumns),
          })
          .strict(),
      )
      .min(1)
      .max(LIVE_COMPOSED_VIEW_LIMITS.tableRows),
  })
  .strict();

/** This period against the one before it: one row per metric, both periods required. */
export const liveComposedCompareBlockSchema = z
  .object({
    ...blockBase,
    kind: z.literal('compare'),
    title: label.optional(),
    rows: z
      .array(
        z
          .object({
            label,
            current: liveComposedRefSchema,
            previous: liveComposedRefSchema,
          })
          .strict(),
      )
      .min(1)
      .max(LIVE_COMPOSED_VIEW_LIMITS.compareRows),
  })
  .strict();

/**
 * At most two sentences of markdown-lite (**bold** and *italic* only). A figure is cited as
 * `{{ref}}` and the renderer prints it in its unit; the text states no number of its own.
 */
export const liveComposedTextBlockSchema = z
  .object({
    ...blockBase,
    kind: z.literal('text'),
    body: z.string().trim().min(1).max(LIVE_COMPOSED_VIEW_LIMITS.textChars),
  })
  .strict();

/** A note on one point of a series drawn by another block. */
export const liveComposedAnnotationBlockSchema = z
  .object({
    ...blockBase,
    kind: z.literal('annotation'),
    /** The form block whose series carries the point. */
    target: liveComposedBlockIdSchema,
    /** The series label; the block's first series when absent. */
    series: label.optional(),
    /** The point's `x`. */
    x: z.string().trim().min(1).max(LIVE_COMPOSED_VIEW_LIMITS.labelChars),
    note: z.string().trim().min(1).max(LIVE_COMPOSED_VIEW_LIMITS.noteChars),
  })
  .strict();

/** How far each figure is towards its goal (budget used, results against target). */
export const liveComposedProgressBlockSchema = z
  .object({
    ...blockBase,
    kind: z.literal('progress'),
    title: label.optional(),
    items: z
      .array(
        z
          .object({ label, figure: liveComposedRefSchema, goal: liveComposedRefSchema })
          .strict(),
      )
      .min(1)
      .max(LIVE_COMPOSED_VIEW_LIMITS.progressItems),
  })
  .strict();

/** A grid shaded by value (weekday by hour, competitor by angle). `null` is not measured, never 0. */
export const liveComposedHeatBlockSchema = z
  .object({
    ...blockBase,
    kind: z.literal('heat'),
    title: label.optional(),
    columns: z.array(label).min(2).max(LIVE_COMPOSED_VIEW_LIMITS.heatColumns),
    rows: z
      .array(
        z
          .object({
            label,
            cells: z
              .array(liveComposedRefSchema.nullable())
              .min(2)
              .max(LIVE_COMPOSED_VIEW_LIMITS.heatColumns),
          })
          .strict(),
      )
      .min(1)
      .max(LIVE_COMPOSED_VIEW_LIMITS.heatRows),
  })
  .strict();

/** Where an amount went, from one named place to the next (budget → platform → campaign). */
export const liveComposedFlowBlockSchema = z
  .object({
    ...blockBase,
    kind: z.literal('flow'),
    title: label.optional(),
    links: z
      .array(z.object({ from: label, to: label, figure: liveComposedRefSchema }).strict())
      .min(2)
      .max(LIVE_COMPOSED_VIEW_LIMITS.flowLinks),
  })
  .strict();

export const LIVE_COMPOSED_STEP_STATES = ['done', 'current', 'next', 'blocked'] as const;
/** A plan or a sequence in order, and where it stands. */
export const liveComposedStepsBlockSchema = z
  .object({
    ...blockBase,
    kind: z.literal('steps'),
    title: label.optional(),
    items: z
      .array(
        z
          .object({ label, text: line.optional(), state: z.enum(LIVE_COMPOSED_STEP_STATES) })
          .strict(),
      )
      .min(2)
      .max(LIVE_COMPOSED_VIEW_LIMITS.steps),
  })
  .strict();

export const LIVE_COMPOSED_FINDING_TONES = ['good', 'bad', 'watch'] as const;
/** What was found: a claim, the line that explains it and the figure it stands on. */
export const liveComposedFindingsBlockSchema = z
  .object({
    ...blockBase,
    kind: z.literal('findings'),
    title: label.optional(),
    items: z
      .array(
        z
          .object({
            label,
            text: line.optional(),
            tone: z.enum(LIVE_COMPOSED_FINDING_TONES),
            figure: liveComposedRefSchema.optional(),
          })
          .strict(),
      )
      .min(1)
      .max(LIVE_COMPOSED_VIEW_LIMITS.findings),
  })
  .strict();

/**
 * What to ask next. Choosing one sends `ask` as the person's own message and nothing more: a
 * choice never changes an ad, a post or a budget (those keep their own approval).
 */
export const liveComposedChoicesBlockSchema = z
  .object({
    ...blockBase,
    kind: z.literal('choices'),
    title: label.optional(),
    items: z
      .array(z.object({ label, ask: line }).strict())
      .min(2)
      .max(LIVE_COMPOSED_VIEW_LIMITS.choices),
  })
  .strict();

export const liveComposedBlockSchema = z.discriminatedUnion('kind', [
  liveComposedKpiBlockSchema,
  liveComposedFormBlockSchema,
  liveComposedTableBlockSchema,
  liveComposedCompareBlockSchema,
  liveComposedTextBlockSchema,
  liveComposedAnnotationBlockSchema,
  liveComposedProgressBlockSchema,
  liveComposedHeatBlockSchema,
  liveComposedFlowBlockSchema,
  liveComposedStepsBlockSchema,
  liveComposedFindingsBlockSchema,
  liveComposedChoicesBlockSchema,
]);
export type LiveComposedBlock = z.infer<typeof liveComposedBlockSchema>;
export type LiveComposedBlockKind = LiveComposedBlock['kind'];

const viewShape = {
  version: z.literal(1),
  title: z
    .object({
      es: z.string().trim().min(1).max(LIVE_COMPOSED_VIEW_LIMITS.labelChars),
      en: z.string().trim().min(1).max(LIVE_COMPOSED_VIEW_LIMITS.labelChars),
    })
    .strict(),
  /** The question the view answers, as the person asked it. */
  question: z.string().trim().min(1).max(300),
  /** Grid columns; blocks flow left to right, each taking `span` columns (1 when absent). */
  columns: z.number().int().min(1).max(LIVE_COMPOSED_VIEW_LIMITS.columns),
  blocks: z.array(liveComposedBlockSchema).min(1).max(LIVE_COMPOSED_VIEW_LIMITS.blocks),
};

export const liveComposedViewDraftSchema = z
  .object({
    ...viewShape,
    figures: z.array(liveComposedDraftFigureSchema).min(1).max(LIVE_COMPOSED_VIEW_LIMITS.figures),
  })
  .strict();
export type LiveComposedViewDraft = z.infer<typeof liveComposedViewDraftSchema>;

export const liveComposedViewSchema = z
  .object({
    ...viewShape,
    figures: z.array(liveComposedFigureSchema).min(1).max(LIVE_COMPOSED_VIEW_LIMITS.figures),
  })
  .strict();
export type LiveComposedView = z.infer<typeof liveComposedViewSchema>;

// --- reading a view ------------------------------------------------------------------------------

/** `{{ref}}` citations in a text block, in order. */
export const LIVE_COMPOSED_CITATION = /\{\{\s*([a-z][a-z0-9_]{0,31})\s*\}\}/g;

export function liveComposedCitationsOf(body: string): string[] {
  return [...body.matchAll(LIVE_COMPOSED_CITATION)].map((match) => match[1] as string);
}

/** Every figure ref a block draws or cites, in order. */
export function liveComposedRefsOf(block: LiveComposedBlock): string[] {
  switch (block.kind) {
    case 'kpi':
      return block.compareTo ? [block.figure, block.compareTo] : [block.figure];
    case 'form':
      return [
        ...block.series.flatMap((series) => series.points.map((point) => point.figure)),
        ...(block.whole ? [block.whole] : []),
      ];
    case 'table':
      return block.rows.flatMap((row) => row.cells);
    case 'compare':
      return block.rows.flatMap((row) => [row.current, row.previous]);
    case 'text':
      return liveComposedCitationsOf(block.body);
    case 'annotation':
      return [];
    case 'progress':
      return block.items.flatMap((item) => [item.figure, item.goal]);
    case 'heat':
      return block.rows.flatMap((row) => row.cells.filter((cell) => cell !== null));
    case 'flow':
      return block.links.map((link) => link.figure);
    case 'steps':
      return block.items.flatMap((item) => liveComposedCitationsOf(item.text ?? ''));
    case 'findings':
      return block.items.flatMap((item) => [
        ...(item.figure ? [item.figure] : []),
        ...liveComposedCitationsOf(item.text ?? ''),
      ]);
    case 'choices':
      return [];
  }
}

/** The view's tabs in the order they first appear; empty when no block names one. */
export function liveComposedTabsOf(view: Pick<LiveComposedView, 'blocks'>): string[] {
  return [...new Set(view.blocks.flatMap((block) => (block.tab ? [block.tab] : [])))];
}

/** The validated view a `composed-view` module carries; null for any other module. */
export function liveComposedViewOf(
  module: Pick<LiveModule, 'type' | 'spec'>,
): LiveComposedView | null {
  if (module.type !== LIVE_COMPOSED_VIEW_TYPE) return null;
  const parsed = liveComposedViewSchema.safeParse(module.spec.args[LIVE_COMPOSED_VIEW_ARG]);
  return parsed.success ? parsed.data : null;
}

/** A figure as a renderer's LiveFigure (its window's last day as `asOf`). */
export function liveFigureOfComposed(figure: LiveComposedFigure): LiveFigure {
  return {
    label: figure.entity ? `${figure.label} · ${figure.entity}` : figure.label,
    value: figure.value,
    unit: figure.unit,
    ...(figure.currency ? { currency: figure.currency } : {}),
    ...(figure.window ? { asOf: figure.window.until } : {}),
  };
}

/** A text block's body with each `{{ref}}` printed in its figure's unit. */
export function liveComposedTextOf(
  body: string,
  figures: readonly LiveComposedFigure[],
  locale: LiveLocale,
): string {
  const byId = new Map(figures.map((figure) => [figure.id, figure]));
  return body.replace(LIVE_COMPOSED_CITATION, (whole, ref: string) => {
    const figure = byId.get(ref);
    return figure ? formatFigureValue(figure.value, figure.unit, figure.currency, locale) : whole;
  });
}

/**
 * The view as a narrative payload — the module's envelope data, so a renderer that does not draw
 * composed views yet still shows its title, its text and every figure it stands on.
 */
export function liveComposedNarrativeOf(view: LiveComposedView, locale: LiveLocale): NarrativeData {
  const told = (body: string) => liveComposedTextOf(body, view.figures, locale);
  const paragraphs = view.blocks.flatMap((block) => {
    if (block.kind === 'text') return [told(block.body)];
    if (block.kind === 'steps' || block.kind === 'findings')
      return block.items.map((item) =>
        item.text ? `${item.label}: ${told(item.text)}` : item.label,
      );
    return [];
  });
  return {
    headline: view.title[locale],
    paragraphs: paragraphs.length > 0 ? paragraphs : [view.question],
    figures: view.figures.map(liveFigureOfComposed),
    attribution: 'Jaina',
  };
}
