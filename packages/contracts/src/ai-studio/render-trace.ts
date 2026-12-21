import { z } from 'zod';

/**
 * render-trace v1: where a render's wall time goes, in one vocabulary shared by every lane.
 *
 * OpenTelemetry is the system of record (Cloud Trace, queried by SQL through Observability
 * Analytics and its linked BigQuery dataset). The Backend is the only exporter. Each engine
 * that the Backend calls (micro-render, Continuum-Render, the After Effects farm through its
 * callback) returns a SEGMENT: spans timed against the engine's own monotonic clock, starting
 * at 0. The Backend places a segment inside its own [sentAt, receivedAt] window, so no clock is
 * ever subtracted across hosts; whatever the window holds beyond the segment is `transport`.
 *
 * The walls: every millisecond of a job's wall time belongs to exactly one critical span or to
 * `unattributed`. Critical spans are the wall-clock path and never overlap each other. Work that
 * runs beside the path (x264 encoding while frames are still painting, a validation decode
 * that overlaps upload) is a span with `critical: false`; it carries its CPU in `cpuMs`, and
 * `blockedOn` names the stage it waited for. So a breakdown can answer both "what does the
 * customer wait for" (critical) and "what does the machine spend" (CPU), which disagree: x264
 * is 41% of micro-render's CPU and almost none of its wall time (encode study, 2026-12-12).
 *
 * Inputs: every input a render reads is one pointer, `sha256:<hex>` when it is addressed by
 * content, `key:<name>` while it is still addressed by something weaker (a version id, a URL).
 * Each read says whether a cache had it (hit / miss / wait for another producer / bypass), at
 * which tier, how long the lookup took, and on a miss what producing it cost. Savings are never
 * estimated by the emitter: a hit's saving is derived in SQL from the misses of the same pointer.
 *
 * Stage names are only ever added; a reader maps a stage it does not know to `unattributed`.
 * A breaking change is a v2 beside v1.
 */

export const RENDER_TRACE_VERSION = 1 as const;

/** The closed stage vocabulary, in pipeline order. */
export const RENDER_STAGES = [
  /** API accept until the job row exists (preflight, contract checks, row insert). */
  'queue.admit',
  /** Job row until an engine starts it (Pub/Sub delivery, lease, farm pickup). */
  'queue.dispatch',
  /** A new instance or process before useful work: container start, AE launch, first-request penalty. */
  'cold.boot',
  /** The template source package or project file. */
  'fetch.source',
  /** Font files. */
  'fetch.fonts',
  /** Swap media and footage: images, video, audio bound into the render. */
  'fetch.media',
  /** Installing or registering fonts with the renderer (FontMgr on the farm). */
  'fonts.install',
  /** Unzip, project parse (aep2json, AEP decode), PSD parse. */
  'unpack',
  /** Applying bindings: texts, colors, switches, swaps; preview kits; admission checks. */
  'bind',
  /** Decoding footage (video) into frames the renderer can composite. */
  'decode.footage',
  /** Decoding still images (PNG, JPEG, PSD layers). */
  'decode.image',
  /** Rasterization: painting frames, compositing a still, aerender's render pass. */
  'raster',
  /** Video or image encoding (x264, XDCAM, JPEG). */
  'encode',
  /** Muxing, stitching, audio interleave. */
  'mux',
  /** Measuring the produced files (decode, PTS checks, probes). */
  'validate',
  /** Writing outputs to storage. */
  'upload',
  /** The engine reporting back to the Backend. */
  'callback',
  /** Turning outputs into Library assets and versions. */
  'ingest',
  /** Network time between the Backend and an engine: a window minus the segment inside it. */
  'transport',
  /** Workpath removal, process teardown. */
  'cleanup',
  /** Wall time no span covers. Present so the parts always sum to the whole. */
  'unattributed',
] as const;
export const renderStageSchema = z.enum(RENDER_STAGES);
export type RenderStage = z.infer<typeof renderStageSchema>;

/** The lanes a job can render in (`apiRenderJobSchema.engine`, plus the native scene lane). */
export const RENDER_LANES = ['paint', 'fleet', 'micro', 'web', 'hyperframes'] as const;
export const renderLaneSchema = z.enum(RENDER_LANES);
export type RenderLane = z.infer<typeof renderLaneSchema>;

export const RENDER_INPUT_KINDS = ['source', 'font', 'footage', 'image', 'swap', 'psd', 'kit', 'frame', 'output'] as const;
export const RENDER_CACHE_OUTCOMES = ['hit', 'miss', 'wait', 'bypass'] as const;
/** mem = this process; disk = this instance; cas = shared content-addressed store; none = not cached. */
export const RENDER_CACHE_TIERS = ['mem', 'disk', 'cas', 'none'] as const;

