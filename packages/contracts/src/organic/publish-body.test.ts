import { describe, expect, it } from 'bun:test';
import {
  buildFullCaption,
  buildPublishBody,
  inferPostType,
  type PublishableDraft,
  matchPublishFormat,
  resolvePublishFormat,
  savedPublishOptions,
  unsupportedPublishOptions,
} from './publish-body';

const draft = (overrides: Partial<PublishableDraft> = {}): PublishableDraft => ({
  id: 'draft-1',
  format: 'post',
  captionPreview: 'Fresh out of the oven',
  ...overrides,
});

describe('resolvePublishFormat', () => {
  it.each([
    ['carousel', 'CAROUSEL'],
    ['Carousel', 'CAROUSEL'],
    ['CAROUSEL_ALBUM', 'CAROUSEL'],
    ['reel', 'REEL'],
    ['Reel', 'REEL'],
    ['Video', 'REEL'],
    ['hyperframe', 'REEL'],
    ['FeedPost', 'POST'],
    ['static', 'POST'],
    // Story used to sit in the post group, so a story draft went out as a feed post.
    ['story', 'STORY'],
    ['Story', 'STORY'],
    ['instagram_stories', 'STORY'],
    ['historia', 'STORY'],
    ['Historias', 'STORY'],
    ['HISTORÍA', 'STORY'],
    // Story wins over video: a video story is still a story, never a reel.
    ['story video', 'STORY'],
    ['Video Story', 'STORY'],
    ['carrusel', 'CAROUSEL'],
    ['post', 'POST'],
    ['publicación', 'POST'],
    ['', 'POST'],
    [undefined, 'POST'],
  ])('maps %s to %s', (format, expected) => {
    expect(resolvePublishFormat(format)).toBe(expected as 'POST' | 'REEL' | 'CAROUSEL' | 'STORY');
  });
});

describe('matchPublishFormat', () => {
  it('names nothing for an empty or unknown spelling', () => {
    expect(matchPublishFormat('')).toBeNull();
    expect(matchPublishFormat('estado')).toBeNull();
  });
});

describe('inferPostType', () => {
  // The generators write a lowercase "carousel"; the planner used to compare against
  // "Carousel" and silently downgrade the draft to a single-image POST.
  it('treats a lowercase carousel format as a carousel', () => {
    expect(inferPostType(draft({ format: 'carousel' }))).toBe('CAROUSEL');
  });
});

