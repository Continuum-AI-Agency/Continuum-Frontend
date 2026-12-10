import { expect, test } from 'bun:test';
import {
  hyperframesOrderViewSchema,
  hyperframesSceneRenderExecutionSpecSchema,
  hyperframesSceneRenderRequestSchema,
} from './hyperframes-native-jobs';

const brand = '11111111-1111-4111-8111-111111111111';
function spec() {
  const revisionId = '22222222-2222-4222-8222-222222222222';
  return {
    schemaVersion: 'scene_render.hyperframes/1',
    intent: {
      family: 'hyperframes',
      brandId: brand,
      revisionId,
      sceneSha256: 'c'.repeat(64),
      submissionId: crypto.randomUUID(),
      engine: { implementation: 'hyperframes-native/3+resvg-0.48.1', sha256: 'd'.repeat(64) },
      tools: { encoderSha256: 'e'.repeat(64), probeSha256: 'f'.repeat(64) },
      outputs: [
        { file: 'mp4', crf: 18 },
        { file: 'png', frame: 2 },
      ],
    },
    source: {
      family: 'hyperframes',
      assetId: crypto.randomUUID(),
      versionId: crypto.randomUUID(),
      upload: { sha256: 'a'.repeat(64), byteLength: 200, mediaType: 'text/html' },
      entrySha256: 'a'.repeat(64),
      compiler: { compiler: 'fixture/1', browser: 'pinned browser', runtimeSha256: 'b'.repeat(64) },
      scene: {
        schemaVersion: 'hyperframes.scene-ref/1',
        sourceSha256: 'a'.repeat(64),
        entrySha256: 'a'.repeat(64),
        sha256: 'c'.repeat(64),
        compiler: 'fixture/1',
        bucket: 'media-library',
        storagePath: `${brand}/native-ingest/fixture/scene.json`,
        byteLength: 100,
        resources: {
          sha256: '0'.repeat(64),
          bucket: 'media-library',
          storagePath: `${brand}/native-ingest/fixture/resources.json`,
          byteLength: 200,
        },
      },
    },
    revision: {
      templateId: crypto.randomUUID(),
      variantId: crypto.randomUUID(),
      revisionId,
      resolvedEditsSha256: '1'.repeat(64),
    },
    viewport: { width: 32, height: 24 },
    clock: { numerator: 30, denominator: 1, frameCount: 3 },
  };
}
test('native job state freezes revision, source, resources, engine and outputs without signed URLs', () => {
  const input = spec();
  expect(hyperframesSceneRenderExecutionSpecSchema.parse(input)).toEqual(input);
  expect(hyperframesSceneRenderRequestSchema.parse(input.intent)).toEqual(input.intent);
  expect(JSON.stringify(input)).not.toContain('https://');
  const rational = { ...input, clock: { numerator: 60, denominator: 2, frameCount: 3 } };
  expect(hyperframesSceneRenderExecutionSpecSchema.parse(rational).clock).toEqual(rational.clock);
});
test('native job contracts refuse stale source/revision/compiler pins and mutable artifact locations', () => {
  const mutations: ((input: ReturnType<typeof spec>) => void)[] = [
    (input) => {
      input.revision.revisionId = crypto.randomUUID();
    },
    (input) => {
      input.source.scene.sha256 = 'f'.repeat(64);
    },
    (input) => {
      input.source.upload.sha256 = 'f'.repeat(64);
    },
    (input) => {
      input.source.entrySha256 = 'f'.repeat(64);
    },
    (input) => {
      input.source.compiler.compiler = 'old-compiler';
    },
    (input) => {
      input.source.scene.storagePath = `${brand}/ordinary-library/scene.json`;
    },
    (input) => {
      input.source.scene.resources.storagePath = `other-brand/native-ingest/fixture/resources.json`;
    },
    (input) => {
      input.source.scene.storagePath = `${brand}/native-ingest/%2e%2e/scene.json`;
    },
    (input) => {
      input.source.scene.storagePath = 'https://example.com/signed?token=secret';
    },
  ];
  for (const change of mutations) {
    const input = spec();
    change(input);
    expect(hyperframesSceneRenderExecutionSpecSchema.safeParse(input).success).toBe(false);
  }
  const historical = spec();
  Reflect.deleteProperty(historical.source.scene, 'resources');
  expect(hyperframesSceneRenderExecutionSpecSchema.safeParse(historical).success).toBe(false);
});
test('native jobs bound delivery clock, frame sampling and encoder settings before expensive work', () => {
  const invalid = [
    { ...spec(), clock: { numerator: 1, denominator: 1, frameCount: 601 } },
    { ...spec(), clock: { numerator: 30, denominator: 1, frameCount: 1801 } },
    { ...spec(), clock: { numerator: 30, denominator: 1, frameCount: 2 } },
    { ...spec(), viewport: { width: 33, height: 24 } },
    { ...spec(), viewport: { width: 8192, height: 8192 } },
  ];
  for (const input of invalid)
    expect(hyperframesSceneRenderExecutionSpecSchema.safeParse(input).success).toBe(false);
  const duplicate = spec();
  duplicate.intent.outputs = [
    { file: 'mp4', crf: 18 },
    { file: 'mp4', crf: 20 },
  ];
  expect(hyperframesSceneRenderExecutionSpecSchema.safeParse(duplicate).success).toBe(false);
  const extra = { ...spec().intent, fallback: 'ae' };
  expect(hyperframesSceneRenderRequestSchema.safeParse(extra).success).toBe(false);
});