/**
 * OpenTelemetry attribute and event names. Spans and events in Cloud Trace carry exactly these,
 * so every SQL rollup reads one vocabulary.
 */
export const RENDER_TRACE_ATTR = {
  jobId: 'render.job_id',
  brandId: 'render.brand_id',
  templateKey: 'render.template_key',
  lane: 'render.lane',
  stage: 'render.stage',
  critical: 'render.critical',
  cpuMs: 'render.cpu_ms',
  blockedOn: 'render.blocked_on',
  output: 'render.output',
  emitter: 'render.emitter',
  emitterVersion: 'render.emitter_version',
  cold: 'render.cold',
  vcpu: 'render.host.vcpu',
  memMiB: 'render.host.mem_mib',
  benchRun: 'render.bench_run',
  traceVersion: 'render.trace_v',
  inputRef: 'render.input.ref',
  inputKind: 'render.input.kind',
  inputBytes: 'render.input.bytes',
  inputCache: 'render.input.cache',
  inputTier: 'render.input.tier',
  inputMs: 'render.input.ms',
  inputCostMs: 'render.input.cost_ms',
} as const;
/** The root span of one job, and the span event that records one input read. */
export const RENDER_TRACE_ROOT_SPAN = 'render.job' as const;
export const RENDER_INPUT_EVENT = 'render.input' as const;

const ms = z.number().nonnegative().finite();

/** One timed stage, relative to its segment's t0. */
export const renderSpanSchema = z
  .object({
    stage: renderStageSchema,
    startMs: ms,
    durMs: ms,
    /** On the wall-clock path. Critical spans of one segment never overlap. */
    critical: z.boolean(),
    /** CPU time spent in this stage, all threads; absent when the emitter cannot measure it. */
    cpuMs: ms.optional(),
    /** For overlapped work: the stage it was waiting on (x264 waits on `raster`). */
    blockedOn: renderStageSchema.optional(),
    /** Set when the span belongs to one output file (`mp4`, `mxf`, `jpg`), not the whole job. */
    output: z.string().min(1).max(16).optional(),
    /** A short free note for diagnosis (`frames=600`, `aerender exit 0`); never a path or URL. */
    note: z.string().max(200).optional(),
  })
  .strict();
export type RenderSpan = z.infer<typeof renderSpanSchema>;

/** A pointer to one input: content-addressed, or a weaker key while a lane still has one. */
export const renderInputRefSchema = z
  .string()
  .regex(/^(sha256:[a-f0-9]{64}|key:[A-Za-z0-9._:/@-]{1,160})$/);

/** One input read and what the cache made of it. */
export const renderInputSchema = z
  .object({
    ref: renderInputRefSchema,
    kind: z.enum(RENDER_INPUT_KINDS),
    bytes: z.number().int().nonnegative().nullable(),
    cache: z.enum(RENDER_CACHE_OUTCOMES),
    tier: z.enum(RENDER_CACHE_TIERS),
    /** Time to obtain it this time: the lookup on a hit, the full production on a miss. */
    ms,
    /** On a miss (or bypass): what producing it cost. The basis of every derived saving. */
    costMs: ms.optional(),
  })
  .strict();
export type RenderInput = z.infer<typeof renderInputSchema>;

export const renderHostSchema = z
  .object({
    service: z.string().max(80).optional(),
    instance: z.string().max(120).optional(),
    region: z.string().max(40).optional(),
    vcpu: z.number().positive().optional(),
    memMiB: z.number().int().positive().optional(),
    /** The first job this instance or process ran. */
    cold: z.boolean().optional(),
    uptimeMs: ms.optional(),
  })
  .strict();

/** What one emitter returns: its spans and inputs against its own clock. */
export const renderTraceSegmentSchema = z
  .object({
    v: z.literal(RENDER_TRACE_VERSION),
    emitter: z.object({ name: z.string().min(1).max(60), version: z.string().min(1).max(80) }).strict(),
    host: renderHostSchema.optional(),
    /** The segment's own wall time, t0 to its last instant. */
    wallMs: ms,
    spans: z.array(renderSpanSchema).max(512),
    inputs: z.array(renderInputSchema).max(2048).default([]),
    /** The emitter's own cache counters, when it keeps them (micro-render's reuse store). */
    reuse: z
      .object({
        hits: z.number().int().nonnegative(),
        misses: z.number().int().nonnegative(),
        evicted: z.number().int().nonnegative(),
        bytes: z.number().int().nonnegative(),
      })
      .strict()
      .optional(),
    /** `full` adds per-frame detail in `note`s; bench runs and a 1-in-50 sample. */
    detail: z.enum(['summary', 'full']).default('summary'),
  })
  .strict();
