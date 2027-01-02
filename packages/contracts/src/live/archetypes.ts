// Continuum Live — the fixed component vocabulary a module draws with.
//
// A Live module is a typed statement (catalog `type`) rendered by one of twenty-one archetypes
// (sixteen from V1, five added in V2: sankey, scenario, retention, bubble_map, board). The
// archetype is the renderer; its data schema is the normalized payload that renderer draws. Every
// mapper on the Backend turns a real read into exactly one of these payloads, so the Frontend has
// one renderer per archetype to maintain instead of one per module.
//
// V2 also adds one OPTIONAL overlay to timeseries and comparison payloads, `eventMarks` (the
// "event_marks" overlay: dated events and threshold lines drawn on the chart). It is additive:
// every V1 payload parses unchanged.
//
// Figures never float free: every number a renderer draws is a LiveFigure, carrying its unit (or
// currency), its label, and optionally its delta and as-of date. A figure that was not measured is
// `value: null` — never 0 — so the renderer can say "not measured yet" instead of drawing a zero.
//
// These schemas are produced by Backend code, not by an LLM. Tool-facing inputs (the ops an agent
// sends) live in ops.ts and stay flat; nothing here is handed to Gemini as a tool schema.

import { z } from 'zod';
import { plannerFailureSchema } from '../organic/planner-failure';
import { liveProjectionSchema } from './projection';

export const liveArchetypeSchema = z.enum([
  'metric_hero',
  'kpi_strip',
  'timeseries',
  'comparison',
  'ranked_list',
  'table',
  'breakdown',
  'funnel',
  'feed',
  'alert',
  'calendar',
  'media_grid',
  'gauge',
  'questionnaire',
  'executable_form',
  'narrative',
  // V2
  'sankey',
  'scenario',
  'retention',
  'bubble_map',
  'board',
]);
export type LiveArchetype = z.infer<typeof liveArchetypeSchema>;
export const LIVE_ARCHETYPES_LIST: readonly LiveArchetype[] = liveArchetypeSchema.options;

/**
 * How a figure's value reads. `currency` requires `currency` (ISO 4217) on the figure.
 * `percent` is 0–100 (12.5 reads 12.5%); `ratio` is a 0–1 share, drawn as a percent (0.125 reads
 * 12.5%); `multiplier` is a times value (3.2 reads 3.2×, e.g. ROAS).
 */
export const liveUnitSchema = z.enum([
  'count',
  'currency',
  'percent',
  'ratio',
  'multiplier',
  'seconds',
  'days',
  'score',
]);
export type LiveUnit = z.infer<typeof liveUnitSchema>;

/** The tone a renderer gives a value, badge or row. Semantic, never a colour. */
export const liveToneSchema = z.enum(['neutral', 'good', 'warning', 'bad', 'info']);
export type LiveTone = z.infer<typeof liveToneSchema>;

/** A change against a named baseline ("vs previous 7 days"). */
export const liveDeltaSchema = z.object({
  value: z.number(),
  /** `percent` = relative change (12.5 means +12.5%); `absolute` = in the figure's own unit. */
  kind: z.enum(['percent', 'absolute']),
  direction: z.enum(['up', 'down', 'flat']),
  /** Whether this direction is good for the brand (CPA down = good). Null when it is neither. */
  good: z.boolean().nullable().optional(),
  /** What the delta compares against, e.g. "vs previous 7 days". */
  versus: z.string().optional(),
  /** The value it is compared against, in the figure's own unit, exact (`value` is rounded). Only
   *  where a drawing needs the window before itself (P2 a: a lone paid channel against its own). */
  baseline: z.number().optional(),
});
export type LiveDelta = z.infer<typeof liveDeltaSchema>;

/** Every number a Live renderer draws. */
export const liveFigureSchema = z.object({
  label: z.string().min(1),
  /** Null = not measured (the renderer says so); never a placeholder 0. */
  value: z.number().nullable(),
  unit: liveUnitSchema,
  /** ISO 4217 code when `unit` is `currency`. */
  currency: z.string().length(3).optional(),
  delta: liveDeltaSchema.optional(),
  /** ISO date or datetime the figure is true as of. */
  asOf: z.string().optional(),
  /** Why the value is null, or what it is measured against, in one short sentence. */
  note: z.string().optional(),
  /** What a count is out of (9 published of 15 planned): drawn «9 de 15» where a renderer can. */
  outOf: z.number().int().nonnegative().optional(),
});
export type LiveFigure = z.infer<typeof liveFigureSchema>;

export const liveBadgeSchema = z.object({
  label: z.string().min(1),
  tone: liveToneSchema,
});
export type LiveBadge = z.infer<typeof liveBadgeSchema>;

