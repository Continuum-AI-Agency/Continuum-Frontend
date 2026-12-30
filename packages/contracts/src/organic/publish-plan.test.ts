import { describe, expect, it } from 'bun:test';
import { buildPlatformCaption, type HashtagTiers } from '../media/instagram-caption';
import { plannerDraftFieldPatchSchema, retargetDraftPlatformRow } from './planner-draft-edit';
import type { PublishOptions } from './publish-body';
import {
  aspectRatioLabel,
  boundAccountIdFromRow,
  captionLooksPromotional,
  checkPublishability,
  draftFormatCandidates,
  instagramAspectIssue,
  type PublishPlan,
  type PublishPlanAccountCandidate,
  type PublishPlanAccountInput,
  type PublishPlanAsset,
  type PublishPlanDraft,
  type PublishPlanGeneratedSlide,
  type PublishPlanInput,
  type PublishPlanMediaSuggestion,
  publishAccountLabel,
  publishPlanDraftFromRow,
  publishPlanSchema,
  resolvePlacement,
  resolvePublishPlan,
  withPlacement,
} from './publish-plan';
import type { PublishPlatform } from './publishing';

const ACCOUNT_A = '11111111-1111-4111-8111-111111111111';
const ACCOUNT_B = '22222222-2222-4222-8222-222222222222';
const ACCOUNT_STALE = '33333333-3333-4333-8333-333333333333';

const draft = (overrides: Partial<PublishPlanDraft> = {}): PublishPlanDraft => ({
  id: 'draft-1',
  formats: [],
  caption: 'Fresh out of the oven',
  youtubeTitle: null,
  youtubeDescription: null,
  hashtags: null,
  publishingAssets: [],
  mediaSuggestion: null,
  savedPublishOptions: null,
  ...overrides,
});

const asset = (name: string, overrides: Partial<PublishPlanAsset> = {}): PublishPlanAsset => {
  const kind = overrides.kind ?? 'image';
  return {
    role: 'slide',
    kind,
    slideIndex: null,
    assetId: `asset-${name}`,
    assetVersionId: null,
    bucket: 'brand-media',
    storagePath: `brand-1/${name}`,
    storageUrl: `https://cdn.example.com/signed/${name}`,
    mimeType: kind === 'video' ? 'video/mp4' : 'image/png',
    width: null,
    height: null,
    ...overrides,
  };
};

const images = (count: number): PublishPlanAsset[] =>
  Array.from({ length: count }, (_, index) => asset(`img-${index}.png`, { slideIndex: index }));

const ms = (overrides: Partial<PublishPlanMediaSuggestion> = {}): PublishPlanMediaSuggestion => ({
  mediaStatus: 'ready',
  url: null,
  assetUrl: null,
  signedUrl: null,
  assetBase64: null,
  bucket: null,
  mimeType: null,
  width: null,
  height: null,
  alt: null,
  assets: [],
  reel: null,
  hyperframe: null,
  ...overrides,
});

const generatedSlide = (order: number): PublishPlanGeneratedSlide => ({
  order,
  url: `https://gen.example.com/slide-${order}.png`,
  assetUrl: null,
  signedUrl: null,
  assetBase64: null,
  bucket: null,
  mimeType: 'image/png',
  width: null,
  height: null,
});

const generatedSlides = (count: number): PublishPlanGeneratedSlide[] =>
  Array.from({ length: count }, (_, index) => generatedSlide(index + 1));

const hyperframe = (
  overrides: Partial<NonNullable<PublishPlanMediaSuggestion['hyperframe']>> = {},
): NonNullable<PublishPlanMediaSuggestion['hyperframe']> => ({
  mp4Path: null,
  mp4Url: null,
  mp4Bucket: null,
  mp4Status: null,
  coverPath: null,
  coverImageUrl: null,
  bucket: null,
  ...overrides,
});

const candidate = (id: string, handle: string): PublishPlanAccountCandidate => ({
  id,
  handle,
  displayName: `${handle} display`,
  avatarUrl: `https://cdn.example.com/avatars/${handle}.png`,
});

const account = (overrides: Partial<PublishPlanAccountInput> = {}): PublishPlanAccountInput => ({
  boundAccountId: ACCOUNT_A,
  accounts: [candidate(ACCOUNT_A, 'brand_a')],
  ...overrides,
});

/** Resolves a plan and holds it to the wire schema, so every plan in this file parses. */
const plan = (
  input: PublishPlanDraft,
  platform: PublishPlatform = 'instagram',
  extra: Partial<Omit<PublishPlanInput, 'draft' | 'platform'>> = {},
): PublishPlan => {
  const result = resolvePublishPlan({
    draft: input,
    platform,
    account: account(),
    publishOptions: null,
    mediaGenerated: null,
    ...extra,
  });
  publishPlanSchema.parse(result);
  return result;
};

const codes = (p: PublishPlan) => p.notices.map((notice) => notice.code);
const blockerReasons = (p: PublishPlan) =>
  checkPublishability(p).blockers.map((blocker) => blocker.reason);

describe('resolvePublishPlan — format walk', () => {
  it('takes the first candidate that names a format, skips "Text", and defaults to POST', () => {
    expect(plan(draft({ formats: ['carousel', 'reel'] })).format).toBe('CAROUSEL');
    expect(plan(draft({ formats: ['Text', null, undefined, 'Reel'] })).format).toBe('REEL');
    expect(plan(draft({ formats: ['Text', null, undefined] })).format).toBe('POST');
    expect(plan(draft({ formats: [] })).format).toBe('POST');
    expect(plan(draft({ formats: ['hyperframe'] })).format).toBe('REEL');
  });

  it('plans a Spanish "historia" as a story, and a "story video" as a story, not a reel', () => {
    expect(plan(draft({ formats: ['Historia'] })).verb).toBe('story');
    expect(plan(draft({ formats: ['story video'] })).verb).toBe('story');
  });

  it('blocks a spelling that names no format instead of sending it to the feed', () => {
    const p = plan(draft({ formats: ['Text', 'estado'] }));
    expect(p.unresolvedFormat).toBe('estado');
    const blocker = checkPublishability(p).blockers.find((b) => b.fix === 'format');
    expect(blocker?.message).toContain('"estado" is not a format we can publish');
  });

  it('keeps a draft that names no format at all a post, unblocked by format', () => {
    const p = plan(draft({ formats: ['Text', null, ''] }));
    expect(p.unresolvedFormat).toBeNull();
    expect(checkPublishability(p).blockers.filter((b) => b.fix === 'format')).toEqual([]);
  });
});

