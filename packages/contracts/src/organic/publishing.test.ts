import { describe, expect, it } from 'bun:test';

import {
  CAPTION_MAX_ANY_PLATFORM,
  captionLimits,
  carouselLimits,
  mediaTransportFor,
  organicPlatformSchema,
  PLATFORM_CAPABILITIES,
  publishEventSchema,
  publishErrorCodeSchema,
  publishFailureNoticeSchema,
  publishPlatformSchema,
  publishResultSchema,
  supportsFormat,
  toPublishPlatform,
} from './publishing';

describe('publish platform capabilities', () => {
  it("caps carousels at each platform's real child limit", () => {
    expect(carouselLimits('instagram')).toEqual({ min: 2, max: 10, videoSlides: true });
    expect(carouselLimits('facebook')).toEqual({ min: 2, max: 10, videoSlides: false });
    expect(carouselLimits('linkedin')).toEqual({ min: 2, max: 20, videoSlides: false });
    expect(carouselLimits('tiktok')).toEqual({ min: 2, max: 35, videoSlides: false });
  });

  it('publishes text-only posts on Facebook, LinkedIn and X alone', () => {
    const textPlatforms = Object.entries(PLATFORM_CAPABILITIES)
      .filter(([, capability]) => capability.textPost)
      .map(([platform]) => platform);
    expect(textPlatforms).toEqual(['facebook', 'linkedin', 'x']);
  });

  it('marks LinkedIn as the only byte-transport platform', () => {
    expect(PLATFORM_CAPABILITIES.instagram.mediaTransport).toBe('url');
    expect(PLATFORM_CAPABILITIES.facebook.mediaTransport).toBe('url');
    expect(PLATFORM_CAPABILITIES.linkedin.mediaTransport).toBe('bytes');
    // TikTok's Business Organic API client is URL-pull on BOTH endpoints — no FILE_UPLOAD,
    // no chunking — so its transport is uniform across formats.
    expect(mediaTransportFor('tiktok', 'REEL')).toBe('url');
    expect(mediaTransportFor('tiktok', 'POST')).toBe('url');
    expect(mediaTransportFor('tiktok', 'CAROUSEL')).toBe('url');
    expect(mediaTransportFor('instagram', 'REEL')).toBe('url');
    expect(mediaTransportFor('linkedin', 'POST')).toBe('bytes');
  });

  it('derives the publishable set as a strict subset of the organic vocabulary', () => {
    const canonical = new Set<string>(organicPlatformSchema.options);
    for (const platform of publishPlatformSchema.options) {
      expect(canonical.has(platform)).toBe(true);
    }
    expect(publishPlatformSchema.options.length).toBeLessThan(canonical.size);
    // The gap is the point: these plan but do not publish. YouTube left this list on
    // 2026-09-07 and X on 2026-10-06 when their publishers shipped — which is the only way a
    // platform may leave it.
    for (const unpublishable of ['threads'] as const) {
      expect(canonical.has(unpublishable)).toBe(true);
      expect(publishPlatformSchema.safeParse(unpublishable).success).toBe(false);
    }
    // Every publishable platform has capabilities declared for it.
    for (const platform of publishPlatformSchema.options) {
      expect(PLATFORM_CAPABILITIES[platform]).toBeDefined();
    }
  });

  it('supports all three formats on every platform with a feed', () => {
    for (const platform of ['instagram', 'facebook', 'linkedin', 'tiktok'] as const) {
      for (const format of ['POST', 'REEL', 'CAROUSEL'] as const) {
        expect(supportsFormat(platform, format)).toBe(true);
      }
    }
    // YouTube is the exception and must stay one: a video IS the post, so a still image or a
    // carousel has nowhere to go. These refuse with `unsupported_format` at the boundary
    // rather than being mapped onto a one-frame video.
    expect(supportsFormat('youtube', 'REEL')).toBe(true);
    expect(supportsFormat('youtube', 'POST')).toBe(false);
    expect(supportsFormat('youtube', 'CAROUSEL')).toBe(false);
  });

  it('publishes a story to Instagram only', () => {
    expect(supportsFormat('instagram', 'STORY')).toBe(true);
    for (const platform of ['facebook', 'linkedin', 'tiktok', 'youtube'] as const) {
      expect(supportsFormat(platform, 'STORY')).toBe(false);
    }
  });
});