/** An action a renderer can offer on a row: a Live op, a route, or a prompt to an agent. */
export const liveActionSchema = z.object({
  label: z.string().min(1),
  /** `href` opens a route; `op` sends a Live op; `ask` hands `value` to the chat; `execute` opens
   *  an executable module of catalog type `value`. */
  kind: z.enum(['href', 'op', 'ask', 'execute']),
  value: z.string().min(1),
});
export type LiveAction = z.infer<typeof liveActionSchema>;

/** The thing a row or alert is about (a campaign, an ad set, a post, a portfolio). */
export const liveEntitySchema = z.object({
  level: z.string().min(1),
  id: z.string().min(1),
  name: z.string().min(1),
  platform: z.string().optional(),
});
export type LiveEntity = z.infer<typeof liveEntitySchema>;

// --- the event_marks overlay (V2, F12 / F19) ----------------------------------------------

/** What kind of thing happened on a date. Shared with live_events (events.ts) and the DB check. */
export const liveEventTypeSchema = z.enum([
  'budget_change',
  'creative_launch',
  'alert_fired',
  'external_date',
  'decision',
  'receipt',
]);
export type LiveEventType = z.infer<typeof liveEventTypeSchema>;

/** One dated event drawn on a chart: a vertical mark on a timeseries, a line under a comparison. */
export const liveEventMarkSchema = z.object({
  /** ISO date (YYYY-MM-DD) or datetime the event happened. */
  date: z.string().min(1),
  type: liveEventTypeSchema,
  /** What happened, in the brand's language ("Presupuesto +20% en Prospecting"). */
  label: z.string().min(1),
  /** What the event points at: `action:<uuid>`, `alert:<uuid>`, `date:<uuid>`, `event:<uuid>`. */
  ref: z.string().min(1).optional(),
  /** Who or what recorded it, in words ("Optimizer", "Scout", "Calendario MX", a person). */
  source: z.string().min(1),
});
export type LiveEventMark = z.infer<typeof liveEventMarkSchema>;

/** A threshold drawn as a horizontal line: a Scout rule's ceiling, a target. It is a figure:
 *  `value` is in `unit` (and `currency`), the same unit as the chart it is drawn on. */
export const liveThresholdMarkSchema = z.object({
  label: z.string().min(1),
  value: z.number(),
  unit: liveUnitSchema,
  currency: z.string().length(3).optional(),
  /** The Scout rule the line comes from, when one does. */
  ruleId: z.string().min(1).optional(),
  /** On a comparison: the figure label the threshold applies to ("CPL"). Ignored on a timeseries. */
  appliesTo: z.string().min(1).optional(),
  /** Which side of the line is a breach: `above` for a ceiling (CPL over 20), `below` for a floor. */
  breachWhen: z.enum(['above', 'below']).optional(),
  tone: liveToneSchema.optional(),
});
export type LiveThresholdMark = z.infer<typeof liveThresholdMarkSchema>;

/** The `eventMarks` overlay on timeseries and comparison payloads. Optional; both lists may be empty. */
export const liveEventMarksSchema = z.object({
  events: z.array(liveEventMarkSchema).max(100),
  thresholds: z.array(liveThresholdMarkSchema).max(10),
});
export type LiveEventMarks = z.infer<typeof liveEventMarksSchema>;

// --- one data schema per archetype ---------------------------------------------------------

export const metricHeroDataSchema = z.object({
  figure: liveFigureSchema,
  /** The goal or target the figure is read against, when one is set. */
  target: liveFigureSchema.optional(),
  /** One short sentence that says what the figure means for the brand. */
  context: z.string().optional(),
  /** A small trend under the figure; points are the same unit as `figure`. */
  spark: z.array(z.object({ t: z.string(), value: z.number().nullable() })).optional(),
  badge: liveBadgeSchema.optional(),
});
export type MetricHeroData = z.infer<typeof metricHeroDataSchema>;

/**
 * What a strip's figures leave out, said once («sin TikTok»; each figure's `note` carries the same
 * words for a renderer that draws them one by one), and a line per part left out with what brings
 * it back («TikTok desconectado · Reconectar»).
 */
export const liveLeftOutSchema = z.object({
  note: z.string().min(1),
  lines: z
    .array(
      z.object({
        /** «TikTok desconectado». */
        label: z.string().min(1),
        /** Why, in one sentence. */
        reason: z.string().optional(),
        action: liveActionSchema.optional(),
      }),
    )
    .min(1)
    .max(8),
});
export type LiveLeftOut = z.infer<typeof liveLeftOutSchema>;

export const kpiStripDataSchema = z.object({
  figures: z.array(liveFigureSchema).min(1).max(8),
  /** The window every figure covers, e.g. "Last 7 days". */
  window: z.string().optional(),
  /** What every figure leaves out (a broken connection's platform), and how to bring it back. */
  leftOut: liveLeftOutSchema.optional(),
});
export type KpiStripData = z.infer<typeof kpiStripDataSchema>;