describe('resolvePublishPlan — carousel', () => {
  it('orders slides by slideIndex, unindexed last in array order, and never sends the cover', () => {
    const p = plan(
      draft({
        formats: ['carousel'],
        publishingAssets: [
          asset('two.png', { slideIndex: 2 }),
          asset('late-a.png'),
          asset('cover.png', { role: 'cover', slideIndex: 0 }),
          asset('zero.mp4', { kind: 'video', slideIndex: 0 }),
          asset('one.png', { slideIndex: 1 }),
          asset('late-b.png'),
        ],
      }),
    );
    expect(p.verb).toBe('carousel');
    expect(p.media.map((m) => m.storagePath)).toEqual([
      'brand-1/zero.mp4',
      'brand-1/one.png',
      'brand-1/two.png',
      'brand-1/late-a.png',
      'brand-1/late-b.png',
    ]);
    expect(p.media[0]?.kind).toBe('video');
    expect(p.media.every((m) => m.source === 'publishing_asset')).toBe(true);
    expect(p.media.map((m) => m.url)).toEqual([
      'https://cdn.example.com/signed/zero.mp4',
      'https://cdn.example.com/signed/one.png',
      'https://cdn.example.com/signed/two.png',
      'https://cdn.example.com/signed/late-a.png',
      'https://cdn.example.com/signed/late-b.png',
    ]);
    expect(checkPublishability(p).publishable).toBe(true);
  });

  it('keeps a reduced selection of one slide over three generated, and blocks (Airtable 396)', () => {
    const p = plan(
      draft({
        formats: ['carousel'],
        publishingAssets: images(1),
        mediaSuggestion: ms({ assets: generatedSlides(3) }),
      }),
    );
    expect(p.media.map((m) => m.storagePath)).toEqual(['brand-1/img-0.png']);
    expect(checkPublishability(p).blockers.map((b) => b.reason)).toContain('media_missing');
  });

  it('refuses a carousel whose selection holds an item with no media source (Airtable 400)', () => {
    const [first, second, third] = images(3);
    const p = plan(
      draft({
        formats: ['carousel'],
        publishingAssets: [first, { ...second, storagePath: null, storageUrl: null }, third],
        mediaSuggestion: ms({ assets: generatedSlides(3) }),
      }),
    );
    expect(p.media).toHaveLength(3);
    const missing = checkPublishability(p).blockers.find((b) => b.reason === 'media_missing');
    expect(missing?.message).toContain('Every selected carousel item needs a media source');
  });

  it('keeps two attached slides over three generated', () => {
    const p = plan(
      draft({
        formats: ['carousel'],
        publishingAssets: images(2),
        mediaSuggestion: ms({ assets: generatedSlides(3) }),
      }),
    );
    expect(p.media.map((m) => m.storagePath)).toEqual(['brand-1/img-0.png', 'brand-1/img-1.png']);
  });

  it('keeps one attached slide when generation cannot fill the carousel either, and blocks', () => {
    const p = plan(
      draft({
        formats: ['carousel'],
        publishingAssets: images(1),
        mediaSuggestion: ms({ assets: generatedSlides(1) }),
      }),
    );
    expect(p.media.map((m) => m.storagePath)).toEqual(['brand-1/img-0.png']);
    const verdict = checkPublishability(p);
    expect(verdict.publishable).toBe(false);
    const missing = verdict.blockers.find((b) => b.reason === 'media_missing');
    expect(missing?.message).toContain('at least 2');
  });

  it('refuses an Instagram carousel past 10 slides instead of posting a subset (Airtable 397/400)', () => {
    const p = plan(draft({ formats: ['carousel'], publishingAssets: images(12) }));
    expect(p.media).toHaveLength(12);
    const over = checkPublishability(p).blockers.find((b) => b.reason === 'unsupported_format');
    expect(over?.message).toContain('at most 10');
  });

  it('blocks a Facebook carousel that carries a video slide', () => {
    const p = plan(
      draft({
        formats: ['carousel'],
        publishingAssets: [
          asset('a.png', { slideIndex: 0 }),
          asset('b.mp4', { kind: 'video', slideIndex: 1 }),
        ],
      }),
      'facebook',
    );
    const blocker = checkPublishability(p).blockers.find((b) => b.reason === 'unsupported_format');
    expect(blocker?.fix).toBe('media');
    expect(blocker?.message).toContain('slide 2 is a video');
  });
});

describe('resolvePublishPlan — post and text', () => {
  it('sends the first image by slideIndex on a POST and names the rest as not sent', () => {
    const p = plan(
      draft({
        formats: ['post'],
        publishingAssets: [
          asset('c.png', { slideIndex: 2 }),
          asset('a.png', { slideIndex: 0 }),
          asset('b.png', { slideIndex: 1 }),
        ],
      }),
    );
    expect(p.verb).toBe('post');
    expect(p.media.map((m) => m.storagePath)).toEqual(['brand-1/a.png']);
    const notice = p.notices.find((n) => n.code === 'media_not_sent');
    expect(notice?.message).toContain('2 more');
  });

  it('publishes a caption-only POST as text on Facebook, LinkedIn and X', () => {
    for (const platform of ['facebook', 'linkedin', 'x'] as const) {
      const p = plan(draft({ formats: ['post'] }), platform);
      expect(p.verb).toBe('text');
      expect(p.media).toEqual([]);
      expect(p.caption.text).toBe('Fresh out of the oven');
      expect(checkPublishability(p)).toEqual({ publishable: true, blockers: [], warnings: [] });
    }
  });

  it('keeps an Instagram POST with no media a post, blocked on media', () => {
    const p = plan(draft({ formats: ['post'] }), 'instagram');
    expect(p.verb).toBe('post');
    expect(blockerReasons(p)).toContain('media_missing');
  });

  it('never turns a Facebook POST holding only a video into a text post', () => {
    const p = plan(
      draft({ formats: ['post'], publishingAssets: [asset('clip.mp4', { kind: 'video' })] }),
      'facebook',
    );
    expect(p.verb).toBe('post');
    expect(p.media).toEqual([]);
    expect(blockerReasons(p)).toContain('format_choice_needed');
    expect(blockerReasons(p)).not.toContain('media_missing');
  });

  // The shape behind the video-as-image failures: an uploaded clip is both the attached video
  // and the media suggestion, and the suggestion was read as the post's image.
  const uploadedClip = (overrides: Partial<PublishPlanMediaSuggestion> = {}) =>
    ms({
      mediaStatus: 'user_supplied',
      url: 'brand-1/uploads/clip.mp4',
      assetUrl: 'https://cdn.example.com/signed/clip.mp4?token=t',
      bucket: 'brand-media',
      mimeType: 'video/mp4',
      ...overrides,
    });

  it.each([
    'instagram',
    'facebook',
    'tiktok',
  ] as const)('never sends a %s POST its video as the image', (platform) => {
    const p = plan(
      draft({
        formats: ['post'],
        publishingAssets: [asset('clip.mp4', { kind: 'video', role: 'primary' })],
        mediaSuggestion: uploadedClip({
          reel: {
            url: 'brand-1/uploads/clip.mp4',
            bucket: 'brand-media',
            signedUrl: null,
            thumbnailUrl: null,
            mimeType: 'video/mp4',
          },
        }),
      }),
      platform,
    );
    expect(p.verb).toBe('post');
    expect(p.media).toEqual([]);
    // Nothing converts it: the format stays POST and the person is offered the choice.
    expect(p.format).toBe('POST');
    expect(p.formatChoice).toEqual({
      reason: 'video_only_post',
      options: ['publish_as_reel', 'replace_media'],
    });
    const choice = checkPublishability(p).blockers.find((b) => b.reason === 'format_choice_needed');
    expect(choice?.fix).toBe('format');
    expect(choice?.message).toContain('Choose how to go on');
    expect(choice?.message).toContain('it does not post until you decide');
  });

  it('reads a suggestion with no MIME type as a video by its file name', () => {
    const p = plan(
      draft({ formats: ['post'], mediaSuggestion: uploadedClip({ mimeType: null }) }),
      'instagram',
    );
    expect(p.media).toEqual([]);
    expect(blockerReasons(p)).toContain('format_choice_needed');
  });

  it('never posts the caption alone when the only media is a suggested video', () => {
    for (const platform of ['facebook', 'linkedin', 'x'] as const) {
      const p = plan(draft({ formats: ['post'], mediaSuggestion: uploadedClip() }), platform);
      expect(p.verb).toBe('post');
      expect(p.media).toEqual([]);
      expect(p.formatChoice?.options).toEqual(['publish_as_reel', 'replace_media']);
      expect(blockerReasons(p)).toContain('format_choice_needed');
    }
  });

  it('names the platform video format in the choice (LinkedIn has no Reels)', () => {
    const p = plan(draft({ formats: ['post'], mediaSuggestion: uploadedClip() }), 'linkedin');
    const choice = checkPublishability(p).blockers.find((b) => b.reason === 'format_choice_needed');
    expect(choice?.message).toContain('LinkedIn publishes it as a video post');
  });

  it('offers no choice when the post has an image beside the video', () => {
    const p = plan(
      draft({
        formats: ['post'],
        publishingAssets: [asset('photo.jpg'), asset('clip.mp4', { kind: 'video' })],
      }),
      'instagram',
    );
    expect(p.formatChoice).toBeNull();
    expect(p.media).toHaveLength(1);
    expect(blockerReasons(p)).not.toContain('format_choice_needed');
  });

  it('offers no choice once the person picked Reel', () => {
    const p = plan(
      draft({ formats: ['reel'], publishingAssets: [asset('clip.mp4', { kind: 'video' })] }),
      'instagram',
    );
    expect(p.formatChoice).toBeNull();
    expect(p.verb).toBe('reel');
    expect(checkPublishability(p).publishable).toBe(true);
  });

  it('offers no choice while the media is still generating', () => {
    const p = plan(
      draft({ formats: ['post'], mediaSuggestion: uploadedClip({ mediaStatus: 'generating' }) }),
      'instagram',
    );
    expect(p.formatChoice).toBeNull();
    expect(p.mediaPending).toBe('generating');
  });

  it('parses a plan serialized before formatChoice existed', () => {
    const p = plan(draft({ formats: ['post'], publishingAssets: [asset('photo.jpg')] }));
    const { formatChoice: _dropped, ...older } = p;
    expect(publishPlanSchema.parse(older).formatChoice).toBeNull();
  });

  it('still sends a suggested image with no MIME type', () => {
    const p = plan(
      draft({
        formats: ['post'],
        mediaSuggestion: ms({ url: 'https://gen.example.com/photo.jpg?v=2' }),
      }),
      'instagram',
    );
    expect(p.media).toHaveLength(1);
    expect(p.media[0]).toMatchObject({
      kind: 'image',
      url: 'https://gen.example.com/photo.jpg?v=2',
    });
    expect(checkPublishability(p).publishable).toBe(true);
  });
});

