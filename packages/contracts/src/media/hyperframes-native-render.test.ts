import { expect, test } from 'bun:test';
import { microRenderRequestSchema } from '../ai-studio/micro-render';
import {
  HYPERFRAMES_RENDER_SCHEMA,
  hyperframesNativeRenderRequestSchema,
  hyperframesNativeRenderResultSchema,
  verifyHyperframesNativeRenderResult,
} from './hyperframes-native-render';

const uuid = '11111111-1111-4111-8111-111111111111',
  hash = 'a'.repeat(64);
const request = () => ({
  schema: HYPERFRAMES_RENDER_SCHEMA,
  job: uuid,
  attempt: uuid,
  source: {
    family: 'hyperframes',
    assetId: uuid,
    versionId: uuid,
    upload: { sha256: hash, byteLength: 128, mediaType: 'text/html' },
    entrySha256: hash,
    scene: { url: 'https://storage.example/scene?token=fixture', sha256: hash, byteLength: 1024 },
    compiler: { compiler: 'fixture-compiler', browser: 'fixture-browser', runtimeSha256: hash },
  },
  revision: { templateId: uuid, variantId: uuid, revisionId: uuid, resolvedEditsSha256: hash },
  engine: { implementation: 'fixture-engine', sha256: hash },
  tools: { encoderSha256: hash, probeSha256: hash },
  viewport: { width: 32, height: 24 },
  clock: { numerator: 30, denominator: 1, frameCount: 3 },
  resources: [],
  outputs: [
    {
      file: 'mp4',
      crf: 18,
      upload: { url: 'https://storage.example/out.mp4?token=fixture', contentType: 'video/mp4' },
    },
  ],
});

test('native render pins source, scene, revision and engine without AE catalog or layer bindings', () => {
  const native = request();
  expect(hyperframesNativeRenderRequestSchema.parse(native)).toEqual(native);
  for (const extra of [{ comp: 'AE comp' }, { bindings: [] }, { renderTemplateId: 1 }])
    expect(hyperframesNativeRenderRequestSchema.safeParse({ ...native, ...extra }).success).toBe(
      false,
    );
  expect(microRenderRequestSchema.safeParse(native).success).toBe(false);
  expect(
    microRenderRequestSchema.safeParse({
      schema: 'micro-render/forge-render/1',
      job: uuid,
      source: {
        url: 'https://storage.example/a.aep',
        sha256: null,
        family: 'after_effects',
        filename: 'a.aep',
        cacheKey: 'a',
      },
      comp: 'Main',
      bindings: [],
      outputs: [
        {
          file: 'png',
          upload: { url: 'https://storage.example/out.png', contentType: 'image/png' },
        },
      ],
    }).success,
  ).toBe(true);
});

test('native delivery rejects unpinned, repeated, oversized and ambiguous inputs', () => {
  const native = request();
  for (const mutate of [
    (r: any) => {
      delete r.revision.revisionId;
    },
    (r: any) => {
      r.source.upload.sha256 = 'not-a-hash';
    },
    (r: any) => {
      r.source.scene.url = 'http://storage.example/scene';
    },
    (r: any) => {
      r.source.scene.url = 'https://user:password@storage.example/scene';
    },
    (r: any) => {
      r.source.scene.url = 'https://storage.example/scene#ambiguous';
    },
    (r: any) => {
      r.outputs.push(r.outputs[0]);
    },
    (r: any) => {
      r.outputs.push({
        file: 'png',
        frame: 0,
        upload: {
          url: 'https://STORAGE.example:443/out.mp4?differentToken=fixture',
          contentType: 'image/png',
        },
      });
    },
    (r: any) => {
      r.outputs = [
        {
          file: 'png',
          frame: 3,
          upload: { url: 'https://storage.example/out.png', contentType: 'image/png' },
        },
      ];
    },
    (r: any) => {
      r.viewport.width = 33;
    },
    (r: any) => {
      r.clock = { numerator: 1, denominator: 10000, frameCount: 2 };
    },
    (r: any) => {
      r.resources = Array.from({ length: 2 }, () => ({
        sha256: hash,
        byteLength: 1,
        kind: 'script',
        mediaType: 'text/javascript',
        url: 'https://storage.example/script',
      }));
    },
    (r: any) => {
      r.resources = [
        {
          sha256: hash,
          byteLength: (64 << 20) + 1,
          kind: 'image',
          mediaType: 'image/png',
          url: 'https://storage.example/image',
        },
      ];
    },
  ]) {
    const value = structuredClone(native);
    mutate(value);
    expect(hyperframesNativeRenderRequestSchema.safeParse(value).success).toBe(false);
  }
});