export const liveTimeseriesPointSchema = z.object({
  /** ISO date/datetime, or a cycle label when `granularity` is `cycle`. */
  t: z.string().min(1),
  value: z.number().nullable(),
});
export type LiveTimeseriesPoint = z.infer<typeof liveTimeseriesPointSchema>;

/**
 * One out-of-normal point on a timeseries (stage 6, "anomalies"): the Backend marks a daily point
 * that sits far from what the days before it make usual (rolling median + MAD, weekday habit taken
 * out). `reason` says it in both languages; `good` is whether the move is good for the brand (CPA
 * up = false; spend = null). A `level_shift` marks the day a sustained move started.
 */
export const liveAnomalySchema = z.object({
  /** The point's `t`, as in the series. */
  t: z.string().min(1),
  value: z.number(),
  direction: z.enum(['up', 'down']),
  severity: z.enum(['low', 'medium', 'high']),
  reason: z.object({ es: z.string().min(1), en: z.string().min(1) }),
  /** The series key the point belongs to (absent when the chart has one series). */
  series: z.string().min(1).optional(),
  kind: z.enum(['spike', 'dip', 'level_shift']).optional(),
  /** What the history made usual for this point, in the chart's unit. */
  expected: z.number().optional(),
  good: z.boolean().nullable().optional(),
});
export type LiveAnomaly = z.infer<typeof liveAnomalySchema>;

export const timeseriesDataSchema = z.object({
  unit: liveUnitSchema,
  currency: z.string().length(3).optional(),
  granularity: z.enum(['hour', 'day', 'week', 'month', 'cycle']),
  series: z
    .array(
      z.object({
        key: z.string().min(1),
        label: z.string().min(1),
        points: z.array(liveTimeseriesPointSchema),
      }),
    )
    .min(1),
  /** A horizontal reference line (target CPA, daily budget). */
  reference: liveFigureSchema.optional(),
  /** The headline figure over the whole window, drawn above the chart. */
  summary: liveFigureSchema.optional(),
  /** V2: dated events and thresholds drawn on the chart (the event_marks overlay). */
  eventMarks: liveEventMarksSchema.optional(),
  /** Stage 6: out-of-normal points the chart marks. Optional; absent on reads not annotated. */
  anomalies: z.array(liveAnomalySchema).max(50).optional(),
  /** Stage 6.7: the week ahead on a single-series daily trend (projection.ts), or why there is none. */
  projection: liveProjectionSchema.optional(),
});
export type TimeseriesData = z.infer<typeof timeseriesDataSchema>;

export const comparisonDataSchema = z.object({
  /** What is being compared ("This week vs last week", "Meta vs Google"). */
  basis: z.string().min(1),
  /** Two or more subjects side by side; each lists the same figure labels in the same order. */
  subjects: z
    .array(
      z.object({
        key: z.string().min(1),
        label: z.string().min(1),
        figures: z.array(liveFigureSchema).min(1),
        badge: liveBadgeSchema.optional(),
      }),
    )
    .min(2),
  /** The subject the comparison favours, when there is a verdict. */
  winnerKey: z.string().optional(),
  verdict: z.string().optional(),
  /** V2: events in the compared window and thresholds per figure (the event_marks overlay). */
  eventMarks: liveEventMarksSchema.optional(),
});
export type ComparisonData = z.infer<typeof comparisonDataSchema>;

export const liveRankedItemSchema = z.object({
  key: z.string().min(1),
  label: z.string().min(1),
  sublabel: z.string().optional(),
  /** The figure the list is ranked by. */
  figure: liveFigureSchema,
  secondary: z.array(liveFigureSchema).max(3).optional(),
  badge: liveBadgeSchema.optional(),
  entity: liveEntitySchema.optional(),
  thumbnailUrl: z.string().optional(),
  action: liveActionSchema.optional(),
});
export type LiveRankedItem = z.infer<typeof liveRankedItemSchema>;

export const rankedListDataSchema = z.object({
  /** What the rank means ("Highest money per day first"). */
  rankedBy: z.string().min(1),
  items: z.array(liveRankedItemSchema),
  /** How many items exist beyond the ones listed. */
  more: z.number().int().nonnegative().optional(),
});
export type RankedListData = z.infer<typeof rankedListDataSchema>;

export const liveTableColumnSchema = z.object({
  key: z.string().min(1),
  label: z.string().min(1),
  kind: z.enum(['text', 'figure', 'badge', 'date', 'entity']),
  align: z.enum(['start', 'end']).optional(),
});
export type LiveTableColumn = z.infer<typeof liveTableColumnSchema>;

/** One cell; exactly the field named by its column's `kind` is set. */
export const liveTableCellSchema = z.object({
  text: z.string().optional(),
  figure: liveFigureSchema.optional(),
  badge: liveBadgeSchema.optional(),
  date: z.string().optional(),
  entity: liveEntitySchema.optional(),
});
export type LiveTableCell = z.infer<typeof liveTableCellSchema>;