describe('resolvePublishPlan — reel and YouTube', () => {
  it('blocks a REEL that has only images', () => {
    const p = plan(draft({ formats: ['reel'], publishingAssets: images(2) }));
    expect(p.verb).toBe('reel');
    expect(p.media).toEqual([]);
    expect(blockerReasons(p)).toContain('media_missing');
  });

  it('names YouTube when a YouTube REEL has no video', () => {
    const p = plan(draft({ formats: ['reel'] }), 'youtube');
    const missing = checkPublishability(p).blockers.find((b) => b.reason === 'media_missing');
    expect(missing?.message).toContain('YouTube');
  });

  it('refuses a YouTube POST as an unsupported format', () => {
    const p = plan(draft({ formats: ['post'], publishingAssets: images(1) }), 'youtube');
    expect(checkPublishability(p).blockers).toContainEqual(
      expect.objectContaining({ reason: 'unsupported_format', fix: 'format' }),
    );
  });
});

describe('resolvePublishPlan — hyperframe', () => {
  it('holds a hyperframe whose MP4 is still rendering', () => {
    const p = plan(
      draft({
        formats: ['hyperframe'],
        mediaSuggestion: ms({ hyperframe: hyperframe({ mp4Status: 'pending' }) }),
      }),
    );
    expect(p.media).toEqual([]);
    expect(p.mediaPending).toBe('hyperframe_rendering');
    expect(blockerReasons(p)).toContain('hyperframe_mp4_not_ready');
  });

  it('sends the rendered hyperframe MP4 from the default bucket', () => {
    const p = plan(
      draft({
        formats: ['hyperframe'],
        mediaSuggestion: ms({
          hyperframe: hyperframe({ mp4Status: 'ready', mp4Path: 'hf/reel.mp4' }),
        }),
      }),
    );
    expect(p.mediaPending).toBeNull();
    expect(p.media).toEqual([
      {
        kind: 'video',
        source: 'hyperframe',
        assetId: null,
        assetVersionId: null,
        bucket: 'hyperframes-mp4',
        storagePath: 'hf/reel.mp4',
        url: null,
        mimeType: 'video/mp4',
        width: null,
        height: null,
        slideIndex: null,
      },
    ]);
  });
});

describe('resolvePublishPlan — generated media', () => {
  it('treats a generated url as stale while generation is in flight', () => {
    const p = plan(
      draft({
        formats: ['post'],
        mediaSuggestion: ms({
          mediaStatus: 'generating',
          url: 'https://gen.example.com/stale.png',
        }),
      }),
    );
    expect(p.media).toEqual([]);
    expect(p.mediaPending).toBe('generating');
    expect(blockerReasons(p)).toContain('media_missing');
  });

  it('uses the ready generated image, reading a non-http url as a storage path', () => {
    const p = plan(
      draft({
        formats: ['post'],
        mediaSuggestion: ms({
          url: 'brand-1/generated.png',
          bucket: 'organic-media',
          mimeType: 'image/png',
          alt: 'A latte on a desk',
        }),
      }),
    );
    expect(p.mediaPending).toBeNull();
    expect(p.media).toHaveLength(1);
    expect(p.media[0]).toMatchObject({
      kind: 'image',
      source: 'generated',
      bucket: 'organic-media',
      storagePath: 'brand-1/generated.png',
      url: null,
    });
    expect(p.options.altText).toBe('A latte on a desk');
  });
});

describe('resolvePublishPlan — story', () => {
  it('sends no caption on a story, says so, and prefers the video', () => {
    const p = plan(
      draft({
        formats: ['story'],
        caption: 'Swipe up for the menu',
        hashtags: { high: ['#pizza'] },
        publishingAssets: [
          asset('still.png', { slideIndex: 0 }),
          asset('clip.mp4', { kind: 'video', slideIndex: 1 }),
        ],
      }),
    );
    expect(p.verb).toBe('story');
    expect(p.caption.text).toBeNull();
    expect(p.caption.keptHashtags).toEqual([]);
    expect(codes(p)).toContain('caption_not_sent');
    expect(p.media.map((m) => m.storagePath)).toEqual(['brand-1/clip.mp4']);
    expect(blockerReasons(p)).not.toContain('caption_missing');
    expect(checkPublishability(p).publishable).toBe(true);
  });
});

describe('resolvePublishPlan — caption', () => {
  const tags = Array.from({ length: 35 }, (_, index) => `#tag${index}`);

  it('keeps 30 hashtags on Instagram and names the 5 dropped', () => {
    const p = plan(draft({ hashtags: { high: tags } }));
    expect(p.caption.keptHashtags).toEqual(tags.slice(0, 30));
    expect(p.caption.droppedHashtags).toEqual(tags.slice(30));
    expect(codes(p)).toContain('hashtags_dropped');
  });

  // G31: this used to publish the cut caption behind a `caption_truncated` notice. An over-limit
  // caption is refused, never cut; the plan still records where the clamp would land.
  it('refuses a 2300-character caption on Instagram but not on LinkedIn', () => {
    const long = 'word '.repeat(460);
    const instagram = plan(draft({ caption: long }), 'instagram');
    expect(instagram.caption.truncated).toBe(true);
    expect(instagram.caption.truncatedAt ?? Number.POSITIVE_INFINITY).toBeLessThanOrEqual(2200);
    expect(checkPublishability(instagram).blockers).toContainEqual({
      reason: 'caption_too_long',
      message:
        'Instagram captions are at most 2200 characters, hashtags included — this one is 2299',
      fix: 'caption',
    });

    const linkedin = plan(draft({ caption: long }), 'linkedin');
    expect(linkedin.caption.truncated).toBe(false);
    expect(blockerReasons(linkedin)).not.toContain('caption_too_long');
  });

  it('counts the hashtags toward the limit: the wire caption is body + tags', () => {
    const body = 'word '.repeat(430).trim();
    expect(blockerReasons(plan(draft({ caption: body }), 'instagram'))).not.toContain(
      'caption_too_long',
    );
    const tagged = plan(draft({ caption: body, hashtags: { high: tags.slice(0, 15) } }));
    expect(checkPublishability(tagged).blockers).toContainEqual({
      reason: 'caption_too_long',
      message:
        'Instagram captions are at most 2200 characters, hashtags included — this one is 2245',
      fix: 'caption',
    });
  });

  it('never refuses a story for its caption: a story sends none', () => {
    const story = plan(
      draft({ formats: ['story'], caption: 'word '.repeat(460), publishingAssets: images(1) }),
    );
    expect(blockerReasons(story)).not.toContain('caption_too_long');
  });

  it('sends exactly what buildPlatformCaption builds', () => {
    const cases: Array<[PublishPlatform, string, HashtagTiers | null]> = [
      ['instagram', 'Fresh out of the oven', { high: ['#pizza'], medium: ['dough'], low: [] }],
      ['instagram', 'word '.repeat(460), { high: tags }],
      ['linkedin', 'word '.repeat(460), { high: tags }],
      ['facebook', '  Weekend special  ', null],
      ['youtube', 'Launch day', { high: tags.slice(0, 20) }],
    ];
    for (const [platform, caption, hashtags] of cases) {
      const p = plan(draft({ formats: ['reel'], caption, hashtags }), platform);
      expect(p.caption.text).toBe(buildPlatformCaption(platform, caption, hashtags));
    }
  });
});

