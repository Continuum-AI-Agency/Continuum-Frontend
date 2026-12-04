import { describe, expect, it } from 'bun:test';
import { resolvePublishFormat } from '../organic/publish-body';
import { resolvePlacement } from '../organic/publish-plan';
import type { MediaAsset } from './asset';
import {
  type CreativeRef,
  creativeRefFromAsset,
  creativeRefSchema,
  findMultiVideoSelectionError,
  publishFormatForAssetKinds,
  reconcileFormatWithAssetKinds,
  shapeUserSuppliedMedia,
} from './attach';

function imageRef(overrides: Partial<CreativeRef> = {}): CreativeRef {
  return {
    assetId: 'asset-img',
    bucket: 'brand-profile-assets',
    storagePath: 'library/img.png',
    kind: 'image',
    mimeType: 'image/png',
    signedUrl: 'https://signed.example/img.png',
    ...overrides,
  };
}

function videoRef(overrides: Partial<CreativeRef> = {}): CreativeRef {
  return {
    assetId: 'asset-vid',
    bucket: 'brand-profile-assets',
    storagePath: 'library/clip.mp4',
    kind: 'video',
    mimeType: 'video/mp4',
    signedUrl: 'https://signed.example/clip.mp4',
    durationSec: 12,
    ...overrides,
  };
}

describe('creativeRefSchema — poster at the boundary', () => {
  it('accepts thumbnailUrl (the schema is .strict(), so it must be declared)', () => {
    const parsed = creativeRefSchema.safeParse({
      ...videoRef(),
      thumbnailUrl: 'https://signed.example/clip-poster.jpg',
    });
    expect(parsed.success).toBe(true);
    if (parsed.success) {
      expect(parsed.data.thumbnailUrl).toBe('https://signed.example/clip-poster.jpg');
    }
  });

  it('still rejects an undeclared key', () => {
    const parsed = creativeRefSchema.safeParse({ ...videoRef(), posterUrl: 'https://x/y.jpg' });
    expect(parsed.success).toBe(false);
  });

  it('carries a library asset thumbnail through creativeRefFromAsset', () => {
    const asset = {
      id: 'asset-vid',
      bucket: 'brand-profile-assets',
      storagePath: 'library/clip.mp4',
      kind: 'video',
      mimeType: 'video/mp4',
      signedUrl: 'https://signed.example/clip.mp4',
      thumbnailUrl: 'https://signed.example/clip-poster.jpg',
      durationMs: 12_000,
    } as unknown as MediaAsset;

    const ref = creativeRefFromAsset(asset);
    expect(ref.thumbnailUrl).toBe('https://signed.example/clip-poster.jpg');
    expect(ref.durationSec).toBe(12);
  });

  it('leaves thumbnailUrl undefined when the asset has none', () => {
    const asset = {
      id: 'asset-img',
      bucket: 'brand-profile-assets',
      storagePath: 'library/img.png',
      kind: 'image',
      mimeType: 'image/png',
      signedUrl: 'https://signed.example/img.png',
      thumbnailUrl: null,
    } as unknown as MediaAsset;

    expect(creativeRefFromAsset(asset).thumbnailUrl).toBeUndefined();
  });
});

describe('findMultiVideoSelectionError', () => {
  it('reports two videos rather than letting them be truncated', () => {
    expect(findMultiVideoSelectionError([videoRef(), videoRef({ assetId: 'asset-vid-2' })])).toBe(
      'Only one video per post',
    );
  });

  it('allows multiple videos only when the caller explicitly targets a carousel', () => {
    const twoVideos = [videoRef(), videoRef({ assetId: 'asset-vid-2' })];
    expect(findMultiVideoSelectionError(twoVideos, 'CAROUSEL')).toBeNull();
    expect(findMultiVideoSelectionError(twoVideos, 'REEL')).toBe('Only one video per post');
    expect(findMultiVideoSelectionError(twoVideos)).toBe('Only one video per post');
  });

  it('allows a single video, and any number of images', () => {
    expect(findMultiVideoSelectionError([videoRef()])).toBeNull();
    expect(
      findMultiVideoSelectionError([
        imageRef(),
        imageRef({ assetId: 'i2' }),
        imageRef({ assetId: 'i3' }),
      ]),
    ).toBeNull();
  });
});