export const tableDataSchema = z.object({
  columns: z.array(liveTableColumnSchema).min(1),
  rows: z.array(
    z.object({
      key: z.string().min(1),
      cells: z.record(z.string(), liveTableCellSchema),
      action: liveActionSchema.optional(),
      /** The row's picture (a Library piece); stored, it may have expired. */
      thumbnailUrl: z.string().optional(),
    }),
  ),
  more: z.number().int().nonnegative().optional(),
  /** The window the rows were read over, as a window param names it ('d30'). Absent: the module's
   *  own default, as the read before it served it (ML3 a, 2027-01-01). */
  window: z.string().min(1).optional(),
});
export type TableData = z.infer<typeof tableDataSchema>;

export const breakdownDataSchema = z.object({
  /** The dimension sliced ("Platform", "Placement", "Age"). */
  dimension: z.string().min(1),
  total: liveFigureSchema.optional(),
  slices: z
    .array(
      z.object({
        key: z.string().min(1),
        label: z.string().min(1),
        figure: liveFigureSchema,
        /** Share of the total, 0..1; null when the total was not measured. */
        share: z.number().min(0).max(1).nullable(),
      }),
    )
    .min(1),
});
export type BreakdownData = z.infer<typeof breakdownDataSchema>;

export const funnelDataSchema = z.object({
  stages: z
    .array(
      z.object({
        key: z.string().min(1),
        label: z.string().min(1),
        figure: liveFigureSchema,
        /** Conversion from the previous stage, 0..1; null for the first stage or when unmeasured. */
        fromPrevious: z.number().min(0).nullable(),
      }),
    )
    .min(2),
  /** The stage where the most volume is lost, when it can be said. */
  leakKey: z.string().optional(),
});
export type FunnelData = z.infer<typeof funnelDataSchema>;

export const liveFeedItemSchema = z.object({
  id: z.string().min(1),
  /** ISO datetime the event happened. */
  at: z.string().min(1),
  title: z.string().min(1),
  body: z.string().optional(),
  /** Who did it: "Optimizer", "Jaina", a person's name. */
  actor: z.string().optional(),
  kind: z.string().optional(),
  tone: liveToneSchema.optional(),
  figure: liveFigureSchema.optional(),
  entity: liveEntitySchema.optional(),
  action: liveActionSchema.optional(),
  /** The picture of the post or ad the row names, as a browser can load it; absent otherwise. */
  thumbnailUrl: z.string().optional(),
});
export type LiveFeedItem = z.infer<typeof liveFeedItemSchema>;

export const feedDataSchema = z.object({
  items: z.array(liveFeedItemSchema),
  more: z.number().int().nonnegative().optional(),
});
export type FeedData = z.infer<typeof feedDataSchema>;

/**
 * One case of an alert that lists several, each with its own button (`publish-failed-alert`: one
 * row per post that did not go out, one per network when a dead connection holds several).
 */
export const liveAlertItemSchema = z.object({
  id: z.string().min(1),
  title: z.string().min(1),
  /** The day (or span) the row is about, as the reader says it ("mar 29 · 19:00"). */
  when: z.string().optional(),
  /** What happened and what to do, in the module's language. */
  body: z.string().min(1),
  tone: liveToneSchema,
  platform: z.string().optional(),
  /** Where the row's name leads (the planner, open on that post). */
  href: z.string().optional(),
  action: liveActionSchema.optional(),
  /** The planner's reading of the post: its cause, its one button, how loud to say it. */
  failure: plannerFailureSchema.optional(),
  /** The posts behind the row; more than one when one fix covers them all. */
  draftIds: z.array(z.string().min(1)).max(50).optional(),
  /** The post's version when the row was read, for a write that must not land on a newer one. */
  revision: z.string().optional(),
  /** The post's day (YYYY-MM-DD) and time (HH:mm), for a reschedule that keeps the hour. */
  dayId: z.string().optional(),
  time: z.string().optional(),
  /** The row's picture (a competitor's new ad); stored, it may have expired. */
  thumbnailUrl: z.string().optional(),
});
export type LiveAlertItem = z.infer<typeof liveAlertItemSchema>;

export const alertDataSchema = z.object({
  severity: z.enum(['info', 'warning', 'critical']),
  headline: z.string().min(1),
  body: z.string().optional(),
  /** What was observed. */
  observed: liveFigureSchema.optional(),
  /** The threshold it crossed. */
  threshold: liveFigureSchema.optional(),
  entity: liveEntitySchema.optional(),
  firedAt: z.string().optional(),
  /** The Scout rule that fired, when one did. */
  ruleId: z.string().optional(),
  actions: z.array(liveActionSchema).max(3).optional(),
  /** The cases, each with its own button, when the alert lists several. */
  items: z.array(liveAlertItemSchema).max(12).optional(),
  /** The picture of what it is about (the tiring ad); stored, it may have expired. */
  thumbnailUrl: z.string().optional(),
  /** The figures that tell the case beside what was observed (frequency, cost, days running). */
  figures: z.array(liveFigureSchema).max(4).optional(),
});
export type AlertData = z.infer<typeof alertDataSchema>;