describe('resolvePublishPlan — account', () => {
  const resolveFor = (input: Partial<PublishPlanAccountInput>) =>
    plan(draft({ publishingAssets: images(1) }), 'instagram', { account: account(input) });
  const accountBlocker = (p: PublishPlan) =>
    checkPublishability(p).blockers.find((b) => b.reason === 'account_missing');

  it('publishes to exactly the stamp when it is a connected candidate', () => {
    const p = resolveFor({
      boundAccountId: ACCOUNT_B,
      accounts: [candidate(ACCOUNT_A, 'brand_a'), candidate(ACCOUNT_B, 'brand_b')],
    });
    expect(p.account).toMatchObject({
      status: 'resolved',
      id: ACCOUNT_B,
      handle: 'brand_b',
      candidateCount: 2,
      message: null,
    });
    expect(accountBlocker(p)).toBeUndefined();
  });

  // A2: this used to swap a foreign stamp for the brand's only account at publish time. The
  // single-account stamp is written at creation; at publish a foreign stamp is a question.
  it('never swaps a foreign stamp for the brand single account — it blocks and names the choice', () => {
    const p = resolveFor({
      boundAccountId: ACCOUNT_STALE,
      accounts: [candidate(ACCOUNT_B, 'brand_b')],
    });
    expect(p.account).toMatchObject({ status: 'foreign', id: ACCOUNT_STALE, candidateCount: 1 });
    expect(accountBlocker(p)?.message).toBe(
      "This draft is set to post to an account that is not one of this brand's connected Instagram accounts — choose one of: @brand_b",
    );
  });

  // P1/P4: the list shows a twice-linked account once; a draft stamped with the other link's id
  // read as "not one of this brand's accounts" and offered the very same @handle as the choice.
  it("resolves a stamp on a twin to its account, judged by that link's own connection", () => {
    const twinned = {
      ...candidate(ACCOUNT_B, 'brand_b'),
      needsReauth: false,
      aliases: [{ id: ACCOUNT_STALE, needsReauth: false }],
    };
    const live = resolveFor({ boundAccountId: ACCOUNT_STALE, accounts: [twinned] });
    expect(live.account).toMatchObject({
      status: 'resolved',
      id: ACCOUNT_STALE,
      handle: 'brand_b',
    });

    const dead = resolveFor({
      boundAccountId: ACCOUNT_STALE,
      accounts: [{ ...twinned, aliases: [{ id: ACCOUNT_STALE, needsReauth: true }] }],
    });
    expect(dead.account.status).toBe('needs_reauth');
    expect(accountBlocker(dead)?.message).toBe(
      '@brand_b must be reconnected before it can post — reconnect Instagram in Settings, or choose one of: @brand_b',
    );
  });

  it('never fills a missing stamp with the brand single account at publish', () => {
    const p = resolveFor({ boundAccountId: null, accounts: [candidate(ACCOUNT_B, 'brand_b')] });
    expect(p.account).toMatchObject({ status: 'missing', id: null });
    expect(accountBlocker(p)?.message).toBe(
      'Choose which Instagram account this posts to: @brand_b',
    );
  });

  it('is missing when nothing is connected, and asks to connect', () => {
    const p = resolveFor({ boundAccountId: null, accounts: [] });
    expect(p.account.status).toBe('missing');
    expect(accountBlocker(p)?.message).toBe(
      'No Instagram account is chosen — connect Instagram first',
    );
  });

  // A17: the blocker names the accounts, never "This brand has 2 connected accounts".
  it('names every candidate when no account is chosen', () => {
    const p = resolveFor({
      boundAccountId: null,
      accounts: [candidate(ACCOUNT_A, 'brand_a'), candidate(ACCOUNT_B, 'brand_b')],
    });
    expect(p.account.candidateCount).toBe(2);
    expect(accountBlocker(p)?.message).toBe(
      'Choose which Instagram account this posts to: @brand_a, @brand_b',
    );
  });

  // A9: a candidate that needs reconnecting is never published to, and never offered.
  it('blocks a stamp whose connection needs renewing and offers the healthy ones', () => {
    const p = resolveFor({
      boundAccountId: ACCOUNT_A,
      accounts: [
        { ...candidate(ACCOUNT_A, 'brand_a'), needsReauth: true },
        candidate(ACCOUNT_B, 'brand_b'),
      ],
    });
    expect(p.account).toMatchObject({ status: 'needs_reauth', id: ACCOUNT_A, handle: 'brand_a' });
    expect(accountBlocker(p)?.message).toBe(
      '@brand_a must be reconnected before it can post — reconnect Instagram in Settings, or choose one of: @brand_b',
    );
  });

  it('trusts the stamp only when the candidates were not loaded', () => {
    const p = resolveFor({ boundAccountId: ACCOUNT_A, accounts: null });
    expect(p.account).toMatchObject({ status: 'resolved', id: ACCOUNT_A, candidateCount: null });
  });

  // A16: a bare platform id used to skip the candidate check entirely.
  it('checks a non-UUID stamp against the candidates like any other', () => {
    const p = resolveFor({
      boundAccountId: '17841400000000000',
      accounts: [candidate(ACCOUNT_A, 'brand_a')],
    });
    expect(p.account).toMatchObject({ status: 'foreign', id: '17841400000000000' });
  });

  // G29: null candidates means "not loaded", not "none connected" — so it never says connect.
  it('asks which account, without "connect", when there is no stamp and no candidates loaded', () => {
    const p = resolveFor({ boundAccountId: null, accounts: null });
    expect(p.account).toMatchObject({ status: 'missing', id: null, candidateCount: null });
    expect(accountBlocker(p)?.message).toBe('Choose which Instagram account this draft posts to');
  });

  it('reads "unassigned" as no account', () => {
    expect(resolveFor({ boundAccountId: 'unassigned', accounts: null }).account.status).toBe(
      'missing',
    );
  });

  it('labels an account by handle, a Page by its name, never by id', () => {
    expect(publishAccountLabel({ handle: 'brand_a', displayName: 'Brand A' })).toBe('@brand_a');
    expect(publishAccountLabel({ handle: 'Brand Page', displayName: 'Brand Page' })).toBe(
      'Brand Page',
    );
    expect(publishAccountLabel({ handle: null, displayName: null })).toBe('an unnamed account');
  });

  it('never doubles the @ of a handle stored with one (YouTube)', () => {
    expect(publishAccountLabel({ handle: '@plfidstudio', displayName: 'PL Fid Studio' })).toBe(
      '@plfidstudio',
    );
    expect(publishAccountLabel({ handle: '@plfidstudio', displayName: null })).toBe('@plfidstudio');
  });
});

describe('resolvePublishPlan — cover', () => {
  const video = asset('clip.mp4', { kind: 'video' });

  it('sends the hyperframe cover on an Instagram reel', () => {
    const p = plan(
      draft({
        formats: ['hyperframe'],
        mediaSuggestion: ms({
          hyperframe: hyperframe({
            mp4Status: 'ready',
            mp4Path: 'hf/reel.mp4',
            coverPath: 'hf/cover.png',
            coverImageUrl: 'https://cdn.example.com/hf/cover.png',
            bucket: 'hyperframes',
          }),
        }),
      }),
    );
    expect(p.cover).toEqual({
      source: 'hyperframe',
      url: 'https://cdn.example.com/hf/cover.png',
      bucket: 'hyperframes',
      storagePath: 'hf/cover.png',
      offsetMs: null,
    });
    expect(codes(p)).not.toContain('cover_platform_default');
  });

  it('sends a cover-role publishing asset on an Instagram reel', () => {
    const p = plan(
      draft({
        formats: ['reel'],
        publishingAssets: [video, asset('poster.png', { role: 'cover' })],
      }),
    );
    expect(p.media.map((m) => m.storagePath)).toEqual(['brand-1/clip.mp4']);
    expect(p.cover).toEqual({
      source: 'publishing_asset',
      url: 'https://cdn.example.com/signed/poster.png',
      bucket: 'brand-media',
      storagePath: 'brand-1/poster.png',
      offsetMs: null,
    });
  });

  it('sends a chosen cover URL saved for Instagram', () => {
    const p = plan(
      draft({
        formats: ['reel'],
        publishingAssets: [video],
        savedPublishOptions: { instagram: { thumbnail: { url: 'https://cdn.example.com/c.jpg' } } },
      }),
    );
    expect(p.cover).toMatchObject({ source: 'chosen_url', url: 'https://cdn.example.com/c.jpg' });
  });

  it('lets TikTok pick the frame when no cover was chosen', () => {
    const p = plan(draft({ formats: ['reel'], publishingAssets: [video] }), 'tiktok');
    expect(p.cover).toBeNull();
    expect(codes(p)).toContain('cover_platform_default');
  });

  it('sends a chosen frame offset on TikTok', () => {
    const p = plan(draft({ formats: ['reel'], publishingAssets: [video] }), 'tiktok', {
      publishOptions: { thumbnail: { offsetMs: 1500 } },
    });
    expect(p.cover).toEqual({
      source: 'chosen_frame',
      url: null,
      bucket: null,
      storagePath: null,
      offsetMs: 1500,
    });
    expect(codes(p)).not.toContain('cover_platform_default');
  });
});