describe('shapeUserSuppliedMedia — video', () => {
  it('fills the reel slot and carries the poster into it', () => {
    const { mediaSuggestionPatch, publishingAssets } = shapeUserSuppliedMedia([
      videoRef({ thumbnailUrl: 'https://signed.example/clip-poster.jpg' }),
    ]);

    expect(publishingAssets).toHaveLength(1);
    expect(publishingAssets[0].kind).toBe('video');
    expect(publishingAssets[0].storageUrl).toBe('https://signed.example/clip.mp4');
    expect(mediaSuggestionPatch.kind).toBe('reel');
    expect(mediaSuggestionPatch.mediaStatus).toBe('user_supplied');
    expect(mediaSuggestionPatch.reel?.signedUrl).toBe('https://signed.example/clip.mp4');
    expect(mediaSuggestionPatch.reel?.url).toBe('library/clip.mp4');
    expect(mediaSuggestionPatch.reel?.thumbnailUrl).toBe('https://signed.example/clip-poster.jpg');
  });

  it('nulls the reel poster when the library asset has no thumbnail', () => {
    const { mediaSuggestionPatch } = shapeUserSuppliedMedia([videoRef()]);
    expect(mediaSuggestionPatch.reel?.thumbnailUrl).toBeNull();
  });

  /**
   * The landmine: the patch is SPREAD over the existing mediaSuggestion, so a key that
   * is merely absent leaves the previous generation's media in place. A video attach
   * that omits `assetUrl` leaves a generated image visible behind the new video.
   */
  it('NULLS every image slot rather than omitting it (absent ≠ cleared)', () => {
    const { mediaSuggestionPatch } = shapeUserSuppliedMedia([videoRef()]);

    for (const key of ['url', 'assetUrl', 'signedUrl', 'assets', 'assetBase64', 'hyperframe']) {
      expect(Object.hasOwn(mediaSuggestionPatch, key)).toBe(true);
      expect(mediaSuggestionPatch[key as 'assetUrl']).toBeNull();
    }
  });

  it('leaves no generated image behind once the patch is merged onto a prior generation', () => {
    const generated = {
      kind: 'image' as const,
      mediaStatus: 'ready' as const,
      url: 'organic/generated.png',
      assetUrl: 'https://signed.example/generated.png',
      signedUrl: 'https://signed.example/generated.png',
      assetBase64: 'data:image/png;base64,AAAA',
    };
    const { mediaSuggestionPatch } = shapeUserSuppliedMedia([videoRef()]);
    const merged = { ...generated, ...mediaSuggestionPatch };

    expect(merged.assetUrl).toBeNull();
    expect(merged.url).toBeNull();
    expect(merged.signedUrl).toBeNull();
    expect(merged.assetBase64).toBeNull();
    expect(merged.reel?.signedUrl).toBe('https://signed.example/clip.mp4');
  });

  it('throws on a two-video selection instead of silently keeping only the first', () => {
    expect(() =>
      shapeUserSuppliedMedia([videoRef(), videoRef({ assetId: 'asset-vid-2' })]),
    ).toThrow(/Only one video per post/);
  });
});

describe('shapeUserSuppliedMedia — images', () => {
  it('clears the reel when a single image replaces a video', () => {
    const { mediaSuggestionPatch } = shapeUserSuppliedMedia([imageRef()]);
    expect(mediaSuggestionPatch.kind).toBe('image');
    expect(mediaSuggestionPatch.reel).toBeNull();
    expect(mediaSuggestionPatch.assets).toBeNull();
    expect(mediaSuggestionPatch.url).toBe('library/img.png');
    expect(mediaSuggestionPatch.assetUrl).toBe('https://signed.example/img.png');
  });

  it('clears the reel when a carousel replaces a video, and orders slides by selection', () => {
    const { mediaSuggestionPatch, publishingAssets } = shapeUserSuppliedMedia([
      imageRef({ assetId: 'i1', storagePath: 'library/one.png' }),
      imageRef({ assetId: 'i2', storagePath: 'library/two.png' }),
    ]);

    expect(mediaSuggestionPatch.kind).toBe('carousel');
    expect(mediaSuggestionPatch.reel).toBeNull();
    expect(mediaSuggestionPatch.hyperframe).toBeNull();
    expect(mediaSuggestionPatch.url).toBeNull();
    expect(mediaSuggestionPatch.assets?.map((a) => a.url)).toEqual([
      'library/one.png',
      'library/two.png',
    ]);
    expect(publishingAssets.map((a) => a.slideIndex)).toEqual([0, 1]);
  });

  it('rejects an empty selection', () => {
    expect(() => shapeUserSuppliedMedia([])).toThrow(/at least one creative/);
  });
});

/**
 * `[video, image]` is ambiguous from the assets alone — a reel with a cover, or a carousel
 * whose first slide is a video. Inference reads it as a reel and silently discards every
 * other slide, so a caller that already knows says so.
 */