export const liveCalendarEventSchema = z.object({
  id: z.string().min(1),
  /** ISO date (YYYY-MM-DD). */
  date: z.string().min(1),
  /** HH:mm in the brand's timezone, when scheduled to the minute. */
  time: z.string().optional(),
  title: z.string().min(1),
  channel: z.string().optional(),
  status: z.string().optional(),
  tone: liveToneSchema.optional(),
  thumbnailUrl: z.string().optional(),
  action: liveActionSchema.optional(),
  /** A mark beside the title ("Desde Live" on a post a creative card placed). */
  badge: liveBadgeSchema.optional(),
});
export type LiveCalendarEvent = z.infer<typeof liveCalendarEventSchema>;

export const calendarDataSchema = z.object({
  from: z.string().min(1),
  to: z.string().min(1),
  events: z.array(liveCalendarEventSchema),
});
export type CalendarData = z.infer<typeof calendarDataSchema>;

export const liveMediaItemSchema = z.object({
  id: z.string().min(1),
  kind: z.enum(['image', 'video', 'carousel', 'unknown']),
  /** A URL a browser can load (signed or public). Null when the platform gave none. */
  thumbnailUrl: z.string().nullable(),
  mediaUrl: z.string().optional(),
  caption: z.string().optional(),
  figures: z.array(liveFigureSchema).max(4).optional(),
  badge: liveBadgeSchema.optional(),
  entity: liveEntitySchema.optional(),
  action: liveActionSchema.optional(),
  /** The `groups` key this item sits under, when the grid is grouped. */
  group: z.string().optional(),
});
export type LiveMediaItem = z.infer<typeof liveMediaItemSchema>;

export const mediaGridDataSchema = z.object({
  items: z.array(liveMediaItemSchema),
  /** What the grid is ordered by ("Best cost per result first"). */
  orderedBy: z.string().optional(),
  more: z.number().int().nonnegative().optional(),
  /**
   * Sections the grid is drawn in, in this order ("Escalar" / "Apagar"): each item names its
   * section with `group`. A group with no item is still drawn, saying it is empty.
   */
  groups: z
    .array(
      z.object({
        key: z.string().min(1),
        label: z.string().min(1),
        tone: liveToneSchema,
        /** Said when the group has no item ("Nada para apagar"). */
        empty: z.string().optional(),
      }),
    )
    .optional(),
});
export type MediaGridData = z.infer<typeof mediaGridDataSchema>;

export const gaugeDataSchema = z.object({
  figure: liveFigureSchema,
  min: z.number(),
  max: z.number(),
  target: z.number().optional(),
  /** Coloured bands, low to high. */
  bands: z.array(z.object({ from: z.number(), to: z.number(), tone: liveToneSchema })).optional(),
  verdict: z.string().optional(),
});
export type GaugeData = z.infer<typeof gaugeDataSchema>;

export const liveQuestionSchema = z.object({
  key: z.string().min(1),
  question: z.string().min(1),
  options: z.array(z.string().min(1)),
  /** Free text allowed besides the options. */
  allowText: z.boolean(),
  why: z.string().optional(),
  /** The answer already on file, when there is one. */
  answer: z.string().nullable().optional(),
});
export type LiveQuestion = z.infer<typeof liveQuestionSchema>;

export const questionnaireDataSchema = z.object({
  questions: z.array(liveQuestionSchema).min(1),
  /** The context meter before answering, 0..100. */
  score: z.number().min(0).max(100).optional(),
});
export type QuestionnaireData = z.infer<typeof questionnaireDataSchema>;

/** Field kinds an executable form can edit. Values travel as strings (see execField in catalog). */
export const liveExecFieldKindSchema = z.enum([
  'text',
  'textarea',
  'number',
  'currency',
  'percent',
  'select',
  'date',
  'toggle',
  'entity',
]);
export type LiveExecFieldKind = z.infer<typeof liveExecFieldKindSchema>;

export const liveExecFieldValueSchema = z.object({
  key: z.string().min(1),
  label: z.string().min(1),
  kind: liveExecFieldKindSchema,
  /** The prepared value, as a string: numbers in decimal ("25.5"), toggles "true"/"false",
   *  dates ISO. Null = the user must fill it. */
  value: z.string().nullable(),
  /** The value before the change, for the diff ("from 40 to 55"). */
  current: z.string().nullable().optional(),
  options: z.array(z.object({ value: z.string(), label: z.string() })).optional(),
  min: z.number().optional(),
  max: z.number().optional(),
  currency: z.string().length(3).optional(),
  required: z.boolean(),
  help: z.string().optional(),
});
export type LiveExecFieldValue = z.infer<typeof liveExecFieldValueSchema>;