describe('captionLooksPromotional', () => {
  it('sees a price or a phone number, not years, dates or counts', () => {
    for (const caption of [
      'Desde $15.000 COP',
      'Precio: 40.000 COP',
      'Solo 20 mil pesos',
      'Escribe al WhatsApp 312 840 4971',
      'Pedidos +57 3128404971',
      'wa.me/573128404971',
      'Llámanos al (601) 555-1234',
    ]) {
      expect(captionLooksPromotional(caption)).toBe(true);
    }
    for (const caption of [
      '5 años tejiendo con el corazón',
      'Temporada 2025-2026',
      'Abierto desde el 12/12/2026',
      'Más de 1500 clientes felices #hechoamano',
      '',
    ]) {
      expect(captionLooksPromotional(caption)).toBe(false);
    }
  });
});

describe('resolvePublishPlan — options', () => {
  const video = asset('clip.mp4', { kind: 'video' });

  it('defaults to the feed and preserves a saved Reels-only choice for scheduled publishing', () => {
    const reel = draft({ formats: ['reel'], publishingAssets: [video] });
    expect(plan(reel).options.shareToFeed).toBe(true);
    const saved = { ...reel, savedPublishOptions: { instagram: { shareToFeed: false } } };
    expect(plan(saved).options.shareToFeed).toBe(false);
    expect(
      plan(saved, 'instagram', { publishOptions: { shareToFeed: true } }).options.shareToFeed,
    ).toBe(true);
    expect(plan(reel, 'facebook').options.shareToFeed).toBeNull();
  });

  it('refuses feed placement on another platform or format', () => {
    for (const p of [
      plan(draft({ formats: ['post'], publishingAssets: images(1) }), 'instagram', {
        publishOptions: { shareToFeed: false },
      }),
      plan(draft({ formats: ['reel'], publishingAssets: [video] }), 'tiktok', {
        publishOptions: { shareToFeed: false },
      }),
    ]) {
      expect(p.unsupportedOptions).toEqual(['shareToFeed']);
      expect(checkPublishability(p).blockers).toContainEqual(
        expect.objectContaining({ reason: 'unsupported_format', fix: 'options' }),
      );
    }
  });

  it('fills the YouTube defaults with the first caption line as the title', () => {
    const p = plan(
      draft({
        formats: ['reel'],
        caption: 'Launch day\nEverything we shipped',
        publishingAssets: [video],
      }),
      'youtube',
    );
    expect(p.options.youtube).toEqual({
      title: 'Launch day',
      privacyStatus: 'public',
      selfDeclaredMadeForKids: false,
    });
    expect(codes(p)).toContain('platform_defaults');
  });

  it("sends a YouTube draft's own title and description, not the caption's first line", () => {
    const p = plan(
      draft({
        formats: ['reel'],
        caption: 'Launch day\nEverything we shipped',
        youtubeTitle: 'Everything we shipped on <launch> day',
        youtubeDescription: 'The full list, in order.',
        publishingAssets: [video],
      }),
      'youtube',
    );
    expect(p.options.youtube?.title).toBe('Everything we shipped on launch day');
    expect(p.caption.text).toBe('The full list, in order.');
  });

  it('keeps the caption first line as the title when a YouTube draft has only a description', () => {
    const p = plan(
      draft({
        formats: ['reel'],
        caption: 'Launch day\nEverything we shipped',
        youtubeDescription: 'The full list.',
        publishingAssets: [video],
      }),
      'youtube',
    );
    expect(p.options.youtube?.title).toBe('Launch day');
    expect(p.caption.text).toBe('The full list.');
  });

  it('never sends a YouTube description on another platform', () => {
    const p = plan(
      draft({
        formats: ['reel'],
        caption: 'Launch day',
        youtubeTitle: 'Title',
        youtubeDescription: 'Description',
        publishingAssets: [video],
      }),
      'instagram',
    );
    expect(p.caption.text).toBe('Launch day');
    expect(p.options.youtube).toBeNull();
  });

  it('reads copy.title and copy.description off a stored row', () => {
    const row = publishPlanDraftFromRow({
      id: 'draft-yt',
      content_json: { copy: { caption: 'c', title: ' T ', description: 'D' } },
      slot_data: null,
    });
    expect(row.youtubeTitle).toBe('T');
    expect(row.youtubeDescription).toBe('D');
    const bare = publishPlanDraftFromRow({
      id: 'draft-bare',
      content_json: { copy: { caption: 'c' } },
      slot_data: null,
    });
    expect(bare.youtubeTitle).toBeNull();
    expect(bare.youtubeDescription).toBeNull();
  });

  it('labels a TikTok post promotional when its caption sells, unless the user chose', () => {
    const selling = draft({
      formats: ['reel'],
      caption: 'Desde $15.000 COP. Escribe QUIERO al WhatsApp 312 840 4971',
      publishingAssets: [video],
    });
    const plain = draft({
      formats: ['reel'],
      caption: '5 años tejiendo',
      publishingAssets: [video],
    });
    expect(plan(selling, 'tiktok').options.tiktok?.isBrandOrganic).toBe(true);
    expect(plan(plain, 'tiktok').options.tiktok?.isBrandOrganic).toBe(false);
    expect(
      plan(selling, 'tiktok', { publishOptions: { promotional: false } }).options.tiktok
        ?.isBrandOrganic,
    ).toBe(false);
    const savedOn = { ...plain, savedPublishOptions: { tiktok: { promotional: true } } };
    expect(plan(savedOn, 'tiktok').options.tiktok?.isBrandOrganic).toBe(true);
    expect(plan(selling, 'tiktok').options.tiktok?.isBrandedContent).toBe(false);
  });

  it('sets a TikTok privacy level on photo posts only', () => {
    const photo = plan(draft({ formats: ['post'], publishingAssets: images(1) }), 'tiktok');
    expect(photo.options.tiktok?.privacyLevel).toBe('PUBLIC_TO_EVERYONE');
    const reel = plan(draft({ formats: ['reel'], publishingAssets: [video] }), 'tiktok');
    expect(reel.options.tiktok?.privacyLevel).toBeNull();
  });

  it('labels a reel AI-generated from provenance or a generated source, and says where it cannot', () => {
    const attached = draft({ formats: ['reel'], publishingAssets: [video] });
    expect(plan(attached, 'tiktok', { mediaGenerated: true }).options.aiGenerated).toBe(true);
    expect(plan(attached, 'tiktok').options.aiGenerated).toBe(false);

    const fromReel = plan(
      draft({
        formats: ['reel'],
        mediaSuggestion: ms({
          reel: {
            url: 'brand-1/reel.mp4',
            bucket: 'reels',
            signedUrl: null,
            thumbnailUrl: null,
            mimeType: null,
          },
        }),
      }),
      'tiktok',
    );
    expect(fromReel.media[0]?.source).toBe('reel');
    expect(fromReel.options.aiGenerated).toBe(true);

    expect(plan(attached, 'instagram', { mediaGenerated: true }).options.aiGenerated).toBe(true);
    const unlabelled = plan(attached, 'linkedin', { mediaGenerated: true });
    expect(unlabelled.options.aiGenerated).toBeNull();
    expect(unlabelled.notices.map((notice) => notice.code)).toContain('ai_label_unavailable');
  });

  it('refuses a first comment on a story', () => {
    const options: PublishOptions = { firstComment: 'Link in bio' };
    const p = plan(draft({ formats: ['story'], publishingAssets: images(1) }), 'instagram', {
      publishOptions: options,
    });
    expect(p.unsupportedOptions).toEqual(['firstComment']);
    expect(p.options.firstComment).toBeNull();
    expect(checkPublishability(p).blockers).toContainEqual(
      expect.objectContaining({ reason: 'unsupported_format', fix: 'options' }),
    );
  });
});