describe('publish event schema', () => {
  it('accepts a started event', () => {
    expect(
      publishEventSchema.safeParse({ type: 'started', platform: 'linkedin', format: 'CAROUSEL' })
        .success,
    ).toBe(true);
  });

  it('accepts a LinkedIn chunked-upload progress event', () => {
    expect(
      publishEventSchema.safeParse({
        type: 'processing',
        platform: 'linkedin',
        stage: 'upload_chunk',
        attempt: 2,
      }).success,
    ).toBe(true);
  });

  it('accepts a Meta container-polling progress event', () => {
    expect(
      publishEventSchema.safeParse({
        type: 'processing',
        platform: 'instagram',
        stage: 'polling',
        attempt: 0,
        statusCode: 'FINISHED',
        containerId: 'c-1',
      }).success,
    ).toBe(true);
  });

  it('rejects an unknown stage', () => {
    expect(
      publishEventSchema.safeParse({
        type: 'processing',
        platform: 'facebook',
        stage: 'teleporting',
      }).success,
    ).toBe(false);
  });

  it('rejects a failed event carrying an uncatalogued error code', () => {
    expect(
      publishEventSchema.safeParse({ type: 'failed', error: 'boom', code: 'kaboom' }).success,
    ).toBe(false);
  });

  it('accepts the LinkedIn-specific media_upload_failed code', () => {
    expect(
      publishEventSchema.safeParse({ type: 'failed', error: 'boom', code: 'media_upload_failed' })
        .success,
    ).toBe(true);
  });
});

describe('publish result schema', () => {
  it('is platform-agnostic', () => {
    const parsed = publishResultSchema.safeParse({
      postId: 'urn:li:share:7301',
      format: 'CAROUSEL',
      platform: 'linkedin',
      accountId: 'urn:li:organization:2414183',
    });
    expect(parsed.success).toBe(true);
  });
});

// What a failed draft carries for the brand to read (content_json.publishFailure).
describe('publish failure notice schema', () => {
  const notice = {
    kind: 'connection_expired',
    action: 'reconnect',
    platform: 'tiktok',
    locale: 'es',
    reason: 'Reconecta TikTok: la conexión venció.',
  };

  it('accepts a notice in the brand language', () => {
    expect(publishFailureNoticeSchema.safeParse(notice).success).toBe(true);
  });

  it('refuses a notice with no reason, an unknown kind or a language the brand cannot have', () => {
    expect(publishFailureNoticeSchema.safeParse({ ...notice, reason: '' }).success).toBe(false);
    expect(publishFailureNoticeSchema.safeParse({ ...notice, kind: 'oops' }).success).toBe(false);
    // A file outside the platform's limits, refused before anything is sent.
    expect(publishErrorCodeSchema.safeParse('media_out_of_spec').success).toBe(true);
    // The platform failed on its own side (a temporary fault that outlasted the retries, or a
    // refusal it does not explain): the post is rescheduled, nothing on it needs fixing.
    expect(
      publishFailureNoticeSchema.safeParse({ ...notice, kind: 'platform_error', action: 'reschedule' })
        .success,
    ).toBe(true);
    expect(publishFailureNoticeSchema.safeParse({ ...notice, locale: 'fr' }).success).toBe(false);
  });
});

describe('caption capabilities', () => {
  it('carries each platform its own real caption ceiling', () => {
    expect(captionLimits('instagram')).toEqual({ maxLength: 2200, maxHashtags: 30 });
    expect(captionLimits('linkedin')).toEqual({ maxLength: 3000, maxHashtags: 30 });
    expect(captionLimits('facebook')).toEqual({ maxLength: 63206, maxHashtags: 30 });
    expect(captionLimits('tiktok')).toEqual({ maxLength: 2200, maxHashtags: 30 });
  });

  it('exposes a widest-of-all bound that no platform exceeds', () => {
    for (const platform of ['instagram', 'facebook', 'linkedin', 'tiktok'] as const) {
      expect(captionLimits(platform).maxLength).toBeLessThanOrEqual(CAPTION_MAX_ANY_PLATFORM);
    }
    // And it is actually one of them, not an invented number.
    expect(CAPTION_MAX_ANY_PLATFORM).toBe(captionLimits('facebook').maxLength);
  });
});

describe('toPublishPlatform', () => {
  it('narrows known platform names, case- and whitespace-insensitively', () => {
    expect(toPublishPlatform('instagram')).toBe('instagram');
    expect(toPublishPlatform('LinkedIn')).toBe('linkedin');
    expect(toPublishPlatform('  facebook ')).toBe('facebook');
    expect(toPublishPlatform('TikTok')).toBe('tiktok');
  });

  it('returns null for platforms we cannot publish to', () => {
    // threads stays unpublishable: drafts and integrations carry it, but no publisher is
    // registered, so it must not resolve to a publish platform.
    expect(toPublishPlatform('threads')).toBeNull();
    // youtube resolves since its publisher shipped 2026-09-07, x since 2026-10-06.
    expect(toPublishPlatform('YouTube')).toBe('youtube');
    expect(toPublishPlatform('X')).toBe('x');
    expect(toPublishPlatform('')).toBeNull();
    expect(toPublishPlatform(undefined)).toBeNull();
    expect(toPublishPlatform(null)).toBeNull();
  });
});