export const executableFormDataSchema = z.object({
  /** The tool and actions the form calls; mirrors the catalog entry's `executable`. */
  tool: z.string().min(1),
  previewAction: z.string().min(1),
  confirmAction: z.string().min(1),
  writesPlatform: z.boolean(),
  /** One sentence: what will happen when confirmed. */
  summary: z.string().min(1),
  fields: z.array(liveExecFieldValueSchema),
  /** Guard notes the user must see (created PAUSED, admin needed above the brand's raise guardrail). */
  warnings: z.array(z.string()).optional(),
  /** Set once a preview ran: the confirm token and the exact diff it binds. */
  preview: z
    .object({
      token: z.string().min(1),
      expiresAt: z.string().optional(),
      diff: z.array(
        z.object({ label: z.string(), from: z.string().nullable(), to: z.string().nullable() }),
      ),
      requiresAdmin: z.boolean(),
    })
    .optional(),
  /** Set once confirmed: the platform receipt and whether it can be undone. */
  receipt: z
    .object({
      at: z.string(),
      summary: z.string(),
      undoable: z.boolean(),
      undoAction: z.string().optional(),
      operationId: z.string().optional(),
      /**
       * The form read again after the write shows every changed value as confirmed: «Hecho ·
       * Aplicado». Absent or false: sent and taken, not confirmed («Enviado · sin confirmar»).
       */
      verified: z.boolean().optional(),
    })
    .optional(),
});
export type ExecutableFormData = z.infer<typeof executableFormDataSchema>;

export const narrativeDataSchema = z.object({
  headline: z.string().optional(),
  /** Markdown paragraphs. Every number in them must appear in `figures`. */
  paragraphs: z.array(z.string().min(1)).min(1),
  figures: z.array(liveFigureSchema).optional(),
  /** Where the narrative came from ("Jaina brief", "Weekly report"). */
  attribution: z.string().optional(),
});
export type NarrativeData = z.infer<typeof narrativeDataSchema>;

// --- V2 archetypes ----------------------------------------------------------------------------

/** sankey (F17): where the money went — budget → platform → campaign → result, one band per flow. */
export const liveSankeyNodeSchema = z.object({
  key: z.string().min(1),
  label: z.string().min(1),
  /** What the node stands for: where money starts, what it passes through, what it bought. */
  kind: z.enum(['budget', 'platform', 'campaign', 'adset', 'ad', 'result', 'unspent', 'other']),
  /** The total through the node as read (spend of a campaign, results bought). */
  figure: liveFigureSchema.optional(),
  entity: liveEntitySchema.optional(),
  tone: liveToneSchema.optional(),
});
export type LiveSankeyNode = z.infer<typeof liveSankeyNodeSchema>;

export const liveSankeyFlowSchema = z.object({
  key: z.string().min(1),
  /** Node keys. A flow never loops back (from → to must keep the graph acyclic). */
  from: z.string().min(1),
  to: z.string().min(1),
  /** The money (or results) that moved along this flow. A null amount is drawn as not measured. */
  amount: liveFigureSchema,
  /** Why the money took this path ("Optimizer moved +20% on Nov 28 after CPA fell"). */
  reason: z.string().min(1).optional(),
});
export type LiveSankeyFlow = z.infer<typeof liveSankeyFlowSchema>;

export const sankeyDataSchema = z.object({
  nodes: z.array(liveSankeyNodeSchema).min(2),
  flows: z.array(liveSankeyFlowSchema).min(1),
  /** The whole amount entering the diagram (the period's budget or spend). */
  total: liveFigureSchema.optional(),
  /** The window every amount covers, e.g. "Last 7 days". */
  window: z.string().optional(),
  /** The flow the reader should notice first (the biggest move), when there is one. */
  highlightKey: z.string().optional(),
});
export type SankeyData = z.infer<typeof sankeyDataSchema>;

/**
 * scenario (F18): "what if" knobs over an explainable model. Each entity's cost per result is a
 * straight line in its daily spend, fitted by least squares over the optimizer's own cpa_series
 * (the last `windowDays` days), never below `floor` (the current CPA):
 *   costPerResult(spend) = max(floor, intercept + slope × spend);  results/day = spend / that.
 * `residual` is the fit's standard error in cost per result; the band is the same formula at
 * ± residual. The coefficients are model parameters, not drawn figures; what the renderer draws
 * is figures. projectLinearScenario (scenario.ts) is the one implementation both sides use.
 */
