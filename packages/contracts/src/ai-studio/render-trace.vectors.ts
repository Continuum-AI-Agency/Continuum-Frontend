import type { RenderTraceSegment } from './render-trace';

/**
 * Golden SHAPES of render-trace v1, one per lane family, for every emitter's and reader's tests.
 * The numbers are illustrative orders of magnitude, not measurements: measured walls come only
 * from traces (`scripts/render-walls.ts`), never from this file.
 */

const H = (c: string) => `sha256:${c.repeat(64).slice(0, 64)}`;

/** micro-render, a cold 600-frame 1080p video: paint and x264 overlap, x264 waits on frames. */
export const MICRO_VIDEO_SEGMENT: RenderTraceSegment = {
  v: 1,
  emitter: { name: 'micro-render', version: 'c5b98bd' },
  host: { service: 'micro-render-forge', region: 'us-west1', vcpu: 8, memMiB: 6144, cold: true, uptimeMs: 900 },
  wallMs: 12700,
  spans: [
    { stage: 'fetch.source', startMs: 0, durMs: 1800, critical: true },
    { stage: 'unpack', startMs: 1800, durMs: 900, critical: true, cpuMs: 880 },
    { stage: 'fetch.fonts', startMs: 2700, durMs: 300, critical: true },
    { stage: 'bind', startMs: 3000, durMs: 200, critical: true, cpuMs: 190 },
    { stage: 'decode.footage', startMs: 3200, durMs: 500, critical: true, cpuMs: 2400 },
    { stage: 'raster', startMs: 3700, durMs: 7400, critical: true, cpuMs: 31200, note: 'frames=600' },
    { stage: 'encode', startMs: 3700, durMs: 7400, critical: false, cpuMs: 24400, blockedOn: 'raster', output: 'mp4' },
    { stage: 'encode', startMs: 11100, durMs: 300, critical: true, cpuMs: 500, output: 'mp4' },
    { stage: 'validate', startMs: 11400, durMs: 700, critical: true, cpuMs: 2600, output: 'mp4' },
    { stage: 'upload', startMs: 12100, durMs: 600, critical: true, output: 'mp4' },
  ],
  inputs: [
    { ref: 'key:version:2b1f0c4e-6a55-4a8e-9d1a-0f6c8a6f1b11', kind: 'source', bytes: 214_000_000, cache: 'miss', tier: 'disk', ms: 1800, costMs: 1800 },
    { ref: H('a'), kind: 'font', bytes: 182_000, cache: 'bypass', tier: 'none', ms: 120, costMs: 120 },
    { ref: H('b'), kind: 'footage', bytes: 48_000_000, cache: 'miss', tier: 'mem', ms: 500, costMs: 2400 },
    { ref: H('c'), kind: 'frame', bytes: null, cache: 'hit', tier: 'mem', ms: 0.2 },
  ],
  reuse: { hits: 1, misses: 2, evicted: 0, bytes: 1_200_000_000 },
  detail: 'summary',
};

/** The After Effects farm, mapped from nexrender's job.timings: one aerender, one encode per file. */
export const FARM_VIDEO_SEGMENT: RenderTraceSegment = {
  v: 1,
  emitter: { name: 'ae-farm', version: 'v4-worker' },
  host: { service: 'ae-farm', region: 'us-east-2', vcpu: 8, memMiB: 16384, cold: true },
  wallMs: 312000,
  spans: [
    { stage: 'cold.boot', startMs: 0, durMs: 14000, critical: true, note: 'AE launch, first job on box' },
    { stage: 'fetch.source', startMs: 14000, durMs: 3000, critical: true },
    { stage: 'unpack', startMs: 17000, durMs: 900, critical: true },
    { stage: 'fonts.install', startMs: 17900, durMs: 1100, critical: true },
    { stage: 'raster', startMs: 19000, durMs: 209000, critical: true, note: 'aerender, 1518 frames' },
    { stage: 'encode', startMs: 228000, durMs: 38000, critical: true, output: 'mp4' },
    { stage: 'upload', startMs: 266000, durMs: 2000, critical: true, output: 'mp4' },
    { stage: 'encode', startMs: 268000, durMs: 38000, critical: true, output: 'mxf' },
    { stage: 'upload', startMs: 306000, durMs: 4000, critical: true, output: 'mxf' },
    { stage: 'cleanup', startMs: 310000, durMs: 2000, critical: true },
  ],
  inputs: [
    { ref: 'key:task:inyogo-card-a', kind: 'source', bytes: 210_000_000, cache: 'miss', tier: 'none', ms: 3000, costMs: 3000 },
    { ref: H('d'), kind: 'font', bytes: 96_000, cache: 'miss', tier: 'none', ms: 550, costMs: 550 },
  ],
  detail: 'summary',
};

/** The Backend's in-process PSD painter, one still. */
export const PAINT_STILL_SEGMENT: RenderTraceSegment = {
  v: 1,
  emitter: { name: 'backend-paint', version: '635a50093' },
  wallMs: 2100,
  spans: [
    { stage: 'fetch.source', startMs: 0, durMs: 400, critical: true },
    { stage: 'bind', startMs: 400, durMs: 250, critical: true, cpuMs: 240 },
    { stage: 'decode.image', startMs: 650, durMs: 300, critical: true, cpuMs: 290 },
    { stage: 'raster', startMs: 950, durMs: 700, critical: true, cpuMs: 690 },
    { stage: 'encode', startMs: 1650, durMs: 150, critical: true, cpuMs: 150, output: 'jpg' },
    { stage: 'upload', startMs: 1800, durMs: 300, critical: true, output: 'jpg' },
  ],
  inputs: [
    { ref: 'key:kit:udemo-276', kind: 'kit', bytes: 3_400_000, cache: 'hit', tier: 'mem', ms: 2 },
    { ref: H('e'), kind: 'image', bytes: 820_000, cache: 'miss', tier: 'none', ms: 300, costMs: 300 },
  ],
  detail: 'summary',
};

export const RENDER_TRACE_VECTORS = {
  micro: MICRO_VIDEO_SEGMENT,
  fleet: FARM_VIDEO_SEGMENT,
  paint: PAINT_STILL_SEGMENT,
} as const;