describe('buildPublishBody', () => {
  it('carries a Reels-only choice on the publish request', () => {
    const body = buildPublishBody(draft({ format: 'reel' }), 'instagram', 'ig-1', 'brand-1', {
      shareToFeed: false,
    });
    expect(body.publishOptions).toEqual({ shareToFeed: false });
    expect(body.postType === 'REEL' && body.shareToFeed).toBe(false);
  });

  it('carries the hashtag block into the caption', () => {
    const body = buildPublishBody(
      draft({ hashtags: { high: ['#pizza'], medium: ['#dough'], low: [] } }),
      'instagram',
      'ig-1',
      'brand-1',
    );
    expect(body.caption).toBe('Fresh out of the oven\n\n#pizza #dough');
  });

  it('targets the account it was given', () => {
    const body = buildPublishBody(draft(), 'instagram', 'ig-account-b', 'brand-1');
    expect(body.accountId).toBe('ig-account-b');
    expect(body.platform).toBe('instagram');
  });

  it('sends every carousel slide, in order', () => {
    const body = buildPublishBody(
      draft({
        format: 'carousel',
        publishingAssets: [
          { role: 'slide_2', kind: 'image', slideIndex: 2, storageUrl: 'https://cdn/2.jpg' },
          { role: 'slide_1', kind: 'image', slideIndex: 1, storageUrl: 'https://cdn/1.jpg' },
          { role: 'slide_3', kind: 'image', slideIndex: 3, storageUrl: 'https://cdn/3.jpg' },
        ],
      }),
      'instagram',
      'ig-1',
      'brand-1',
    );

    expect(body.postType).toBe('CAROUSEL');
    expect(body.postType === 'CAROUSEL' && body.items).toEqual([
      { imageUrl: 'https://cdn/1.jpg' },
      { imageUrl: 'https://cdn/2.jpg' },
      { imageUrl: 'https://cdn/3.jpg' },
    ]);
  });

  it('prefers the assigned creative over the headless generation', () => {
    const body = buildPublishBody(
      draft({
        publishingAssets: [
          { role: 'primary', kind: 'image', storageUrl: 'https://cdn/assigned.jpg' },
        ],
        mediaSuggestion: { assets: [{ order: 1, assetUrl: 'https://cdn/headless.jpg' }] },
      }),
      'instagram',
      'ig-1',
      'brand-1',
    );

    expect(body.postType === 'POST' && body.imageUrl).toBe('https://cdn/assigned.jpg');
  });

  it('prefers assigned carousel slides over generated ones', () => {
    const body = buildPublishBody(
      draft({
        format: 'carousel',
        publishingAssets: [
          { role: 'slide_1', kind: 'image', slideIndex: 1, storageUrl: 'https://cdn/a1.jpg' },
          { role: 'slide_2', kind: 'image', slideIndex: 2, storageUrl: 'https://cdn/a2.jpg' },
        ],
        mediaSuggestion: {
          assets: [
            { order: 1, assetUrl: 'https://cdn/g1.jpg' },
            { order: 2, assetUrl: 'https://cdn/g2.jpg' },
          ],
        },
      }),
      'instagram',
      'ig-1',
      'brand-1',
    );

    expect(body.postType === 'CAROUSEL' && body.items).toEqual([
      { imageUrl: 'https://cdn/a1.jpg' },
      { imageUrl: 'https://cdn/a2.jpg' },
    ]);
  });

  // A refetched draft has no base64 left on its mediaSuggestion, so the generated slides
  // must still be reachable by their durable assetUrl.
  it('falls back to generated slide URLs when nothing is assigned', () => {
    const body = buildPublishBody(
      draft({
        format: 'carousel',
        mediaSuggestion: {
          assets: [
            { order: 2, assetUrl: 'https://cdn/g2.jpg' },
            { order: 1, assetUrl: 'https://cdn/g1.jpg' },
          ],
        },
      }),
      'instagram',
      'ig-1',
      'brand-1',
    );

    expect(body.postType === 'CAROUSEL' && body.items).toEqual([
      { imageUrl: 'https://cdn/g1.jpg' },
      { imageUrl: 'https://cdn/g2.jpg' },
    ]);
  });

  it('omits items below the carousel minimum so the backend can derive them', () => {
    const body = buildPublishBody(draft({ format: 'carousel' }), 'instagram', 'ig-1', 'brand-1');
    expect(body.postType === 'CAROUSEL' && body.items).toBeUndefined();
  });
});

describe('buildPublishBody story', () => {
  it('builds a story with its image and no caption', () => {
    const body = buildPublishBody(
      draft({
        format: 'Story',
        publishingAssets: [{ role: 'primary', kind: 'image', storageUrl: 'https://cdn/s.jpg' }],
      }),
      'instagram',
      'ig-1',
      'brand-1',
    );
    expect(body).toEqual({
      postType: 'STORY',
      placementId: 'draft-1',
      imageUrl: 'https://cdn/s.jpg',
      platform: 'instagram',
      accountId: 'ig-1',
      brandId: 'brand-1',
    });
  });

  it('sends only the video when a story has both', () => {
    const body = buildPublishBody(
      draft({
        format: 'story',
        publishingAssets: [
          { role: 'primary', kind: 'image', storageUrl: 'https://cdn/s.jpg' },
          { role: 'primary', kind: 'video', storageUrl: 'https://cdn/s.mp4' },
        ],
      }),
      'instagram',
      'ig-1',
      'brand-1',
    );
    expect(body.postType === 'STORY' && body.videoUrl).toBe('https://cdn/s.mp4');
    expect(body.postType === 'STORY' && body.imageUrl).toBeUndefined();
  });
});