test('public native job history carries output pins only after completed publication', async () => {
  const { hyperframesSceneRenderStatusSchema, hyperframesSceneRenderHistorySchema } = await import(
    './hyperframes-native-jobs'
  );
  const input = spec();
  const job = {
    family: 'hyperframes' as const,
    jobId: crypto.randomUUID(),
    brandId: brand,
    assetId: input.revision.templateId,
    revision: input.revision,
    state: 'completed' as const,
    error: null,
    outputs: [
      {
        file: 'png' as const,
        assetId: crypto.randomUUID(),
        versionId: crypto.randomUUID(),
        sha256: 'a'.repeat(64),
        bytes: 120,
        mimeType: 'image/png' as const,
      },
    ],
  };
  expect(
    hyperframesSceneRenderHistorySchema.parse({ family: 'hyperframes', jobs: [job] }).jobs,
  ).toEqual([job]);
  for (const changed of [
    { ...job, assetId: crypto.randomUUID() },
    { ...job, outputs: [] },
    { ...job, state: 'rendering' },
    { ...job, state: 'failed' },
    { ...job, outputs: [job.outputs[0], job.outputs[0]] },
    { ...job, outputs: [{ ...job.outputs[0], mimeType: 'video/mp4' }] },
  ])
    expect(hyperframesSceneRenderStatusSchema.safeParse(changed).success).toBe(false);
  expect(
    hyperframesSceneRenderStatusSchema.safeParse({ ...job, state: 'rendering', outputs: [] })
      .success,
  ).toBe(true);
  expect(
    hyperframesSceneRenderHistorySchema.safeParse({
      family: 'hyperframes',
      jobs: Array(51).fill(job),
    }).success,
  ).toBe(false);
});

test('source order metadata is separately versioned, bounded, and excludes duplicate memberships or private fields', () => {
  const job = spec();
  const order = {
    schema: 'hyperframes.order-view/1',
    brandId: brand,
    assetId: job.revision.templateId,
    revisionId: job.revision.revisionId,
    sceneSha256: 'c'.repeat(64),
    sourceVersionId: job.source.versionId,
    sourceSceneSha256: 'c'.repeat(64),
    sourceSha256: 'a'.repeat(64),
    groups: [
      {
        parentId: 'root',
        parentTag: 'div',
        children: [
          { nodeId: 'a', tag: 'div' },
          { nodeId: 'b', tag: 'span' },
        ],
      },
    ],
  };
  expect(hyperframesOrderViewSchema.parse(order)).toEqual(order);
  for (const groups of [
    [...order.groups, ...order.groups],
    [
      {
        ...order.groups[0]!,
        children: [
          { nodeId: 'a', tag: 'div' },
          { nodeId: 'a', tag: 'div' },
        ],
      },
    ],
    [
      {
        ...order.groups[0]!,
        children: [
          { nodeId: 'root', tag: 'div' },
          { nodeId: 'a', tag: 'div' },
        ],
      },
    ],
    [{ ...order.groups[0]!, children: [{ nodeId: 'a', tag: 'div' }] }],
    [
      {
        ...order.groups[0]!,
        children: Array.from({ length: 20_001 }, (_, i) => ({ nodeId: String(i), tag: 'div' })),
      },
    ],
  ])
    expect(hyperframesOrderViewSchema.safeParse({ ...order, groups }).success).toBe(false);
  expect(
    hyperframesOrderViewSchema.safeParse({ ...order, storagePath: 'private/source.html' }).success,
  ).toBe(false);
});
