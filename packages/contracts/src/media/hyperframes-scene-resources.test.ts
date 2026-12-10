import { expect, test } from 'bun:test';
import { randomUUID } from 'node:crypto';
import { hyperframesSceneSchema, hyperframesSceneRefSchema } from './hyperframes-native';
import {
  assertHyperframesSceneResources,
  hyperframesSceneResourcesSchema,
} from './hyperframes-scene-resources';
const brand = randomUUID(),
  hash = 'a'.repeat(64),
  resource = {
    sha256: hash,
    byteLength: 4,
    kind: 'script' as const,
    mediaType: 'text/javascript',
    bucket: 'media-library' as const,
    storagePath: `${brand}/native-ingest/fixture/resources/${hash}`,
  };
const scene = hyperframesSceneSchema.parse({
  schema: 'hyperframes.scene/1',
  source: {
    sha256: 'e'.repeat(64),
    documentSha256: 'd'.repeat(64),
    entrypoint: 'index.html',
    parser: 'fixture/1',
    upload: { sha256: 'f'.repeat(64), byteLength: 100, mediaType: 'application/zip' },
  },
  identity: {
    compiler: 'fixture/1',
    browser: 'fixture browser',
    runtimeSha256: hash,
    editsSha256: hash,
  },
  viewport: { width: 32, height: 24 },
  clock: { numerator: 30, denominator: 1, frameCount: 1 },
  fonts: [],
  dependencies: [
    { ...resource, bucket: undefined, storagePath: undefined, source: 'old.js' },
    { ...resource, bucket: undefined, storagePath: undefined, source: 'new.js' },
  ].map(({ bucket: _, storagePath: __, ...item }) => item),
  states: [{ sha256: hash, root: { id: 'root', tag: 'g', attributes: {}, children: [] } }],
  frames: [0],
  capabilities: [],
  diagnostics: [],
});
const ref = hyperframesSceneRefSchema.parse({
  schemaVersion: 'hyperframes.scene-ref/1',
  sourceSha256: scene.source.upload!.sha256,
  entrySha256: scene.source.sha256,
  sha256: 'b'.repeat(64),
  compiler: 'fixture/1',
  bucket: 'media-library',
  storagePath: `${brand}/native-ingest/fixture/scene.json`,
  byteLength: 200,
  resources: {
    sha256: 'c'.repeat(64),
    bucket: 'media-library',
    storagePath: `${brand}/native-ingest/fixture/manifest.json`,
    byteLength: 100,
  },
});
const manifest = hyperframesSceneResourcesSchema.parse({
  schema: 'hyperframes.scene-resources/1',
  sourceSha256: ref.sourceSha256,
  sceneSha256: ref.sha256,
  resources: [resource],
});
test('scene resources preserve URL aliases while retaining one private object per hash', () => {
  expect(() => assertHyperframesSceneResources(scene, ref, manifest, brand)).not.toThrow();
  expect(manifest.resources).toHaveLength(1);
  expect(scene.dependencies).toHaveLength(2);
});
test('resource metadata refuses missing, duplicate, corrupt, cross-brand and stale pins', () => {
  for (const changed of [
    { ...manifest, resources: [] },
    { ...manifest, resources: [resource, resource] },
    { ...manifest, sceneSha256: hash },
    { ...manifest, resources: [{ ...resource, byteLength: 5 }] },
    { ...manifest, resources: [{ ...resource, storagePath: `${randomUUID()}/resources/${hash}` }] },
    { ...manifest, resources: [{ ...resource, storagePath: `${brand}/../other/file` }] },
  ])
    expect(() => assertHyperframesSceneResources(scene, ref, changed, brand)).toThrow();
  expect(() =>
    assertHyperframesSceneResources(
      scene,
      ref,
      {
        ...manifest,
        resources: [{ ...resource, storagePath: `${brand}/ordinary-library/logo.png` }],
      },
      brand,
    ),
  ).toThrow();
  for (const storagePath of [
    `${brand}/native-ingest/%2e%2e/mutable.json`,
    `${brand}/native-ingest/\\..\\mutable.json`,
  ])
    expect(() =>
      assertHyperframesSceneResources(
        scene,
        ref,
        { ...manifest, resources: [{ ...resource, storagePath }] },
        brand,
      ),
    ).toThrow();
  const conflicted = structuredClone(scene);
  conflicted.dependencies[0]!.mediaType = 'application/json';
  expect(() => assertHyperframesSceneResources(conflicted, ref, manifest, brand)).toThrow(
    'conflicting',
  );
  expect(() =>
    assertHyperframesSceneResources(scene, { ...ref, resources: undefined }, manifest, brand),
  ).toThrow('provenance');
});
test('resource metadata checks per-object, aggregate and count budgets', () => {
  expect(
    hyperframesSceneResourcesSchema.safeParse({
      ...manifest,
      resources: [{ ...resource, byteLength: (18 << 20) + 1 }],
    }).success,
  ).toBe(false);
  expect(
    hyperframesSceneResourcesSchema.safeParse({
      ...manifest,
      resources: Array.from({ length: 4 }, (_, index) => ({
        ...resource,
        sha256: String(index).repeat(64),
        byteLength: 18 << 20,
      })),
    }).success,
  ).toBe(false);
  expect(
    hyperframesSceneResourcesSchema.safeParse({
      ...manifest,
      resources: Array(1001).fill(resource),
    }).success,
  ).toBe(false);
});