export type RenderTraceSegment = z.infer<typeof renderTraceSegmentSchema>;

/** Response header an engine sets beside the segment in its body, for a quick look. */
export const RENDER_TRACE_HEADER = 'x-render-trace-v' as const;

const stageTotalsSchema = z
  .object({
    /** Critical milliseconds: this stage's share of the wall. */
    wallMs: ms,
    /** CPU milliseconds across critical and overlapped spans, when measured. */
    cpuMs: ms,
    /** Milliseconds of overlapped (non-critical) spans. */
    overlappedMs: ms,
  })
  .strict();

/**
 * The per-job summary the Backend keeps on the job row for the ledger. Derived from the trace;
 * the trace itself lives in Cloud Trace.
 */
export const renderTraceSummarySchema = z
  .object({
    v: z.literal(RENDER_TRACE_VERSION),
    traceId: z.string().regex(/^[a-f0-9]{32}$/),
    lane: renderLaneSchema,
    wallMs: ms,
    cpuMs: ms,
    cold: z.boolean(),
    stages: z.record(z.string(), stageTotalsSchema),
    inputs: z
      .object({
        hits: z.number().int().nonnegative(),
        misses: z.number().int().nonnegative(),
        waits: z.number().int().nonnegative(),
        bypasses: z.number().int().nonnegative(),
        /** Inputs addressed by content, of all inputs read: the pointer-maturity figure. */
        contentAddressed: z.number().int().nonnegative(),
        bytes: z.number().int().nonnegative(),
      })
      .strict(),
    segments: z
      .array(
        z
          .object({
            emitter: z.string(),
            /** Where the segment sits on the job's clock. */
            offsetMs: ms,
            wallMs: ms,
            transportMs: ms,
          })
          .strict(),
      )
      .default([]),
    benchRun: z.string().max(120).nullable().default(null),
    /** A Cloud Trace link, when the exporter knows the project. */
    traceUrl: z.string().url().nullable().default(null),
  })
  .strict();
export type RenderTraceSummary = z.infer<typeof renderTraceSummarySchema>;

/** One job's trace as the read route answers it: the summary plus every placed span. */
export const renderJobTraceResponseSchema = z
  .object({
    jobId: z.string().uuid(),
    summary: renderTraceSummarySchema.nullable(),
    /** Spans on the job's clock (segments already placed), with the emitter that produced each. */
    spans: z.array(renderSpanSchema.extend({ emitter: z.string() })).default([]),
    inputs: z.array(renderInputSchema.extend({ emitter: z.string() })).default([]),
  })
  .strict();
export type RenderJobTraceResponse = z.infer<typeof renderJobTraceResponseSchema>;

export const RENDER_WALLS_GROUPS = ['stage', 'input'] as const;

export const renderWallsQuerySchema = z
  .object({
    brandId: z.string().uuid().optional(),
    lane: renderLaneSchema.optional(),
    templateKey: z.string().min(1).optional(),
    /** ISO date-time; default the last 7 days. */
    since: z.string().datetime().optional(),
    until: z.string().datetime().optional(),
    /** A query string says "true"/"false"; z.coerce.boolean would read "false" as true. */
    cold: z.preprocess((v) => (v === 'true' ? true : v === 'false' ? false : v), z.boolean()).optional(),
    /** Only this bench run; absent = customer traffic only (bench runs are excluded). */
    bench: z.string().max(120).optional(),
    groupBy: z.enum(RENDER_WALLS_GROUPS).default('stage'),
  })
  .strict();
export type RenderWallsQuery = z.infer<typeof renderWallsQuerySchema>;

export const renderWallsStageRowSchema = z
  .object({
    lane: renderLaneSchema,
    stage: renderStageSchema,
    output: z.string().nullable(),
    cold: z.boolean().nullable(),
    jobs: z.number().int().nonnegative(),
    p50Ms: ms,
    p95Ms: ms,
    cpuMsMean: ms.nullable(),
    /** This stage's mean critical ms over the mean wall of the same jobs. */
    criticalShare: z.number().min(0).max(1),
  })
  .strict();

export const renderWallsInputRowSchema = z
  .object({
    lane: renderLaneSchema,
    kind: z.enum(RENDER_INPUT_KINDS),
    tier: z.enum(RENDER_CACHE_TIERS),
    reads: z.number().int().nonnegative(),
    hits: z.number().int().nonnegative(),
    hitRate: z.number().min(0).max(1),
    /** Median miss cost of the same pointers: what each hit saved. */
    savedMsP50: ms.nullable(),
    /** Distinct pointers read more than once: the repeat-job opportunity. */
    repeatedRefs: z.number().int().nonnegative(),
    contentAddressedShare: z.number().min(0).max(1),
  })
  .strict();