export const liveLinearResponseSchema = z.object({
  entityKey: z.string().min(1),
  entityLabel: z.string().min(1),
  entity: liveEntitySchema.optional(),
  currency: z.string().length(3),
  windowDays: z.number().int().positive(),
  /** Days in the window that had both spend and a result (the fit's sample). */
  samples: z.number().int().nonnegative(),
  intercept: z.number(),
  slope: z.number(),
  /** The cost per result the projection never goes below (the current CPA). */
  floor: z.number().nonnegative(),
  /** The fit's standard error in cost per result; 0 when the sample was too small to say. */
  residual: z.number().nonnegative(),
  /** Today's daily spend on this entity. */
  currentSpend: z.number().nonnegative(),
});
export type LiveLinearResponse = z.infer<typeof liveLinearResponseSchema>;

export const liveScenarioSliderSchema = z.object({
  key: z.string().min(1),
  label: z.string().min(1),
  /** The model this slider sets the daily spend of. */
  entityKey: z.string().min(1),
  unit: liveUnitSchema,
  currency: z.string().length(3).optional(),
  min: z.number(),
  max: z.number(),
  step: z.number().positive(),
  /** Today's value (where the slider starts and resets to). */
  current: z.number(),
});
export type LiveScenarioSlider = z.infer<typeof liveScenarioSliderSchema>;

export const liveScenarioBandPointSchema = z.object({
  t: z.string().min(1),
  value: z.number().nullable(),
  low: z.number().nullable(),
  high: z.number().nullable(),
});
export type LiveScenarioBandPoint = z.infer<typeof liveScenarioBandPointSchema>;

export const scenarioDataSchema = z.object({
  /** The model in one sentence, shown under the chart ("Proyección lineal sobre 28 días"). */
  method: z.string().min(1),
  /** What the series measure: results per day, or cost per result. */
  metric: z.enum(['results', 'cost_per_result']),
  unit: liveUnitSchema,
  currency: z.string().length(3).optional(),
  granularity: z.enum(['day', 'week', 'month']),
  sliders: z.array(liveScenarioSliderSchema).min(1).max(6),
  models: z.array(liveLinearResponseSchema).min(1),
  /** What happened (the fit window). */
  observed: z.object({
    key: z.string().min(1),
    label: z.string().min(1),
    points: z.array(liveTimeseriesPointSchema),
  }),
  /** The projection at today's slider values, with its band. The renderer recomputes it when a
   *  slider moves, with the same formula. */
  projected: z.object({
    key: z.string().min(1),
    label: z.string().min(1),
    points: z.array(liveScenarioBandPointSchema),
  }),
  /** Headline figures at today's settings (results/day, cost per result, spend/day). */
  outcomes: z.array(liveFigureSchema).max(4).optional(),
});
export type ScenarioData = z.infer<typeof scenarioDataSchema>;

/** retention (F25): how many viewers are still watching at each quartile, drawn over the video. */
export const liveRetentionMarkSchema = z.enum(['p25', 'p50', 'p75', 'p95', 'p100']);
export type LiveRetentionMark = z.infer<typeof liveRetentionMarkSchema>;

/** Where each mark sits in the video, as a share of its duration. */
export const LIVE_RETENTION_MARK_AT: Readonly<Record<LiveRetentionMark, number>> = {
  p25: 0.25,
  p50: 0.5,
  p75: 0.75,
  p95: 0.95,
  p100: 1,
};

export const retentionDataSchema = z.object({
  video: z.object({
    id: z.string().min(1),
    title: z.string().optional(),
    /** A URL a browser can load for the first frame (signed or public). */
    posterUrl: z.string().optional(),
    mediaUrl: z.string().optional(),
    entity: liveEntitySchema.optional(),
  }),
  /** Video length, unit `seconds`; null when the platform did not say. */
  duration: liveFigureSchema,
  /** Plays the quartiles are counted against (video plays / 3-second plays). */
  plays: liveFigureSchema.optional(),
  /** Quartile points in order (Meta video_p25…p100_watched_actions). Empty when the account
   *  returned none: the module then draws hook and hold only and `note` says why. */
  points: z
    .array(
      z.object({
        mark: liveRetentionMarkSchema,
        /** Viewers still watching at the mark (count). */
        viewers: liveFigureSchema,
        /** The same as a share of `plays` (unit `ratio`), when the read can say it. */
        share: liveFigureSchema.optional(),
      }),
    )
    .max(5),
  /** Hook: 3-second plays over impressions (unit `ratio`). */
  hook: liveFigureSchema.optional(),
  /** Hold: ThruPlays over 3-second plays (unit `ratio`). */
  hold: liveFigureSchema.optional(),
  note: z.string().optional(),
});
export type RetentionData = z.infer<typeof retentionDataSchema>;

/** bubble_map (F26): angles placed on two named axes; bubble size is a third figure. */
export const liveBubbleAxisSchema = z.object({
  label: z.string().min(1),
  unit: liveUnitSchema,
  currency: z.string().length(3).optional(),
  /** Words at the low and high ends ("Racional" … "Emocional"). */
  lowLabel: z.string().optional(),
  highLabel: z.string().optional(),
});
export type LiveBubbleAxis = z.infer<typeof liveBubbleAxisSchema>;