describe('publishPlanDraftFromRow', () => {
  it('maps a persisted content_json row onto the plan input', () => {
    const row = {
      id: 'draft-row-1',
      content_json: {
        content: { format: 'Text', type: 'carousel' },
        copy: {
          caption: 'Three ways to start your morning',
          hashtags: { high: ['#coffee'], medium: ['morning'], low: [] },
        },
        publishingAssets: [
          {
            role: 'primary',
            kind: 'image',
            slideIndex: 0,
            assetId: 'asset-1',
            bucket: 'brand-media',
            storagePath: 'brand-1/one.png',
            storageUrl: 'https://cdn.example.com/signed/one.png',
            mimeType: 'image/png',
            width: 1080,
            height: 1350,
          },
          {
            kind: 'video',
            storagePath: 'brand-1/two.mp4',
            storageUrl: 'https://cdn.example.com/signed/two.mp4',
          },
          { kind: 'audio', storagePath: 'brand-1/three.mp3' },
        ],
        creative: {
          mediaSuggestion: {
            mediaStatus: 'ready',
            url: 'brand-1/generated.png',
            bucket: 'organic-media',
            mimeType: 'image/png',
            width: 1080,
            height: 1080,
            alt: 'A latte on a desk',
            assets: [
              { order: 1, url: 'https://gen.example.com/slide-1.png', mimeType: 'image/png' },
            ],
            reel: {
              url: 'brand-1/reel.mp4',
              bucket: 'reels',
              thumbnailUrl: 'https://gen.example.com/thumb.jpg',
            },
            hyperframe: {
              mp4Path: 'hf/reel.mp4',
              mp4Status: 'rendering',
              coverPath: 'hf/cover.png',
              bucket: 'hyperframes',
            },
          },
        },
        publishOptions: { instagram: { firstComment: 'Which one is yours?' } },
      },
      slot_data: { format: 'post', platform: { name: 'instagram', accountId: ACCOUNT_A } },
    };

    const mapped = publishPlanDraftFromRow(row);
    expect(mapped).toEqual({
      id: 'draft-row-1',
      formats: ['Text', 'carousel', 'post'],
      caption: 'Three ways to start your morning',
      youtubeTitle: null,
      youtubeDescription: null,
      hashtags: { high: ['#coffee'], medium: ['morning'], low: [] },
      publishingAssets: [
        {
          role: 'primary',
          kind: 'image',
          slideIndex: 0,
          assetId: 'asset-1',
          assetVersionId: null,
          bucket: 'brand-media',
          storagePath: 'brand-1/one.png',
          storageUrl: 'https://cdn.example.com/signed/one.png',
          mimeType: 'image/png',
          width: 1080,
          height: 1350,
        },
        {
          role: 'primary',
          kind: 'video',
          slideIndex: null,
          assetId: null,
          assetVersionId: null,
          bucket: null,
          storagePath: 'brand-1/two.mp4',
          storageUrl: 'https://cdn.example.com/signed/two.mp4',
          mimeType: null,
          width: null,
          height: null,
        },
      ],
      mediaSuggestion: {
        mediaStatus: 'ready',
        url: 'brand-1/generated.png',
        assetUrl: null,
        signedUrl: null,
        assetBase64: null,
        bucket: 'organic-media',
        mimeType: 'image/png',
        width: 1080,
        height: 1080,
        alt: 'A latte on a desk',
        assets: [
          {
            order: 1,
            url: 'https://gen.example.com/slide-1.png',
            assetUrl: null,
            signedUrl: null,
            assetBase64: null,
            bucket: null,
            mimeType: 'image/png',
            width: null,
            height: null,
          },
        ],
        reel: {
          url: 'brand-1/reel.mp4',
          bucket: 'reels',
          signedUrl: null,
          thumbnailUrl: 'https://gen.example.com/thumb.jpg',
          mimeType: null,
        },
        hyperframe: {
          mp4Path: 'hf/reel.mp4',
          mp4Url: null,
          mp4Bucket: null,
          mp4Status: null,
          coverPath: 'hf/cover.png',
          coverImageUrl: null,
          bucket: 'hyperframes',
        },
      },
      savedPublishOptions: { instagram: { firstComment: 'Which one is yours?' } },
    });
    // 'Text' names nothing, so content.type answers before the stale slot_data.format.
    const p = plan(mapped);
    expect(p.format).toBe('CAROUSEL');
    expect(p.options.firstComment).toBe('Which one is yours?');
  });

  it('walks formats freshest first: draftSnapshot, content.format, content.type, slot_data.format', () => {
    const row = {
      content_json: { content: { format: 'carousel', type: 'post' } },
      slot_data: { format: 'story', draftSnapshot: { format: 'Reel' } },
    };
    expect(draftFormatCandidates(row)).toEqual(['Reel', 'carousel', 'post', 'story']);
    expect(
      draftFormatCandidates({ content_json: { content: { format: 42 } }, slot_data: null }),
    ).toEqual([]);
    expect(plan(publishPlanDraftFromRow({ id: 'd', ...row })).format).toBe('REEL');
  });

  // A11: one stamp. The slot_data copies are never read, whatever they say.
  it('binds platform_account_id only and ignores "unassigned"', () => {
    expect(
      boundAccountIdFromRow({
        slot_data: { platform: { name: 'instagram', accountId: ACCOUNT_A } },
        platform_account_id: ACCOUNT_B,
      }),
    ).toBe(ACCOUNT_B);
    expect(
      boundAccountIdFromRow({
        slot_data: { platform: { name: 'instagram', accountId: ACCOUNT_A } },
        platform_account_id: null,
      }),
    ).toBeNull();
    expect(
      boundAccountIdFromRow({
        slot_data: { platform: 'instagram' },
        platform_account_id: 'unassigned',
      }),
    ).toBeNull();
  });
});

describe('publishPlanSchema', () => {
  it('parses the plans the resolver produces', () => {
    const plans = [
      resolvePublishPlan({
        draft: draft({ formats: ['carousel'], publishingAssets: images(12) }),
        platform: 'instagram',
        account: account(),
        publishOptions: null,
        mediaGenerated: null,
      }),
      resolvePublishPlan({
        draft: draft({ formats: ['story'], publishingAssets: images(1) }),
        platform: 'instagram',
        account: account({ boundAccountId: null, accounts: [] }),
        publishOptions: { firstComment: 'Link in bio' },
        mediaGenerated: null,
      }),
      resolvePublishPlan({
        draft: draft({ formats: ['post'] }),
        platform: 'linkedin',
        account: account({ accounts: null }),
        publishOptions: null,
        mediaGenerated: null,
      }),
      resolvePublishPlan({
        draft: draft({
          formats: ['reel'],
          publishingAssets: [asset('clip.mp4', { kind: 'video' })],
        }),
        platform: 'youtube',
        account: account(),
        publishOptions: null,
        mediaGenerated: true,
      }),
    ];
    for (const p of plans) {
      expect(publishPlanSchema.safeParse(p).success).toBe(true);
    }
  });
});

describe('a pinned Library version', () => {
  const V1 = '0b6f9a51-1c1e-4d8e-9a77-5f1f8f0d0a01';
  const ASSET = '6c2f5b1e-7d41-4c55-8e4e-8f3c1f2a9b10';
  const placedRow = (publishingAsset: Record<string, unknown>) => ({
    id: 'placed',
    content_json: {
      format: 'POST',
      copy: { caption: 'Version one, as approved' },
      publishingAssets: [publishingAsset],
    },
    slot_data: { format: 'POST' },
  });

  it('sends the placed v1 object and carries its version id, caption untouched', () => {
    const placed = plan(
      publishPlanDraftFromRow(
        placedRow({
          role: 'primary',
          kind: 'image',
          assetId: ASSET,
          assetVersionId: V1,
          bucket: 'media-library',
          storagePath: `brand-1/${ASSET}/v1.png`,
          storageUrl: null,
          mimeType: 'image/png',
        }),
      ),
    );
    expect(placed.media).toHaveLength(1);
    expect(placed.media[0]).toMatchObject({
      source: 'publishing_asset',
      assetId: ASSET,
      assetVersionId: V1,
      bucket: 'media-library',
      storagePath: `brand-1/${ASSET}/v1.png`,
    });
    expect(placed.caption.text).toBe('Version one, as approved');
  });

  it('reads a legacy item that never pinned a version as unpinned (null), never a guess', () => {
    const legacy = plan(
      publishPlanDraftFromRow(
        placedRow({
          role: 'primary',
          kind: 'image',
          assetId: ASSET,
          bucket: 'media-library',
          storagePath: `brand-1/${ASSET}/v1.png`,
        }),
      ),
    );
    expect(legacy.media[0]?.assetVersionId).toBeNull();
  });

  it('gives media with no source a null version', () => {
    const generated = plan(
      draft({
        formats: ['post'],
        mediaSuggestion: ms({ url: 'brand-1/generated.png', bucket: 'gen', mimeType: 'image/png' }),
      }),
    );
    expect(generated.media[0]?.assetVersionId).toBeNull();
  });

  it('parses a plan serialized before the field existed, as unpinned', () => {
    const current = plan(
      draft({ formats: ['post'], publishingAssets: [asset('one.png', { assetVersionId: V1 })] }),
    );
    const { assetVersionId: _dropped, ...older } = current.media[0] as Record<string, unknown>;
    const parsed = publishPlanSchema.parse({ ...current, media: [older] });
    expect(parsed.media[0]?.assetVersionId).toBeNull();
  });
});

