import { describe, expect, test } from 'bun:test';
import {
  cadApplySchema,
  cadPartRecipeSchema,
  cadQuerySchema,
  cadSceneRenderResultSchema,
  cadUploadBeginSchema,
} from './cad';

const uuid = '11111111-1111-4111-8111-111111111111';
const file = (path: string, dependencies: string[] = []) => ({
  path,
  dependencies,
  sizeBytes: 1,
  sha256: 'a'.repeat(64),
});
const upload = (files = [file('root.stl')]) => ({
  brandId: uuid,
  requestId: uuid,
  root: 'root.stl',
  files,
});

describe('CAD package trust boundary', () => {
  test('CAD render results require worker/builder identity and finite recorded normalization', () => {
    const execution = {
      workerRevision: null,
      workerBinarySha256: 'a'.repeat(64),
      builderSha256: 'b'.repeat(64),
      renderOrigin: [1, 2, 3],
      renderScale: 0.1,
    };
    const result = {
      output: {
        contentType: 'image/png',
        bytes: 100,
        width: 1920,
        height: 1080,
        frames: 1,
        durationSec: null,
      },
      blenderVersion: '4.0.2',
      timings: { render: 10 },
      warnings: [],
      cadExecution: execution,
    };
    expect(cadSceneRenderResultSchema.safeParse(result).success).toBe(true);
    const { cadExecution: _, ...legacy } = result;
    expect(cadSceneRenderResultSchema.safeParse(legacy).success).toBe(false);
    for (const invalid of [
      { ...execution, renderScale: 0 },
      { ...execution, renderScale: Infinity },
      { ...execution, renderOrigin: [0, NaN, 0] },
      { ...execution, workerBinarySha256: 'unknown' },
    ])
      expect(
        cadSceneRenderResultSchema.safeParse({ ...result, cadExecution: invalid }).success,
      ).toBe(false);
  });
  test('owned recipes require bounded dimensions, stable unique IDs and declared parameters', () => {
    const recipe = {
      kind: 'continuum-cad-part',
      schemaVersion: 1,
      units: 'mm',
      parameters: [{ name: 'width', value: 2, min: 1, max: 10 }],
      features: [{ id: 'body', kind: 'box', width: { parameter: 'width' }, depth: 3, height: 4 }],
    };
    expect(cadPartRecipeSchema.safeParse(recipe).success).toBe(true);
    for (const invalid of [
      { ...recipe, units: 'unknown' },
      { ...recipe, features: [recipe.features[0], recipe.features[0]] },
      { ...recipe, parameters: [] },
      { ...recipe, parameters: [{ name: 'width', value: 20, min: 1, max: 10 }] },
      { ...recipe, features: [{ ...recipe.features[0], width: { expression: 'width+1' } }] },
      {
        ...recipe,
        features: [{ id: 'shaft', kind: 'cylinder', radius: 2, height: 3, axis: [0, 0, 0] }],
      },
      {
        ...recipe,
        features: [
          {
            id: 'plate',
            kind: 'polygon_extrude',
            profile: [
              [0, 0, 0],
              [1, 0, 1],
              [0, 1, 0],
            ],
            height: 2,
          },
        ],
      },
    ])
      expect(cadPartRecipeSchema.safeParse(invalid).success).toBe(false);
  });
  test('query selectors require the identifiers used to authorize and locate results', () => {
    expect(cadQuerySchema.safeParse({ action: 'capabilities' }).success).toBe(true);
    for (const action of ['asset', 'entities', 'revision', 'job', 'artifact'])
      expect(cadQuerySchema.safeParse({ action }).success).toBe(false);
    expect(cadQuerySchema.safeParse({ action: 'job', jobId: uuid }).success).toBe(true);
    expect(cadQuerySchema.safeParse({ action: 'asset', assetId: uuid }).success).toBe(true);
  });
  test('accepts declared dependency graph', () => {
    expect(
      cadUploadBeginSchema.parse(
        upload([file('root.stl', ['parts/mesh.stl']), file('parts/mesh.stl')]),
      ).files,
    ).toHaveLength(2);
  });
  test('refuses traversal, absolute, drive, controls and duplicate paths', () => {
    for (const path of [
      '../root.stl',
      '/root.stl',
      'C:/root.stl',
      'parts\\mesh.stl',
      'a/./b',
      'a//b',
      'a\nb',
      'a:b',
    ]) {
      expect(
        cadUploadBeginSchema.safeParse({ ...upload(), root: path, files: [file(path)] }).success,
      ).toBe(false);
    }
    expect(
      cadUploadBeginSchema.safeParse(upload([file('root.stl'), file('root.stl')])).success,
    ).toBe(false);
  });
  test('refuses missing, duplicate and cyclic dependencies', () => {
    for (const files of [
      [file('root.stl', ['missing'])],
      [file('root.stl', ['root.stl'])],
      [file('root.stl', ['part']), file('part', ['root.stl'])],
      [file('root.stl', ['part', 'part']), file('part')],
    ]) {
      expect(cadUploadBeginSchema.safeParse(upload(files)).success).toBe(false);
    }
  });
  test('requires root, byte bounds and finite affine invertible matrices', () => {
    expect(cadUploadBeginSchema.safeParse(upload([file('other')])).success).toBe(false);
    expect(
      cadUploadBeginSchema.safeParse(
        upload([{ ...file('root.stl'), sizeBytes: 64 * 1024 * 1024 + 1 }]),
      ).success,
    ).toBe(false);
    const request = {
      brandId: uuid,
      assetId: uuid,
      requestId: uuid,
      baseRevision: 'b'.repeat(64),
      operations: [
        {
          kind: 'transform',
          meshes: ['mesh:0'],
          matrix: [
            [1, 0, 0, 0],
            [0, 1, 0, 0],
            [0, 0, 1, 0],
            [0, 0, 0, 1],
          ],
        },
      ],
    };
    expect(cadApplySchema.safeParse(request).success).toBe(true);
    for (const matrix of [
      [
        [0, 0, 0, 0],
        [0, 1, 0, 0],
        [0, 0, 1, 0],
        [0, 0, 0, 1],
      ],
      [
        [1, 0, 0, 0],
        [0, 1, 0, 0],
        [0, 0, 1, 0],
        [1, 0, 0, 1],
      ],
      [
        [Infinity, 0, 0, 0],
        [0, 1, 0, 0],
        [0, 0, 1, 0],
        [0, 0, 0, 1],
      ],
    ]) {
      expect(
        cadApplySchema.safeParse({ ...request, operations: [{ ...request.operations[0], matrix }] })
          .success,
      ).toBe(false);
    }
  });
});