describe('shapeUserSuppliedMedia — an explicitly named format', () => {
  const mixed = [
    videoRef({ assetId: 'v1', storagePath: 'library/clip.mp4' }),
    imageRef({ assetId: 'i1', storagePath: 'library/two.png' }),
  ];

  it('keeps every slide of a mixed carousel, in order', () => {
    const { contentPatch, publishingAssets } = shapeUserSuppliedMedia(mixed, {
      format: 'CAROUSEL',
    });

    expect(contentPatch.format).toBe('CAROUSEL');
    expect(publishingAssets.map((asset) => asset.storagePath)).toEqual([
      'library/clip.mp4',
      'library/two.png',
    ]);
  });

  it('keeps each slide’s real kind, so publish does not send a video as an image', () => {
    const { publishingAssets } = shapeUserSuppliedMedia(mixed, { format: 'CAROUSEL' });
    expect(publishingAssets.map((asset) => asset.kind)).toEqual(['video', 'image']);
  });

  it('keeps two videos in an explicitly selected carousel', () => {
    const twoVideos = [videoRef({ assetId: 'v1' }), videoRef({ assetId: 'v2' })];
    const { contentPatch, publishingAssets } = shapeUserSuppliedMedia(twoVideos, {
      format: 'CAROUSEL',
    });
    expect(contentPatch.format).toBe('CAROUSEL');
    expect(publishingAssets.map((asset) => asset.assetId)).toEqual(['v1', 'v2']);
    expect(publishingAssets.map((asset) => asset.kind)).toEqual(['video', 'video']);
    expect(publishingAssets.map((asset) => asset.slideIndex)).toEqual([0, 1]);
  });

  it('still infers when no format is named — the same verdict as before', () => {
    expect(shapeUserSuppliedMedia(mixed).contentPatch.format).toBe('REEL');
    expect(shapeUserSuppliedMedia(mixed).publishingAssets).toHaveLength(1);
  });
});

/**
 * The named format is a TIE-BREAK for `[video, image]`, not an override. AI Studio names the
 * format from the draft's stale `postType`, so a draft still labelled REEL whose user just
 * applied five edited IMAGES named a format its own assets could not satisfy — and the shaper
 * took its word for it, fell past both media branches into SINGLE IMAGE, and deleted four
 * slides while relabelling the post POST. Silently. This is that case.
 */
describe('shapeUserSuppliedMedia — a named format the assets cannot satisfy', () => {
  const fiveImages = [1, 2, 3, 4, 5].map((n) =>
    imageRef({ assetId: `i${n}`, storagePath: `library/slide-${n}.png` }),
  );
  const videoThenImage = [
    videoRef({ assetId: 'v1', storagePath: 'library/clip.mp4' }),
    imageRef({ assetId: 'i1', storagePath: 'library/cover.png' }),
  ];

  it('keeps all five slides when the caller still says REEL', () => {
    const { contentPatch, publishingAssets, mediaSuggestionPatch } = shapeUserSuppliedMedia(
      fiveImages,
      { format: 'REEL' },
    );

    expect(publishingAssets).toHaveLength(5);
    expect(contentPatch.format).toBe('CAROUSEL');
    expect(mediaSuggestionPatch.kind).toBe('carousel');
  });

  it('preserves slide order rather than keeping only the first', () => {
    const { publishingAssets } = shapeUserSuppliedMedia(fiveImages, { format: 'REEL' });
    expect(publishingAssets.map((asset) => asset.storagePath)).toEqual([
      'library/slide-1.png',
      'library/slide-2.png',
      'library/slide-3.png',
      'library/slide-4.png',
      'library/slide-5.png',
    ]);
  });

  it('demotes a named CAROUSEL to POST when only one asset was attached', () => {
    const { contentPatch, publishingAssets } = shapeUserSuppliedMedia([imageRef()], {
      format: 'CAROUSEL',
    });
    expect(contentPatch.format).toBe('POST');
    expect(publishingAssets).toHaveLength(1);
  });

  it('demotes a named REEL to POST when the single asset is an image', () => {
    expect(shapeUserSuppliedMedia([imageRef()], { format: 'REEL' }).contentPatch.format).toBe(
      'POST',
    );
  });

  it('still honours the caller on the one genuinely ambiguous selection', () => {
    expect(shapeUserSuppliedMedia(videoThenImage, { format: 'REEL' }).contentPatch.format).toBe(
      'REEL',
    );
    expect(shapeUserSuppliedMedia(videoThenImage, { format: 'CAROUSEL' }).contentPatch.format).toBe(
      'CAROUSEL',
    );
  });
});

/**
 * The shaper always knew which format the attached media could publish as — it just kept the
 * answer to itself. Three images landing on a "Reel" draft left `content.format` saying Reel with
 * no video anywhere, which died in staging once per scheduler tick.
 */