const result = () => {
  const r = request();
  return {
    schema: 'micro-render/hyperframes-result/1',
    job: r.job,
    attempt: r.attempt,
    source: {
      assetId: r.source.assetId,
      versionId: r.source.versionId,
      upload: r.source.upload,
      entrySha256: r.source.entrySha256,
      sceneSha256: r.source.scene.sha256,
      compiler: r.source.compiler,
    },
    revision: r.revision,
    engine: r.engine,
    clock: r.clock,
    viewport: r.viewport,
    outputs: [
      {
        file: 'mp4',
        profile: 'web-h264',
        bytes: 1024,
        sha256: hash,
        uploaded: true,
        video: {
          frames: 3,
          rate: { num: 30, den: 1 },
          timeBase: { num: 1, den: 15360 },
          firstPts: 0,
          lastPts: 1024,
          durationSeconds: '1/10',
          ptsSha256: new Bun.CryptoHasher('sha256').update('0\n1\n2\n').digest('hex'),
          fieldOrder: 'progressive',
          decodeClean: true,
        },
        audio: null,
        still: null,
        containerDurationSeconds: '0.100000',
      },
    ],
    validation: 'passed',
    encoder: { name: 'ffmpeg', version: 'fixture', sha256: hash },
    probe: { name: 'ffprobe', version: 'fixture', sha256: hash },
    renderMs: 1,
    encodeMs: 2,
    validateMs: 1,
    uploadMs: 1,
  };
};

test('native result validation pins identity, lease, toolchain and the entire delivery clock', async () => {
  expect(await verifyHyperframesNativeRenderResult(request(), result())).toEqual(result());
  for (const mutate of [
    (r: any) => {
      r.job = '22222222-2222-4222-8222-222222222222';
    },
    (r: any) => {
      r.attempt = '22222222-2222-4222-8222-222222222222';
    },
    (r: any) => {
      r.source.versionId = '22222222-2222-4222-8222-222222222222';
    },
    (r: any) => {
      r.source.upload.byteLength++;
    },
    (r: any) => {
      r.source.compiler.runtimeSha256 = 'b'.repeat(64);
    },
    (r: any) => {
      r.source.sceneSha256 = 'b'.repeat(64);
    },
    (r: any) => {
      r.revision.resolvedEditsSha256 = 'b'.repeat(64);
    },
    (r: any) => {
      r.engine.sha256 = 'b'.repeat(64);
    },
    (r: any) => {
      r.clock.frameCount++;
    },
    (r: any) => {
      r.viewport.width++;
    },
    (r: any) => {
      r.encoder.sha256 = 'b'.repeat(64);
    },
    (r: any) => {
      r.probe.sha256 = 'b'.repeat(64);
    },
    (r: any) => {
      r.outputs[0].uploaded = false;
    },
    (r: any) => {
      r.outputs.push(r.outputs[0]);
    },
    (r: any) => {
      r.outputs[0].file = 'mxf';
    },
    (r: any) => {
      r.outputs[0].video.frames++;
    },
    (r: any) => {
      r.outputs[0].video.rate.num = 25;
    },
    (r: any) => {
      r.outputs[0].video.firstPts = 1;
    },
    (r: any) => {
      r.outputs[0].video.lastPts--;
    },
    (r: any) => {
      r.outputs[0].video.timeBase.den++;
    },
    (r: any) => {
      r.outputs[0].video.durationSeconds = '1/11';
    },
    (r: any) => {
      r.outputs[0].video.ptsSha256 = 'b'.repeat(64);
    },
    (r: any) => {
      r.outputs[0].video.fieldOrder = 'tff';
    },
    (r: any) => {
      r.outputs[0].video.decodeClean = false;
    },
    (r: any) => {
      r.outputs[0].profile = null;
    },
    (r: any) => {
      r.outputs[0].video = null;
    },
  ]) {
    const changed = structuredClone(result());
    mutate(changed);
    expect(
      await verifyHyperframesNativeRenderResult(request(), changed).then(
        () => false,
        () => true,
      ),
    ).toBe(true);
  }
  const equivalent = result();
  equivalent.outputs[0]!.video!.rate = { num: 60, den: 2 };
  equivalent.outputs[0]!.video!.durationSeconds = '3/30';
  expect(await verifyHyperframesNativeRenderResult(request(), equivalent)).toEqual(equivalent);
});

test('native PNG result proves the requested frame and dimensions and rejects unrequested output', async () => {
  const r: any = request();
  r.outputs = [
    {
      file: 'png',
      frame: 1,
      upload: { url: 'https://storage.example/out.png', contentType: 'image/png' },
    },
  ];
  const png: any = result();
  png.outputs = [
    {
      file: 'png',
      profile: null,
      bytes: 100,
      sha256: hash,
      uploaded: true,
      video: null,
      audio: null,
      containerDurationSeconds: null,
      still: { frame: 1, width: 32, height: 24, rgbaSha256: hash, decodeClean: true },
    },
  ];
  expect(await verifyHyperframesNativeRenderResult(r, png)).toEqual(png);
  for (const key of ['frame', 'width', 'height']) {
    const changed = structuredClone(png);
    changed.outputs[0].still[key]++;
    expect(
      await verifyHyperframesNativeRenderResult(r, changed).then(
        () => false,
        () => true,
      ),
    ).toBe(true);
  }
  expect(
    await verifyHyperframesNativeRenderResult(request(), png).then(
      () => false,
      () => true,
    ),
  ).toBe(true);
  png.outputs[0].still = null;
  expect(hyperframesNativeRenderResultSchema.safeParse(png).success).toBe(false);
});
