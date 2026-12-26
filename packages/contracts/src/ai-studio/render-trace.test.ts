import { describe, expect, test } from 'bun:test';
import {
  RENDER_STAGES,
  renderJobTraceResponseSchema,
  renderSegmentProblems,
  renderStageTotals,
  renderTraceIdForJob,
  renderTraceSegmentSchema,
  renderTraceSummarySchema,
  renderWallsQuerySchema,
  withUnattributed,
} from './render-trace';
import { RENDER_TRACE_VECTORS } from './render-trace.vectors';

describe('render-trace v1', () => {
  test('every golden vector parses and its walls add up', () => {
    for (const [lane, segment] of Object.entries(RENDER_TRACE_VECTORS)) {
      expect(renderTraceSegmentSchema.parse(segment)).toEqual(segment);
      expect({ lane, problems: renderSegmentProblems(segment) }).toEqual({ lane, problems: [] });
    }
  });

  test('critical time that does not add up to the wall is a problem until unattributed fills it', () => {
    const gappy = {
      ...RENDER_TRACE_VECTORS.paint,
      wallMs: 3000,
      spans: RENDER_TRACE_VECTORS.paint.spans.map((s) => (s.stage === 'raster' ? { ...s, startMs: 1150, durMs: 500 } : s)),
    };
    expect(renderSegmentProblems(gappy).some((p) => p.includes('sum'))).toBe(true);
    const filled = withUnattributed(gappy);
    expect(renderSegmentProblems(filled)).toEqual([]);
    const gaps = filled.spans.filter((s) => s.stage === 'unattributed');
    expect(gaps.map((s) => [s.startMs, s.durMs])).toEqual([
      [950, 200],
      [2100, 900],
    ]);
  });

  test('overlapping critical spans are refused; overlapped work belongs off the path', () => {
    const micro = RENDER_TRACE_VECTORS.micro;
    const wrong = {
      ...micro,
      spans: micro.spans.map((s) => (s.stage === 'encode' && !s.critical ? { ...s, critical: true, blockedOn: undefined } : s)),
    };
    const problems = renderSegmentProblems(wrong);
    expect(problems.some((p) => p.includes('inside critical raster'))).toBe(true);
  });

  test('a critical span cannot claim to be blocked', () => {
    const paint = RENDER_TRACE_VECTORS.paint;
    const wrong = { ...paint, spans: paint.spans.map((s) => (s.stage === 'encode' ? { ...s, blockedOn: 'raster' as const } : s)) };
    expect(renderSegmentProblems(wrong)).toContain('encode: a critical span cannot be blocked on another');
  });

  test('stage totals separate the wall from the machine', () => {
    const totals = renderStageTotals(RENDER_TRACE_VECTORS.micro.spans);
    expect(totals.raster).toEqual({ wallMs: 7400, cpuMs: 31200, overlappedMs: 0 });
    expect(totals.encode).toEqual({ wallMs: 300, cpuMs: 24900, overlappedMs: 7400 });
  });

  test('pointers are content-addressed or explicitly weaker keys, never bare strings', () => {
    const base = RENDER_TRACE_VECTORS.paint;
    const bad = { ...base, inputs: [{ ...base.inputs[0], ref: 'https://x/y.zip' }] };
    expect(renderTraceSegmentSchema.safeParse(bad).success).toBe(false);
  });

  test('an unknown stage is refused at the wire; the vocabulary is closed', () => {
    const base = RENDER_TRACE_VECTORS.paint;
    const bad = { ...base, spans: [{ stage: 'gpu', startMs: 0, durMs: 1, critical: false }] };
    expect(renderTraceSegmentSchema.safeParse(bad).success).toBe(false);
    expect(RENDER_STAGES).toContain('unattributed');
  });

  test('the trace id is the job uuid as 32 hex', () => {
    expect(renderTraceIdForJob('2B1F0C4E-6A55-4A8E-9D1A-0F6C8A6F1B11')).toBe('2b1f0c4e6a554a8e9d1a0f6c8a6f1b11');
    expect(() => renderTraceIdForJob('nope')).toThrow();
  });

  test('summary, job trace and walls query shapes', () => {
    const summary = renderTraceSummarySchema.parse({
      v: 1,
      traceId: '2b1f0c4e6a554a8e9d1a0f6c8a6f1b11',
      lane: 'micro',
      wallMs: 14000,
      cpuMs: 61500,
      cold: true,
      stages: renderStageTotals(RENDER_TRACE_VECTORS.micro.spans),
      inputs: { hits: 1, misses: 2, waits: 0, bypasses: 1, contentAddressed: 3, bytes: 262_182_000 },
      segments: [{ emitter: 'micro-render', offsetMs: 900, wallMs: 12700, transportMs: 400 }],
    });
    expect(summary.benchRun).toBeNull();
    expect(
      renderJobTraceResponseSchema.parse({ jobId: '2b1f0c4e-6a55-4a8e-9d1a-0f6c8a6f1b11', summary, spans: [], inputs: [] }).summary,
    ).toEqual(summary);
    expect(renderWallsQuerySchema.parse({ lane: 'fleet' }).groupBy).toBe('stage');
    expect(renderWallsQuerySchema.safeParse({ lane: 'gpu' }).success).toBe(false);
    expect(renderWallsQuerySchema.parse({ cold: 'false' }).cold).toBe(false);
    expect(renderWallsQuerySchema.parse({ cold: 'true' }).cold).toBe(true);
  });
});