describe('publishFormatForAssetKinds', () => {
  it('maps kinds to the format that can actually publish them', () => {
    expect(publishFormatForAssetKinds(['image'])).toBe('POST');
    expect(publishFormatForAssetKinds(['image', 'image', 'image'])).toBe('CAROUSEL');
    expect(publishFormatForAssetKinds(['video'])).toBe('REEL');
  });

  it('follows the video-first rule the shaper uses, not the count', () => {
    expect(publishFormatForAssetKinds(['video', 'image'])).toBe('REEL');
  });
});

/**
 * The planner's media edit knows the draft's format AND what was just attached. An image on a
 * Reel draft is a Post; an image on a Story draft is still a Story. Taking only the kinds turned
 * every Story into a Post; taking only the current format left a Reel with no video.
 */
describe('reconcileFormatWithAssetKinds', () => {
  it('demotes a reel to a post when the one asset is an image', () => {
    expect(reconcileFormatWithAssetKinds('REEL', ['image'])).toBe('POST');
  });

  it('keeps a story a story — one image or one video is a valid story', () => {
    expect(reconcileFormatWithAssetKinds('STORY', ['image'])).toBe('STORY');
    expect(reconcileFormatWithAssetKinds('STORY', ['video'])).toBe('STORY');
  });

  it('promotes a post to a carousel once a second image lands', () => {
    expect(reconcileFormatWithAssetKinds('POST', ['image', 'image'])).toBe('CAROUSEL');
  });

  it('keeps a reel a reel when its asset is a video, cover image or not', () => {
    expect(reconcileFormatWithAssetKinds('REEL', ['video'])).toBe('REEL');
    expect(reconcileFormatWithAssetKinds('CAROUSEL', ['video', 'image'])).toBe('CAROUSEL');
  });

  it('infers from the assets when the draft names no format', () => {
    expect(reconcileFormatWithAssetKinds(null, ['image'])).toBe('POST');
  });
});

describe('shapeUserSuppliedMedia — contentPatch', () => {
  it('restates the format from the media, so a reel carrying images becomes a carousel', () => {
    const { contentPatch } = shapeUserSuppliedMedia([
      imageRef({ assetId: 'i1', storagePath: 'library/one.jpg' }),
      imageRef({ assetId: 'i2', storagePath: 'library/two.jpg' }),
      imageRef({ assetId: 'i3', storagePath: 'library/three.jpg' }),
    ]);
    expect(contentPatch.format).toBe('CAROUSEL');
  });

  it('agrees with mediaSuggestion.kind on every branch', () => {
    expect(shapeUserSuppliedMedia([videoRef()]).contentPatch.format).toBe('REEL');
    expect(shapeUserSuppliedMedia([imageRef()]).contentPatch.format).toBe('POST');
  });

  it('resolves back to itself — the token it writes is one resolvePublishFormat reads', () => {
    const { contentPatch } = shapeUserSuppliedMedia([videoRef()]);
    expect(resolvePublishFormat(contentPatch.format)).toBe('REEL');
  });
});

/**
 * A Story is one asset, image or video. The shaper had no STORY branch, so a one-image Story fell
 * into SINGLE IMAGE and a one-video Story into REEL — both relabelled, even with STORY named.
 */
describe('shapeUserSuppliedMedia — story', () => {
  it('keeps a one-image story a story', () => {
    const { contentPatch, publishingAssets, mediaSuggestionPatch } = shapeUserSuppliedMedia(
      [imageRef()],
      { format: 'STORY' },
    );
    expect(contentPatch.format).toBe('STORY');
    expect(publishingAssets).toHaveLength(1);
    expect(mediaSuggestionPatch.url).toBe('library/img.png');
  });

  it('keeps a one-video story a story, with the video in the reel slot', () => {
    const { contentPatch, mediaSuggestionPatch } = shapeUserSuppliedMedia([videoRef()], {
      format: 'STORY',
    });
    expect(contentPatch.format).toBe('STORY');
    expect(mediaSuggestionPatch.reel?.url).toBe('library/clip.mp4');
  });

  it('derives from the media when the draft names no format', () => {
    expect(resolvePlacement(['Text', '', null])).toEqual({ kind: 'blank' });
    expect(shapeUserSuppliedMedia([imageRef()]).contentPatch.format).toBe('POST');
    expect(shapeUserSuppliedMedia([videoRef()]).contentPatch.format).toBe('REEL');
  });

  it('reads a Spanish "historia" as a story, and blocks a word that names no format', () => {
    expect(resolvePlacement(['Historia'])).toMatchObject({ kind: 'format', format: 'STORY' });
    expect(resolvePlacement(['estado'])).toEqual({ kind: 'unknown', spelling: 'estado' });
  });
});