describe('retargetDraftPlatformRow', () => {
  const slotData = {
    day: 'mon',
    platform: { name: 'instagram', accountId: 'old' },
    draftSnapshot: { format: 'Reel', platforms: ['instagram'], targetAccountId: 'old' },
  };

  // A11: the account lives in the column only; every slot_data copy is removed.
  it('rewrites the platform everywhere and the account in the column only', () => {
    expect(retargetDraftPlatformRow(slotData, 'facebook', ACCOUNT_B)).toEqual({
      platform: 'facebook',
      platform_account_id: ACCOUNT_B,
      slot_data: {
        day: 'mon',
        platform: { name: 'facebook' },
        draftSnapshot: { format: 'Reel', platforms: ['facebook'] },
      },
    });
  });

  it('drops the old account everywhere when the new one is not chosen yet', () => {
    expect(retargetDraftPlatformRow(slotData, 'facebook', null)).toEqual({
      platform: 'facebook',
      platform_account_id: null,
      slot_data: {
        day: 'mon',
        platform: { name: 'facebook' },
        draftSnapshot: { format: 'Reel', platforms: ['facebook'] },
      },
    });
  });

  it('keeps a bare-string slot_data.platform a string and invents no snapshot', () => {
    expect(retargetDraftPlatformRow({ platform: 'instagram' }, 'tiktok', ACCOUNT_A)).toEqual({
      platform: 'tiktok',
      platform_account_id: ACCOUNT_A,
      slot_data: { platform: 'tiktok' },
    });
  });

  it('requires accountId with a platform change, and takes an account pick alone', () => {
    expect(plannerDraftFieldPatchSchema.safeParse({ platform: 'facebook' }).success).toBe(false);
    expect(
      plannerDraftFieldPatchSchema.safeParse({ platform: 'facebook', accountId: null }).success,
    ).toBe(true);
    expect(plannerDraftFieldPatchSchema.safeParse({ accountId: ACCOUNT_B }).success).toBe(true);
  });
});

describe('a post whose image failed to generate', () => {
  it('never falls back to text: blocks as Facebook with no image attached', () => {
    const plan = resolvePublishPlan({
      draft: publishPlanDraftFromRow({
        id: 'd-failed',
        content_json: {
          content: { format: 'post' },
          copy: { caption: 'Closed Monday.' },
          creative: { mediaSuggestion: { mediaStatus: 'failed' } },
        },
        slot_data: null,
      }),
      platform: 'facebook',
      account: { boundAccountId: 'acct', accounts: null },
      publishOptions: null,
      mediaGenerated: null,
    });
    expect(plan.verb).toBe('post');
    const missing = checkPublishability(plan).blockers.find((b) => b.reason === 'media_missing');
    expect(missing?.message).toStartWith('Facebook: no image attached');
  });
});

describe('a post whose selected media lost its file', () => {
  it('blocks on Facebook instead of posting the caption alone', () => {
    const p = plan(
      draft({
        formats: ['post'],
        publishingAssets: [asset('gone.png', { storagePath: null, storageUrl: null })],
      }),
      'facebook',
    );
    expect(p.verb).toBe('post');
    expect(blockerReasons(p)).toContain('media_missing');
  });
});

describe('alt text on a generated image', () => {
  const plan = (platform: 'linkedin' | 'tiktok') =>
    resolvePublishPlan({
      draft: publishPlanDraftFromRow({
        id: 'd-alt',
        content_json: {
          content: { format: 'post' },
          copy: { caption: 'Hello' },
          creative: {
            mediaSuggestion: { mediaStatus: 'ready', url: 'b/gen.png', alt: 'A margherita' },
          },
        },
        slot_data: null,
      }),
      platform,
      account: { boundAccountId: 'acct', accounts: null },
      publishOptions: null,
      mediaGenerated: null,
    });

  it('is sent where the platform has a field for it', () => {
    expect(plan('linkedin').options.altText).toBe('A margherita');
  });

  it('is not claimed for TikTok, whose photo API has none', () => {
    expect(plan('tiktok').options.altText).toBeNull();
  });
});

/**
 * Four keys spell a draft's format and the walk used to take the freshest that named one — so a
 * Story in one key and a Post in another published as whichever happened to be fresher. A
 * disagreement is now a question for the user, not a guess.
 */
describe('resolvePlacement — every key must agree', () => {
  const formatBlockers = (p: PublishPlan) =>
    checkPublishability(p).blockers.filter((b) => b.fix === 'format');

  it('pauses a draft whose keys say Story and Post, asking for the choice', () => {
    expect(resolvePlacement(['Story', 'FeedPost'])).toMatchObject({
      kind: 'conflict',
      formats: ['STORY', 'POST'],
    });
    const p = plan(draft({ formats: ['Story', 'FeedPost'] }));
    expect(p.formatConflict).toEqual({ formats: ['STORY', 'POST'], unreadable: [] });
    const [blocker] = formatBlockers(p);
    expect(blocker?.reason).toBe('unsupported_format');
    expect(blocker?.message).toContain('Story or Post');
  });

  it('passes a draft whose keys all name the same format', () => {
    expect(resolvePlacement(['STORY', 'Story', 'historia', 'stories'])).toEqual({
      kind: 'format',
      format: 'STORY',
      isHyperframe: false,
    });
    const p = plan(draft({ formats: ['STORY', 'Story', 'Text', 'story'] }));
    expect(p.verb).toBe('story');
    expect(p.formatConflict).toBeNull();
    expect(formatBlockers(p)).toEqual([]);
  });

  it('pauses a draft where an unreadable word sits beside a real format — the choice is unproven', () => {
    expect(resolvePlacement(['estado', 'Text', 'post'])).toMatchObject({
      kind: 'conflict',
      formats: ['POST'],
      unreadable: ['estado'],
    });
    const p = plan(draft({ formats: ['estado', 'post'] }));
    expect(p.unresolvedFormat).toBeNull();
    const blockers = formatBlockers(p);
    expect(blockers).toHaveLength(1);
    expect(blockers[0]?.message).toContain('"estado"');
    expect(blockers[0]?.message).toContain('Story or Post');
  });

  it('treats spellings of the same publish format as agreement (reel / video / hyperframe)', () => {
    expect(resolvePlacement(['Reel', 'video', 'HyperFrame'])).toMatchObject({
      kind: 'format',
      format: 'REEL',
    });
    expect(formatBlockers(plan(draft({ formats: ['Reel', 'video'] })))).toEqual([]);
  });

  it('derives from the media when every key is blank, unblocked by format', () => {
    expect(resolvePlacement(['', 'Text', null, undefined])).toEqual({ kind: 'blank' });
    expect(resolvePlacement([])).toEqual({ kind: 'blank' });
    const p = plan(draft({ formats: ['Text', ''] }));
    expect(p.format).toBe('POST');
    expect(p.formatConflict).toBeNull();
    expect(formatBlockers(p)).toEqual([]);
  });

  it('plans a blank draft carrying one video as a reel, not a blocked post', () => {
    const p = plan(
      draft({ formats: ['Text'], publishingAssets: [asset('clip.mp4', { kind: 'video' })] }),
    );
    expect(p.format).toBe('REEL');
    expect(p.verb).toBe('reel');
    expect(p.media.map((item) => item.kind)).toEqual(['video']);
    expect(checkPublishability(p).blockers).toEqual([]);
  });

  it('plans a blank draft with a generated reel as a reel', () => {
    const p = plan(
      draft({
        mediaSuggestion: ms({
          reel: {
            url: 'brand-1/reel.mp4',
            bucket: 'reels',
            signedUrl: null,
            thumbnailUrl: null,
            mimeType: 'video/mp4',
          },
        }),
      }),
    );
    expect(p.format).toBe('REEL');
  });

  it('plans a blank draft with several images as a carousel, and one image as a post', () => {
    expect(plan(draft({ publishingAssets: images(3) })).format).toBe('CAROUSEL');
    expect(plan(draft({ mediaSuggestion: ms({ assets: generatedSlides(3) }) })).format).toBe(
      'CAROUSEL',
    );
    expect(plan(draft({ publishingAssets: images(1) })).format).toBe('POST');
  });
});

