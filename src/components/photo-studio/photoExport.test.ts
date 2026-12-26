import { afterEach, describe, expect, it, spyOn } from 'bun:test';
import { CreativeOperationError } from '@/lib/library/creativeOperations';
import * as assetUpload from '@/lib/library/uploadMediaAsset';
import * as versionUpload from '@/lib/library/versions';
import * as libraryContext from '@/StudioCanvas/library/libraryContextStore';
import { encodePhoto, savePhotoToLibrary, UnsupportedFormatError } from './photoExport';
import { ASSET, BRAND, photoProject, VERSION } from './photoTestSupport.testing';

const OUTPUT_ASSET = '44444444-4444-4444-8444-444444444444';
const FIRST = '55555555-5555-4555-8555-555555555555';
const SECOND = '66666666-6666-4666-8666-666666666666';

const undo: (() => void)[] = [];
afterEach(() => {
  for (const restore of undo.splice(0)) restore();
});

function fakeCanvas(encodes: (type: string) => string) {
  const painted: string[] = [];
  const globals = globalThis as unknown as Record<string, unknown>;
  const before = { bitmap: globals.createImageBitmap, canvas: globals.OffscreenCanvas };
  undo.push(() => {
    globals.createImageBitmap = before.bitmap;
    globals.OffscreenCanvas = before.canvas;
  });
  globals.createImageBitmap = async () => ({ width: 4, height: 2, close: () => undefined });
  globals.OffscreenCanvas = class {
    getContext() {
      return {
        fillStyle: '',
        fillRect() {
          painted.push(`fill ${this.fillStyle}`);
        },
        drawImage: () => painted.push('photo'),
      };
    }
    async convertToBlob({ type }: { type: string }) {
      return new Blob(['x'], { type: encodes(type) });
    }
  };
  return painted;
}

describe('encodePhoto', () => {
  const png = new Blob(['x'], { type: 'image/png' });

  it('returns the PNG as it was drawn', async () => {
    expect(await encodePhoto(png, 'png')).toBe(png);
  });

  it('puts white under a JPEG, which has no transparency', async () => {
    const painted = fakeCanvas((type) => type);
    expect((await encodePhoto(png, 'jpeg')).type).toBe('image/jpeg');
    expect(painted).toEqual(['fill #ffffff', 'photo']);
  });

  it('leaves a WebP transparent', async () => {
    const painted = fakeCanvas((type) => type);
    expect((await encodePhoto(png, 'webp')).type).toBe('image/webp');
    expect(painted).toEqual(['photo']);
  });

  it('refuses a browser that hands back a PNG instead', async () => {
    fakeCanvas(() => 'image/png');
    expect(encodePhoto(png, 'webp')).rejects.toBeInstanceOf(UnsupportedFormatError);
  });
});

describe('savePhotoToLibrary', () => {
  const input = {
    brandId: BRAND,
    title: 'Hero shot',
    file: new Blob(['x'], { type: 'image/jpeg' }),
    format: 'jpeg' as const,
    document: photoProject().document,
  };
  const previous = {
    assetId: OUTPUT_ASSET,
    versionId: FIRST,
    bucket: 'media-library',
    storagePath: 'brand/v1.jpg',
  };

  function library() {
    const upload = spyOn(assetUpload, 'uploadMediaAsset').mockResolvedValue({
      assetId: OUTPUT_ASSET,
      versionId: FIRST,
      storagePath: 'brand/v1.jpg',
      signedUrl: 'https://example.test/v1',
      thumbnailPath: null,
      previewState: 'ready',
    });
    const version = spyOn(versionUpload, 'uploadNewAssetVersion').mockResolvedValue({
      assetId: OUTPUT_ASSET,
      versionNumber: 2,
      versions: [
        {
          id: SECOND,
          brandId: BRAND,
          assetId: OUTPUT_ASSET,
          versionNumber: 2,
          bucket: 'media-library',
          storagePath: 'brand/v2.jpg',
          fileName: 'Hero shot.jpg',
          mimeType: 'image/jpeg',
          isHead: true,
          createdAt: '2026-12-02T00:00:00Z',
        },
      ],
    });
    const lineage = spyOn(libraryContext, 'recordCanvasLineage').mockResolvedValue(1);
    undo.push(
      () => upload.mockRestore(),
      () => version.mockRestore(),
      () => lineage.mockRestore(),
    );
    return { upload, version, lineage };
  }

  it('files the first export as a new asset, credited to the pinned source version', async () => {
    const { upload, version, lineage } = library();
    expect(await savePhotoToLibrary({ ...input, previous: null })).toEqual(previous);
    expect(upload.mock.calls[0][0].file.name).toBe('Hero shot.jpg');
    expect(version).not.toHaveBeenCalled();
    expect(lineage.mock.calls[0][0]).toMatchObject({
      p_derived_version_id: FIRST,
      p_sources: [{ asset_id: ASSET, version_id: VERSION }],
    });
  });

  it('files the next export as a new version of the same asset', async () => {
    const { upload } = library();
    expect(await savePhotoToLibrary({ ...input, previous })).toEqual({
      assetId: OUTPUT_ASSET,
      versionId: SECOND,
      bucket: 'media-library',
      storagePath: 'brand/v2.jpg',
    });
    expect(upload).not.toHaveBeenCalled();
  });

  it('files a new asset when the earlier export was deleted', async () => {
    const { upload, version } = library();
    version.mockRejectedValue(new CreativeOperationError('Asset not found', 404));
    await savePhotoToLibrary({ ...input, previous });
    expect(upload).toHaveBeenCalledTimes(1);
  });

  it('does not file a second asset when the version upload fails for another reason', async () => {
    const { upload, version } = library();
    version.mockRejectedValue(new CreativeOperationError('Storage is down', 500));
    expect(savePhotoToLibrary({ ...input, previous })).rejects.toThrow('Storage is down');
    expect(upload).not.toHaveBeenCalled();
  });
});