describe('buildFullCaption', () => {
  const long = `${'word '.repeat(519)}finalword`;

  it('defaults to the Instagram ceiling when no platform is given', () => {
    const captioned = draft({ captionPreview: long });
    expect(buildFullCaption(captioned)).toBe(buildFullCaption(captioned, 'instagram'));
    expect(buildFullCaption(captioned).length).toBeLessThanOrEqual(2200);
  });

  it('leaves a 2,600-char caption whole for LinkedIn', () => {
    const captioned = draft({ captionPreview: long });
    expect(buildFullCaption(captioned, 'linkedin')).toBe(long.trim());
  });

  it('is unchanged for short captions on every platform', () => {
    const captioned = draft({ captionPreview: 'Fresh bread', hashtags: { high: ['#bake'] } });
    for (const platform of ['instagram', 'facebook', 'linkedin'] as const) {
      expect(buildFullCaption(captioned, platform)).toBe('Fresh bread\n\n#bake');
    }
  });
});

describe('buildPublishBody caption', () => {
  it('threads the target platform into the caption clamp', () => {
    const long = `${'word '.repeat(519)}finalword`;
    const captioned = draft({ captionPreview: long });

    const linkedinBody = buildPublishBody(captioned, 'linkedin', 'acct', 'brand');
    expect(linkedinBody.caption).toBe(long.trim());

    const instagramBody = buildPublishBody(captioned, 'instagram', 'acct', 'brand');
    expect((instagramBody.caption ?? '').length).toBeLessThanOrEqual(2200);

    // No platform resolved yet → the tightest ceiling, so nothing over-reports.
    const untargeted = buildPublishBody(captioned, null, null, null);
    expect(untargeted.caption).toBe(instagramBody.caption);
  });
});

describe('unsupportedPublishOptions', () => {
  it('names what a platform cannot honour, and never the AI label', () => {
    const options = {
      firstComment: 'Link in bio',
      thumbnail: { offsetMs: 1200 },
      aiGenerated: true,
    };
    expect(unsupportedPublishOptions('instagram', 'REEL', options)).toEqual([]);
    expect(unsupportedPublishOptions('tiktok', 'REEL', options)).toEqual(['firstComment']);
    expect(unsupportedPublishOptions('linkedin', 'REEL', options)).toEqual([
      'firstComment',
      'thumbnail',
    ]);
  });

  it('refuses a cover on anything but a video', () => {
    expect(
      unsupportedPublishOptions('instagram', 'POST', { thumbnail: { url: 'https://x/c.jpg' } }),
    ).toEqual(['thumbnail']);
  });

  it('refuses a first comment on a story, which Graph cannot comment on', () => {
    const options = { firstComment: 'Link in bio' };
    expect(unsupportedPublishOptions('instagram', 'POST', options)).toEqual([]);
    expect(unsupportedPublishOptions('instagram', 'STORY', options)).toEqual(['firstComment']);
  });

  it('allows a trial only on an Instagram reel', () => {
    const trial = { trial: { graduationStrategy: 'MANUAL' as const } };
    expect(unsupportedPublishOptions('instagram', 'REEL', trial)).toEqual([]);
    expect(unsupportedPublishOptions('instagram', 'CAROUSEL', trial)).toEqual(['trial']);
    expect(unsupportedPublishOptions('tiktok', 'REEL', trial)).toEqual(['trial']);
  });

  it('allows feed placement only on Instagram reels, including an explicit false', () => {
    for (const shareToFeed of [false, true]) {
      expect(unsupportedPublishOptions('instagram', 'REEL', { shareToFeed })).toEqual([]);
      expect(unsupportedPublishOptions('instagram', 'POST', { shareToFeed })).toEqual([
        'shareToFeed',
      ]);
      expect(unsupportedPublishOptions('facebook', 'REEL', { shareToFeed })).toEqual([
        'shareToFeed',
      ]);
    }
  });

  it('carries the options onto the body the planner sends', () => {
    const body = buildPublishBody(draft({ format: 'reel' }), 'tiktok', 'acct', null, {
      aiGenerated: true,
    });
    expect(body.publishOptions).toEqual({ aiGenerated: true });
  });
});

