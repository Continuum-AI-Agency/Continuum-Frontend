import { describe, expect, test } from 'bun:test';
import {
  createJobExportRequestSchema,
  createVersionExportRequestSchema,
  exportRoleOf,
  forgeExportRequestSchema,
  forgeExportResultSchema,
  internalExportRequestSchema,
  presetIdOfRole,
  provenanceSidecarSchema,
} from './delivery';
import { MICRO_RENDER_SCHEMA, microRenderResultSchema } from './micro-render';

const BRAND = '11111111-1111-4111-8111-111111111111';
const FILE = '22222222-2222-4222-8222-222222222222';
const JOB = '33333333-3333-4333-8333-333333333333';
const HASH = 'a'.repeat(64);
const frames = { count: 300, algo: 'sha256-rgba8', root: 'b'.repeat(64) } as const;
const tool = { name: 'ffmpeg', version: '7.0.2', sha256: 'c'.repeat(64) };

const renderRequest = {
  schema: MICRO_RENDER_SCHEMA,
  job: JOB,
  source: {
    url: 'https://db.invalid/source.aep',
    sha256: null,
    family: 'after_effects',
    filename: 'source.aep',
    cacheKey: 'v1',
  },
  comp: 'RENDER 16x9',
  bindings: [],
  fonts: [],
  encode: {},
} as const;

describe('export roles', () => {
  test('a preset is its id with - as _, a custom spec the first 32 hex of its hash', () => {
    expect(exportRoleOf('prores-422-hq', HASH)).toBe('master_prores_422_hq');
    expect(exportRoleOf(null, HASH)).toBe(`master_x${'a'.repeat(32)}`);
    expect(presetIdOfRole('master_dnxhr_hqx_mxf_4ch')).toBe('dnxhr-hqx-mxf-4ch');
    expect(presetIdOfRole(`master_x${'a'.repeat(32)}`)).toBeNull();
  });
});

describe('export requests', () => {
  test('exactly one of presetId and spec', () => {
    const base = { brandId: BRAND, outputId: 'file-1' };
    expect(createJobExportRequestSchema.safeParse({ ...base, presetId: 'png' }).success).toBe(true);
    expect(
      createJobExportRequestSchema.safeParse({ ...base, spec: { container: 'mov' } }).success,
    ).toBe(true);
    expect(createJobExportRequestSchema.safeParse(base).success).toBe(false);
    expect(
      createJobExportRequestSchema.safeParse({
        ...base,
        presetId: 'png',
        spec: { container: 'png' },
      }).success,
    ).toBe(false);
    expect(createVersionExportRequestSchema.safeParse({ brandId: BRAND }).success).toBe(false);
  });

  test('the internal mirror takes a job output or a version', () => {
    expect(
      internalExportRequestSchema.safeParse({
        brandId: BRAND,
        jobId: JOB,
        outputId: 'f',
        presetId: 'png',
      }).success,
    ).toBe(true);
    expect(
      internalExportRequestSchema.safeParse({
        brandId: BRAND,
        assetId: FILE,
        assetVersionId: JOB,
        presetId: 'png',
      }).success,
    ).toBe(true);
    expect(
      internalExportRequestSchema.safeParse({
        brandId: BRAND,
        taskUid: 'T-1',
        outputId: 'f',
        presetId: 'png',
      }).success,
    ).toBe(true);
    expect(
      internalExportRequestSchema.safeParse({ brandId: BRAND, jobId: JOB, presetId: 'png' })
        .success,
    ).toBe(false);
  });
});

describe('micro-render export wire', () => {
  const upload = { url: 'https://db.invalid/upload', contentType: 'video/quicktime' };
  test('a render source is the job request without outputs', () => {
    const request = {
      schema: 'micro-render/forge-export/1',
      file: FILE,
      spec: { container: 'mov', video: { codec: 'prores' } },
      source: { render: { request: renderRequest, frames } },
      upload,
      tags: { template: '529' },
    };
    expect(forgeExportRequestSchema.safeParse(request).success).toBe(true);
    const withOutputs = {
      ...request,
      source: { render: { request: { ...renderRequest, outputs: [] }, frames: null } },
    };
    expect(forgeExportRequestSchema.safeParse(withOutputs).success).toBe(false);
  });

  test('a file source, and tags keyed [a-z0-9_]', () => {
    const request = {
      schema: 'micro-render/forge-export/1',
      file: FILE,
      spec: { container: 'wav' },
      source: { file: { url: 'https://db.invalid/a.mp4', sha256: null, filename: 'a.mp4' } },
      upload,
    };
    expect(forgeExportRequestSchema.safeParse(request).success).toBe(true);
    expect(
      forgeExportRequestSchema.safeParse({ ...request, tags: { 'Bad-Key': 'x' } }).success,
    ).toBe(false);
  });

  test('a 200 reads, and the render result carries an optional frame manifest', () => {
    const result = {
      file: FILE,
      bytes: 10,
      sha256: HASH,
      uploaded: true,
      ext: 'mov',
      mime: 'video/quicktime',
      hash: HASH,
      generation: 'first',
      frames,
      probe: { container: 'mov,mp4', durationSeconds: '10.010', video: null, audio: [] },
      loudness: null,
      encoder: tool,
      prober: tool,
      renderMs: 1,
      encodeMs: 1,
    };
    expect(forgeExportResultSchema.safeParse(result).success).toBe(true);
    // A silent programme (a comp without sound): ebur128's true peak is -inf, answered as null.
    const silent = { ...result, loudness: { i: -70, tp: null, lra: 0 } };
    expect(forgeExportResultSchema.safeParse(silent).success).toBe(true);
    const render = {
      timeline: null,
      outputs: [],
      validation: 'passed',
      encoder: tool,
      probe: tool,
      renderMs: 0,
      encodeMs: 0,
    };
    expect(microRenderResultSchema.shape.frames.safeParse(frames).success).toBe(true);
    expect(microRenderResultSchema.shape.frames.safeParse(undefined).success).toBe(true);
    expect(
      microRenderResultSchema.safeParse({ ...render, frames: { ...frames, algo: 'xxh3' } })
        .success,
    ).toBe(false);
  });
});

test('the sidecar', () => {
  const sidecar = {
    schema: 'continuum.provenance/1',
    file: {
      id: FILE,
      fileName: 'Card-prores-422-hq.mov',
      sha256: HASH,
      bytes: 10,
      mime: 'video/quicktime',
      generation: 'first',
      spec: { container: 'mov' },
      specHash: HASH,
      presetId: 'prores-422-hq',
    },
    source: {
      assetId: FILE,
      assetVersionId: JOB,
      versionNumber: 1,
      fileName: 'Card.mp4',
      sha256: null,
    },
    template: null,
    render: null,
    renderer: { name: 'micro-render', version: null },
    encoder: tool,
    prober: tool,
    issuedAt: '2026-12-17T00:00:00.000Z',
  };
  expect(provenanceSidecarSchema.safeParse(sidecar).success).toBe(true);
  expect(provenanceSidecarSchema.safeParse({ ...sidecar, extra: 1 }).success).toBe(false);
});