export const liveBubbleSchema = z.object({
  key: z.string().min(1),
  label: z.string().min(1),
  x: liveFigureSchema,
  y: liveFigureSchema,
  size: liveFigureSchema,
  /** Whose angle it is: the brand's own, or a competitor's. */
  owner: z.enum(['own', 'competitor']),
  /** The competitor's (or brand's) name. */
  ownerName: z.string().optional(),
  /** The angle in words ("Precio", "Transformación"). */
  angle: z.string().optional(),
  thumbnailUrl: z.string().optional(),
  entity: liveEntitySchema.optional(),
  action: liveActionSchema.optional(),
});
export type LiveBubble = z.infer<typeof liveBubbleSchema>;

export const bubbleMapDataSchema = z.object({
  x: liveBubbleAxisSchema,
  y: liveBubbleAxisSchema,
  /** What a bubble's size measures ("Spend", "Ads running"). */
  sizeLabel: z.string().min(1),
  bubbles: z.array(liveBubbleSchema).min(1),
  /** Words for the four corners, when the map has a reading ("Espacio libre"). */
  quadrants: z
    .object({
      topLeft: z.string().optional(),
      topRight: z.string().optional(),
      bottomLeft: z.string().optional(),
      bottomRight: z.string().optional(),
    })
    .optional(),
});
export type BubbleMapData = z.infer<typeof bubbleMapDataSchema>;

/** board: columns of cards (a campaign board, a handoff plan, a week of organic work). */
export const liveBoardCardSchema = z.object({
  id: z.string().min(1),
  title: z.string().min(1),
  body: z.string().optional(),
  /** Who owns the card (a person, "Jaina", "Optimizer"). */
  owner: z.string().optional(),
  /** ISO date the card is due or scheduled. */
  due: z.string().optional(),
  badge: liveBadgeSchema.optional(),
  tone: liveToneSchema.optional(),
  figures: z.array(liveFigureSchema).max(3).optional(),
  entity: liveEntitySchema.optional(),
  thumbnailUrl: z.string().optional(),
  action: liveActionSchema.optional(),
});
export type LiveBoardCard = z.infer<typeof liveBoardCardSchema>;

export const boardDataSchema = z.object({
  columns: z
    .array(
      z.object({
        key: z.string().min(1),
        label: z.string().min(1),
        tone: liveToneSchema.optional(),
        cards: z.array(liveBoardCardSchema),
        /** Cards in this column beyond the ones listed. */
        more: z.number().int().nonnegative().optional(),
      }),
    )
    .min(1)
    .max(8),
});
export type BoardData = z.infer<typeof boardDataSchema>;

/** The data schema each archetype's renderer draws. */
export const ArchetypeDataSchemas = {
  metric_hero: metricHeroDataSchema,
  kpi_strip: kpiStripDataSchema,
  timeseries: timeseriesDataSchema,
  comparison: comparisonDataSchema,
  ranked_list: rankedListDataSchema,
  table: tableDataSchema,
  breakdown: breakdownDataSchema,
  funnel: funnelDataSchema,
  feed: feedDataSchema,
  alert: alertDataSchema,
  calendar: calendarDataSchema,
  media_grid: mediaGridDataSchema,
  gauge: gaugeDataSchema,
  questionnaire: questionnaireDataSchema,
  executable_form: executableFormDataSchema,
  narrative: narrativeDataSchema,
  sankey: sankeyDataSchema,
  scenario: scenarioDataSchema,
  retention: retentionDataSchema,
  bubble_map: bubbleMapDataSchema,
  board: boardDataSchema,
} as const satisfies Record<LiveArchetype, z.ZodTypeAny>;

export type ArchetypeData = {
  metric_hero: MetricHeroData;
  kpi_strip: KpiStripData;
  timeseries: TimeseriesData;
  comparison: ComparisonData;
  ranked_list: RankedListData;
  table: TableData;
  breakdown: BreakdownData;
  funnel: FunnelData;
  feed: FeedData;
  alert: AlertData;
  calendar: CalendarData;
  media_grid: MediaGridData;
  gauge: GaugeData;
  questionnaire: QuestionnaireData;
  executable_form: ExecutableFormData;
  narrative: NarrativeData;
  sankey: SankeyData;
  scenario: ScenarioData;
  retention: RetentionData;
  bubble_map: BubbleMapData;
  board: BoardData;
};

/** Validates a payload against its archetype's schema. */
export function parseArchetypeData<A extends LiveArchetype>(
  archetype: A,
  data: unknown,
): { ok: true; data: ArchetypeData[A] } | { ok: false; error: string } {
  const result = ArchetypeDataSchemas[archetype].safeParse(data);
  if (result.success) return { ok: true, data: result.data as ArchetypeData[A] };
  return { ok: false, error: result.error.message };
}
