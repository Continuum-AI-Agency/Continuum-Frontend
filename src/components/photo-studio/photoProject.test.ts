import { describe, expect, it } from 'bun:test';
import type { LayerEditorLayer } from '@/StudioCanvas/types';
import {
  frameForPhoto,
  parsePhotoProject,
  pinLayers,
  sameContent,
  updatedPhotoWorkflow,
} from './photoProject';
import { ASSET, PATH, photoProject, photoRow, VERSION } from './photoTestSupport.testing';

const OUTPUT = {
  assetId: '44444444-4444-4444-8444-444444444444',
  versionId: '55555555-5555-4555-8555-555555555555',
  bucket: 'media-library',
  storagePath: 'brand/out.png',
};

describe('frameForPhoto', () => {
  it('keeps the size of a photo that fits', () => {
    expect(frameForPhoto(1200, 800)).toEqual({ width: 1200, height: 800 });
  });

  it('scales an oversized photo down without changing its shape', () => {
    expect(frameForPhoto(8192, 4096)).toEqual({ width: 4096, height: 2048 });
  });
});

describe('parsePhotoProject', () => {
  it('opens a new project as one layer pinned to the exact version', () => {
    const { document, source, output } = photoProject();
    expect(document.layers).toHaveLength(1);
    expect(document.layers[0]).toMatchObject({
      sourceAssetId: ASSET,
      sourceVersionId: VERSION,
      sourceBucket: 'media-library',
      sourceStoragePath: PATH,
    });
    expect(source).toEqual({ assetId: ASSET, versionId: VERSION });
    expect(output).toBeNull();
  });

  it('refuses an ordinary Canvas workflow', () => {
    expect(parsePhotoProject(photoRow({ metadata: {} }))).toBeNull();
  });

  it('refuses a row that gained a second node', () => {
    const { nodes } = photoRow();
    expect(parsePhotoProject(photoRow({ nodes: [...nodes, ...nodes] }))).toBeNull();
  });
});

describe('updatedPhotoWorkflow', () => {
  it('keeps layer settings this file does not know about', () => {
    const { document } = photoProject();
    const layer = { ...document.layers[0], futureSetting: { amount: 3 } } as LayerEditorLayer;
    const row = photoRow(
      updatedPhotoWorkflow(photoRow(), { document: { ...document, layers: [layer] } }),
    );
    expect(parsePhotoProject(row)?.document.layers[0]).toMatchObject({
      futureSetting: { amount: 3 },
    });
  });

  it('removes the background when it was cleared', () => {
    const { document } = photoProject();
    const filled = photoRow(
      updatedPhotoWorkflow(photoRow(), { document: { ...document, background: '#112233' } }),
    );
    expect(parsePhotoProject(filled)?.document.background).toBe('#112233');
    const cleared = photoRow(updatedPhotoWorkflow(filled, { document }));
    expect(parsePhotoProject(cleared)?.document.background).toBeUndefined();
  });

  it('records the Library output without touching the document', () => {
    const row = photoRow(updatedPhotoWorkflow(photoRow(), { output: OUTPUT }));
    const project = parsePhotoProject(row);
    expect(project?.output).toEqual(OUTPUT);
    expect(project?.document).toEqual(photoProject().document);
    expect(row.metadata.photoProject).toMatchObject({
      sourceAssetId: ASSET,
      outputAssetId: OUTPUT.assetId,
    });
  });
});

describe('pinLayers', () => {
  const stored = { id: VERSION, assetId: ASSET, bucket: 'media-library', storagePath: PATH };
  const [layer] = photoProject().document.layers;

  it('finds the version of a layer the Library picker placed without one', () => {
    const { layers, missing } = pinLayers([{ ...layer, sourceVersionId: undefined }], [stored]);
    expect(missing).toEqual([]);
    expect(layers[0].sourceVersionId).toBe(VERSION);
  });

  it('keeps the oldest version when a rollback lists the same file again', () => {
    const again = { ...stored, id: '99999999-9999-4999-8999-999999999999' };
    const { layers } = pinLayers([{ ...layer, sourceVersionId: undefined }], [stored, again]);
    expect(layers[0].sourceVersionId).toBe(VERSION);
  });

  it('names a layer whose version does not match its file', () => {
    const { missing } = pinLayers([layer], [{ ...stored, storagePath: 'elsewhere.png' }]);
    expect(missing).toEqual(['hero']);
  });

  it('names a layer with no Library asset behind it', () => {
    expect(pinLayers([{ ...layer, sourceAssetId: undefined }], [stored]).missing).toEqual(['hero']);
  });
});

describe('sameContent', () => {
  it('ignores key order and absent keys, not values', () => {
    expect(
      sameContent({ a: 1, b: { c: 2, d: 3 } }, { b: { d: 3, c: 2 }, a: 1, e: undefined }),
    ).toBe(true);
    expect(sameContent({ a: 1 }, { a: 2 })).toBe(false);
  });
});