describe('withPlacement — one write reaches every key the reader walks', () => {
  const rowOf = (content_json: unknown, slot_data: unknown) => ({
    id: 'd',
    content_json,
    slot_data,
  });
  const merged = (row: ReturnType<typeof rowOf>, format: Parameters<typeof withPlacement>[1]) => ({
    ...row,
    ...withPlacement(row, format),
  });

  it('round-trips: a conflicted row resolves to the written format, unblocked', () => {
    const row = rowOf(
      { content: { format: 'FeedPost', type: 'post', cta: 'Shop now' } },
      { format: 'post', draftSnapshot: { format: 'Story', caption: 'kept' } },
    );
    const fixed = merged(row, 'STORY');
    expect(resolvePlacement(draftFormatCandidates(fixed))).toEqual({
      kind: 'format',
      format: 'STORY',
      isHyperframe: false,
    });
    expect(formatBlockersOf(fixed)).toEqual([]);
    // Everything beside the format survives.
    expect(fixed.content_json).toMatchObject({ content: { cta: 'Shop now' } });
    expect(fixed.slot_data).toMatchObject({ draftSnapshot: { caption: 'kept' } });
  });

  it('round-trips every format, and keeps a spelling that already agrees (HyperFrame stays)', () => {
    for (const format of ['POST', 'REEL', 'CAROUSEL', 'STORY'] as const) {
      const row = rowOf({ content: { format: 'HyperFrame', type: 'hyperframe' } }, null);
      expect(resolvePlacement(draftFormatCandidates(merged(row, format)))).toMatchObject({
        kind: 'format',
        format,
      });
    }
    const reel = rowOf({ content: { format: 'HyperFrame', type: 'hyperframe' } }, null);
    expect(withPlacement(reel, 'REEL')).toEqual({});
  });

  it('writes content.format on a row that names nothing, and never mints a snapshot', () => {
    const row = rowOf(null, { platform: 'instagram' });
    const patch = withPlacement(row, 'STORY');
    expect(patch).toEqual({ content_json: { content: { format: 'STORY' } } });
    expect(resolvePlacement(draftFormatCandidates(merged(row, 'STORY')))).toMatchObject({
      format: 'STORY',
    });
  });

  const formatBlockersOf = (row: ReturnType<typeof rowOf>) =>
    checkPublishability(plan(publishPlanDraftFromRow(row))).blockers.filter(
      (b) => b.fix === 'format',
    );
});

/**
 * `content.type` is the generator's raw post type (calendarGenerator writes `brief.postType`:
 * reel, carousel, post, story, linkedin_post, video, short, static, hyperframe), not a placement
 * field. A type the matcher cannot read is ignored; a readable one that names a different format
 * from the format keys still disagrees.
 */
describe('resolvePlacement — content.type is a hint, not a placement field', () => {
  const rowPlan = (content: Record<string, unknown>, slot_data: unknown = null) =>
    plan(publishPlanDraftFromRow({ id: 'd', content_json: { content }, slot_data }));
  const formatBlockers = (p: PublishPlan) =>
    checkPublishability(p).blockers.filter((b) => b.fix === 'format');

  it('does not pause a real generator pair whose type the matcher cannot read', () => {
    for (const type of ['tweet', 'thread', 'short']) {
      const p = rowPlan({ format: 'FeedPost', type });
      expect(p.format).toBe('POST');
      expect(p.formatConflict).toBeNull();
      expect(p.unresolvedFormat).toBeNull();
      expect(formatBlockers(p)).toEqual([]);
    }
  });

  it('treats an unreadable type with no format key as blank, not an unknown format', () => {
    const p = rowPlan({ format: 'Text', type: 'tweet' });
    expect(p.unresolvedFormat).toBeNull();
    expect(formatBlockers(p)).toEqual([]);
  });

  it('still pauses when a readable type names a different format from the format keys', () => {
    const p = rowPlan({ format: 'FeedPost', type: 'reel' });
    expect(p.formatConflict).toEqual({ formats: ['POST', 'REEL'], unreadable: [] });
    expect(formatBlockers(p)).toHaveLength(1);
  });

  it('agrees on every generator pair calendarGenerator writes', () => {
    const pairs = [
      ['Reel', 'reel'],
      ['Story', 'story'],
      ['Carousel', 'carousel'],
      ['LinkedInPost', 'linkedin_post'],
      ['Video', 'video'],
      ['HyperFrame', 'hyperframe'],
      ['FeedPost', 'post'],
      ['FeedPost', 'static'],
      ['FeedPost', 'short'],
    ] as const;
    for (const [format, type] of pairs) {
      expect(formatBlockers(rowPlan({ format, type }))).toEqual([]);
    }
  });

  it('still pauses an unreadable word in a format key beside a real format', () => {
    const p = rowPlan({ format: 'FeedPost', type: 'post' }, { format: 'estado' });
    expect(p.formatConflict).toEqual({ formats: ['POST'], unreadable: ['estado'] });
  });

  it('withPlacement leaves an unreadable type alone and rewrites a readable one that disagrees', () => {
    const tweet = {
      id: 'd',
      content_json: { content: { format: 'FeedPost', type: 'tweet' } },
      slot_data: null,
    };
    expect(withPlacement(tweet, 'STORY')).toEqual({
      content_json: { content: { format: 'STORY', type: 'tweet' } },
    });
    const reel = {
      id: 'd',
      content_json: { content: { format: 'Reel', type: 'reel' } },
      slot_data: null,
    };
    expect(withPlacement(reel, 'POST')).toEqual({
      content_json: { content: { format: 'POST', type: 'POST' } },
    });
  });
});

describe('Instagram aspect ratio — refused before it is sent, never fitted', () => {
  const sized = (name: string, width: number, height: number) =>
    asset(name, { width, height, mimeType: 'image/jpeg' });

  it('blocks a feed post whose image is 9:16, naming the range and what to do', () => {
    const p = plan(
      draft({ formats: ['post'], publishingAssets: [sized('tall.jpg', 1080, 1920)] }),
      'instagram',
    );
    // The image is still the one the person chose: nothing crops or pads it.
    expect(p.media[0]).toMatchObject({ width: 1080, height: 1920 });
    expect(p.notices.map((n) => n.code)).not.toContain('aspect_out_of_range');
    const blocker = checkPublishability(p).blockers.find(
      (b) => b.reason === 'media_aspect_out_of_range',
    );
    expect(blocker?.fix).toBe('media');
    expect(blocker?.message).toBe(
      'Instagram does not take the proportion of this image (9:16): use one between 4:5 (portrait) and 1.91:1 (landscape). Change the image; it does not post until you do',
    );
  });

  it('names the carousel slide that is out of range', () => {
    const p = plan(
      draft({
        formats: ['carousel'],
        publishingAssets: [
          sized('a.jpg', 1080, 1350),
          sized('b.jpg', 1080, 1920),
          sized('c.jpg', 1080, 1080),
        ],
      }),
      'instagram',
    );
    expect(instagramAspectIssue(p)).toEqual({
      position: 2,
      width: 1080,
      height: 1920,
      ratio: '9:16',
      min: '4:5',
      max: '1.91:1',
    });
    expect(checkPublishability(p).blockers.map((b) => b.message)).toContainEqual(
      expect.stringContaining('the proportion of slide 2 (9:16)'),
    );
  });

  it('blocks a generated image wider than 1.91:1', () => {
    const p = plan(
      draft({
        formats: ['post'],
        mediaSuggestion: ms({ url: 'brand-1/gen/wide.png', width: 2048, height: 768 }),
      }),
      'instagram',
    );
    expect(instagramAspectIssue(p)?.ratio).toBe('8:3');
    expect(blockerReasons(p)).toContain('media_aspect_out_of_range');
  });

  it.each([
    [1080, 1350],
    [1080, 1080],
    [1910, 1000],
  ])('lets %ix%i through', (width, height) => {
    const p = plan(
      draft({ formats: ['post'], publishingAssets: [sized('ok.jpg', width, height)] }),
      'instagram',
    );
    expect(blockerReasons(p)).not.toContain('media_aspect_out_of_range');
  });

  it('does not judge an image whose size is unknown (the backend measures it)', () => {
    const p = plan(
      draft({ formats: ['post'], publishingAssets: [asset('photo.jpg')] }),
      'instagram',
    );
    expect(instagramAspectIssue(p)).toBeNull();
    expect(checkPublishability(p).publishable).toBe(true);
  });

  it('leaves other platforms and Instagram stories alone', () => {
    const tall = [sized('tall.jpg', 1080, 1920)];
    expect(
      blockerReasons(plan(draft({ formats: ['post'], publishingAssets: tall }), 'facebook')),
    ).not.toContain('media_aspect_out_of_range');
    expect(
      blockerReasons(plan(draft({ formats: ['story'], publishingAssets: tall }), 'instagram')),
    ).not.toContain('media_aspect_out_of_range');
  });

  it('labels a proportion people recognise, else the pixel size', () => {
    expect(aspectRatioLabel(1080, 1920)).toBe('9:16');
    expect(aspectRatioLabel(720, 1280)).toBe('9:16');
    expect(aspectRatioLabel(1600, 900)).toBe('16:9');
    expect(aspectRatioLabel(2048, 768)).toBe('8:3');
    expect(aspectRatioLabel(701, 1499)).toBe('701×1499');
  });
});