describe('savedPublishOptions', () => {
  it('preserves false when reading a saved Reels-only option', () => {
    expect(savedPublishOptions({ instagram: { shareToFeed: false } }, 'instagram')).toEqual({
      shareToFeed: false,
    });
  });
  const saved = {
    instagram: { firstComment: 'Link in bio', thumbnail: { offsetMs: 1500 } },
    tiktok: { aiGenerated: true },
  };

  it('returns only the block saved for the platform being published', () => {
    expect(savedPublishOptions(saved, 'instagram')).toEqual(saved.instagram);
    expect(savedPublishOptions(saved, 'tiktok')).toEqual({ aiGenerated: true });
    expect(savedPublishOptions(saved, 'linkedin')).toBeUndefined();
  });

  it('reads nothing from an absent or malformed map rather than publishing a guess', () => {
    expect(savedPublishOptions(undefined, 'instagram')).toBeUndefined();
    expect(savedPublishOptions({ instagram: { firstComment: 42 } }, 'instagram')).toBeUndefined();
  });
});

describe('mixed carousel selections', () => {
  it('sends five images and two trailing videos in the selected order', () => {
    const assets = Array.from({ length: 7 }, (_, index) => ({
      role: 'primary',
      kind: index < 5 ? ('image' as const) : ('video' as const),
      slideIndex: index,
      storageUrl: `https://cdn.example/${index}.${index < 5 ? 'jpg' : 'mp4'}`,
    }));
    const body = buildPublishBody(
      draft({ format: 'CAROUSEL', publishingAssets: assets }),
      'instagram',
      'ig-1',
      'brand-1',
    );
    expect(body.postType).toBe('CAROUSEL');
    if (body.postType !== 'CAROUSEL') throw new Error('Expected a carousel');
    expect(body.items).toEqual(
      assets.map((asset) =>
        asset.kind === 'video' ? { videoUrl: asset.storageUrl } : { imageUrl: asset.storageUrl },
      ),
    );
  });

  it('preserves a reduced user selection instead of resurrecting generated slides', () => {
    const body = buildPublishBody(
      draft({
        format: 'CAROUSEL',
        publishingAssets: [
          { role: 'primary', kind: 'image', storageUrl: 'https://cdn.example/chosen.jpg' },
        ],
        mediaSuggestion: {
          assets: [
            { order: 1, assetUrl: 'https://cdn.example/old-1.jpg' },
            { order: 2, assetUrl: 'https://cdn.example/old-2.jpg' },
          ],
        },
      }),
      'instagram',
      'ig-1',
      'brand-1',
    );
    if (body.postType !== 'CAROUSEL') throw new Error('Expected a carousel');
    expect(body.items).toEqual([{ imageUrl: 'https://cdn.example/chosen.jpg' }]);
  });

  it('keeps generated video MIME types in the fallback carousel', () => {
    const body = buildPublishBody(
      draft({
        format: 'CAROUSEL',
        mediaSuggestion: {
          assets: [
            { order: 1, assetUrl: 'https://cdn.example/one.jpg', mimeType: 'image/jpeg' },
            { order: 2, assetUrl: 'https://cdn.example/two.mp4', mimeType: 'video/mp4' },
          ],
        },
      }),
      'instagram',
      'ig-1',
      'brand-1',
    );
    if (body.postType !== 'CAROUSEL') throw new Error('Expected a carousel');
    expect(body.items).toEqual([
      { imageUrl: 'https://cdn.example/one.jpg' },
      { videoUrl: 'https://cdn.example/two.mp4' },
    ]);
  });
});