export const renderWallsResponseSchema = z
  .object({
    v: z.literal(RENDER_TRACE_VERSION),
    groupBy: z.enum(RENDER_WALLS_GROUPS),
    since: z.string(),
    until: z.string(),
    coverage: z
      .object({ jobs: z.number().int().nonnegative(), traced: z.number().int().nonnegative() })
      .strict(),
    stages: z.array(renderWallsStageRowSchema).default([]),
    inputs: z.array(renderWallsInputRowSchema).default([]),
  })
  .strict();
export type RenderWallsResponse = z.infer<typeof renderWallsResponseSchema>;

/** Milliseconds of rounding a segment may lose per span before the walls stop adding up. */
export const RENDER_TRACE_SUM_TOLERANCE_MS = 1;

/**
 * Every way a segment breaks the walls: critical spans that overlap, spans past the segment's
 * end, and critical time (with `unattributed`) that does not add up to `wallMs`. Empty = sound.
 */
export function renderSegmentProblems(segment: RenderTraceSegment): string[] {
  const problems: string[] = [];
  const end = segment.wallMs;
  const tolerance = RENDER_TRACE_SUM_TOLERANCE_MS * Math.max(1, segment.spans.length);
  for (const span of segment.spans) {
    if (span.startMs + span.durMs > end + tolerance) {
      problems.push(`${span.stage}: ends at ${span.startMs + span.durMs} ms, past the segment's ${end} ms`);
    }
    if (span.critical && span.blockedOn) problems.push(`${span.stage}: a critical span cannot be blocked on another`);
  }
  const critical = segment.spans.filter((s) => s.critical).sort((a, b) => a.startMs - b.startMs);
  for (let i = 1; i < critical.length; i += 1) {
    const prev = critical[i - 1];
    const next = critical[i];
    if (prev && next && next.startMs < prev.startMs + prev.durMs - RENDER_TRACE_SUM_TOLERANCE_MS) {
      problems.push(`${next.stage} starts at ${next.startMs} ms, inside critical ${prev.stage}`);
    }
  }
  const sum = critical.reduce((total, s) => total + s.durMs, 0);
  if (Math.abs(sum - end) > tolerance) {
    problems.push(`critical spans sum to ${sum} ms, not the segment's ${end} ms (add unattributed)`);
  }
  return problems;
}

/**
 * Fill the gaps between critical spans (and before the first, after the last) with
 * `unattributed`, so the walls always add up. Emitters call this last.
 */
export function withUnattributed(segment: RenderTraceSegment): RenderTraceSegment {
  const critical = segment.spans.filter((s) => s.critical).sort((a, b) => a.startMs - b.startMs);
  const gaps: RenderSpan[] = [];
  let cursor = 0;
  for (const span of critical) {
    if (span.startMs > cursor + RENDER_TRACE_SUM_TOLERANCE_MS) {
      gaps.push({ stage: 'unattributed', startMs: cursor, durMs: span.startMs - cursor, critical: true });
    }
    cursor = Math.max(cursor, span.startMs + span.durMs);
  }
  if (segment.wallMs > cursor + RENDER_TRACE_SUM_TOLERANCE_MS) {
    gaps.push({ stage: 'unattributed', startMs: cursor, durMs: segment.wallMs - cursor, critical: true });
  }
  return { ...segment, spans: [...segment.spans, ...gaps] };
}

/** Per-stage totals of spans already on one clock (the summary's `stages`). */
export function renderStageTotals(spans: readonly RenderSpan[]): Record<string, z.infer<typeof stageTotalsSchema>> {
  const totals: Record<string, z.infer<typeof stageTotalsSchema>> = {};
  for (const span of spans) {
    const row = totals[span.stage] ?? { wallMs: 0, cpuMs: 0, overlappedMs: 0 };
    if (span.critical) row.wallMs += span.durMs;
    else row.overlappedMs += span.durMs;
    row.cpuMs += span.cpuMs ?? 0;
    totals[span.stage] = row;
  }
  return totals;
}

/** A W3C trace id derived from a job id, so every emitter and reader names the same trace. */
export function renderTraceIdForJob(jobId: string): string {
  const hex = jobId.toLowerCase().replace(/[^a-f0-9]/g, '');
  if (hex.length !== 32 || /^0+$/.test(hex)) throw new Error(`not a job uuid: ${jobId}`);
  return hex;
}
