'use client';

import { resolveOrganicImageUrl } from '@continuum/contracts';
import Image from 'next/image';
import { useTranslations } from 'next-intl';
import * as React from 'react';
import { ImageOff, Play } from '@/components/icons';
import { VideoStill } from '@/components/media/VideoStill';
import {
  clearDraftMediaMissing,
  reportDraftMediaMissing,
  useDraftMediaFailedUrl,
} from '@/components/organic/hooks/useDraftMediaMissing';
import { useDraftWithFreshMediaState } from '@/components/organic/hooks/useDraftWithFreshMedia';
import { Button } from '@/components/ui/button';
import { isPostPlatform, POST_PLATFORMS } from '@/lib/organic/postPlatforms';
import { useCalendarStore } from '@/lib/organic/store';
import { cn } from '@/lib/utils';
import type { OrganicCalendarDraft } from './types';

function hasText(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0;
}

export type DraftMediaKind = 'image' | 'video';

export type ResolvedDraftMedia = {
  /** The renderable URL — a signed storage URL, or a base64 512px mockup for images. */
  url: string;
  kind: DraftMediaKind;
  /** Poster frame for a video, when one is known. Always `null` for an image. */
  poster: string | null;
};

/** The reel's poster, when the attach boundary carried the library's thumbnail through. */
function resolveReelPoster(draft: OrganicCalendarDraft): string | null {
  const thumbnail = draft.mediaSuggestion?.reel?.thumbnailUrl;
  return hasText(thumbnail) ? thumbnail.trim() : null;
}

/**
 * The ONE draft → renderable-media resolver, shared by the calendar card, the list
 * row and the post preview. It is video-aware on purpose: every earlier resolver
 * filtered to `kind === 'image'` and never read `mediaSuggestion.reel`, so an
 * attached video resolved to nothing and its surface rendered an empty placeholder.
 *
 * Precedence mirrors the publish path (`stageMediaForPublish`): durable
 * publishingAssets first, then the generated reel, then the shared image resolver,
 * and a HyperFrames cover last (its own player owns the composition itself).
 */
export function resolveDraftMedia(draft: OrganicCalendarDraft): ResolvedDraftMedia | null {
  const published = [...(draft.publishingAssets ?? [])]
    .filter((asset) => hasText(asset.storageUrl))
    .sort((a, b) => (a.slideIndex ?? 999) - (b.slideIndex ?? 999));
  const primary = published[0];
  if (primary) {
    return primary.kind === 'video'
      ? { url: primary.storageUrl.trim(), kind: 'video', poster: resolveReelPoster(draft) }
      : { url: primary.storageUrl.trim(), kind: 'image', poster: null };
  }

  const reel = draft.mediaSuggestion?.reel;
  if (reel?.generated && hasText(reel.signedUrl)) {
    return { url: reel.signedUrl.trim(), kind: 'video', poster: resolveReelPoster(draft) };
  }

  const imageUrl = resolveOrganicImageUrl(draft.mediaSuggestion);
  if (imageUrl) return { url: imageUrl, kind: 'image', poster: null };

  const cover = draft.mediaSuggestion?.hyperframe?.coverImageUrl;
  if (hasText(cover)) return { url: cover.trim(), kind: 'image', poster: null };

  return null;
}

/**
 * Image-only view of the resolver, for the surfaces still rendering into an `<img>`.
 * A video degrades to its poster rather than putting an MP4 in an image tag.
 */
export function resolveDraftMediaAssetUrl(draft: OrganicCalendarDraft): string | null {
  const media = resolveDraftMedia(draft);
  if (!media) return null;
  return media.kind === 'image' ? media.url : media.poster;
}

/**
 * The draft's primary media as stored, for remembering that it failed to load: the asset's
 * storage path, else the URL without its signature (each re-sign mints a new query string
 * for the same object). `null` when the draft has no media to fail.
 */
export function draftMediaIdentity(draft: OrganicCalendarDraft): string | null {
  const stored = [...(draft.publishingAssets ?? [])]
    .filter((asset) => hasText(asset.storagePath))
    .sort((a, b) => (a.slideIndex ?? 999) - (b.slideIndex ?? 999))[0];
  if (stored && hasText(stored.storagePath)) return `path:${stored.storagePath.trim()}`;
  const url = resolveDraftMediaAssetUrl(draft) ?? draft.mediaSuggestion?.hyperframe?.coverImageUrl;
  return hasText(url) ? `url:${url.trim().split('?')[0]}` : null;
}

/** The draft's image is gone: say so and offer the way back, instead of a blank tile. */
export function DraftMediaMissing({
  aspectClass,
  className,
  onReattach,
  probeUrl,
  onProbeLoaded,
}: {
  aspectClass: string;
  className?: string;
  onReattach: () => void;
  /** The URL that failed. Each time the tile mounts it is tried once more, off-screen. */
  probeUrl?: string;
  /** The probe loaded: the failure was transient, and the image can show again. */
  onProbeLoaded?: () => void;
}) {
  const uiText = useTranslations('organic');
  React.useEffect(() => {
    if (!probeUrl || !onProbeLoaded) return;
    const probe = new window.Image();
    let active = true;
    probe.onload = () => {
      if (active) onProbeLoaded();
    };
    probe.src = probeUrl;
    return () => {
      active = false;
      probe.onload = null;
    };
  }, [probeUrl, onProbeLoaded]);
  return (
    <div
      data-testid="draft-media-missing"
      className={cn('relative overflow-hidden bg-muted/60', aspectClass, className)}
    >
      <div className="absolute inset-0 flex flex-col items-center justify-center gap-1 p-2 text-center">
        <ImageOff aria-hidden className="size-4 text-warning" />
        <p className="text-2xs font-semibold text-foreground">{uiText('draftMedia.missing')}</p>
        <p className="line-clamp-2 text-3xs text-muted-foreground">
          {uiText('draftMedia.missingDescription')}
        </p>
        <Button
          type="button"
          size="xs"
          variant="outline"
          onClick={(event) => {
            // The tile sits inside the card's own button and hover trigger.
            event.stopPropagation();
            onReattach();
          }}
        >
          {uiText('draftMedia.reattach')}
        </Button>
      </div>
    </div>
  );
}

export function hasDraftMedia(draft: OrganicCalendarDraft): boolean {
  return resolveDraftMedia(draft) !== null;
}

export function resolveFormatAspectClass(format: string): string {
  const f = (format ?? '').toLowerCase();
  if (f === 'hyperframe') return 'aspect-video';
  if (f === 'reel' || f === 'video') return 'aspect-[4/5]';
  if (f === 'story') return 'aspect-[9/16]';
  return 'aspect-square';
}

export type DraftHyperframeCover = {
  coverImageUrl?: string | null;
  coverBase64?: string | null;
  coverPath?: string | null;
  bucket?: string | null;
};

export function isHyperframeDraft(draft: OrganicCalendarDraft): boolean {
  return (draft.format ?? '').toLowerCase() === 'hyperframe';
}

export function resolveDraftHyperframeCover(
  draft: OrganicCalendarDraft,
): DraftHyperframeCover | null {
  const hf = draft.mediaSuggestion?.hyperframe;
  if (!hf) return null;
  // A re-signable cover is one with a live signed URL or a durable storage path
  // (re-signed on load). Base64 covers are intentionally not considered — base64
  // must never render in the calendar UI.
  const hasCover = hasText(hf.coverImageUrl) || hasText(hf.coverPath);
  if (!hasCover) return null;
  return {
    coverImageUrl: hf.coverImageUrl ?? null,
    coverBase64: hf.coverBase64 ?? null,
    coverPath: hf.coverPath ?? null,
    bucket: hf.bucket ?? null,
  };
}

function resolveHyperframeCoverUrl(cover: DraftHyperframeCover): string | null {
  if (hasText(cover.coverImageUrl)) return cover.coverImageUrl.trim();
  return null;
}

export function DraftCardMedia({
  draft: persistedDraft,
  aspectClass = 'aspect-square',
  className,
  sizes = '280px',
  onReattach,
}: {
  draft: OrganicCalendarDraft;
  aspectClass?: string;
  className?: string;
  sizes?: string;
  /** Where "Reattach" goes. Defaults to opening the draft in the editor, where media is attached. */
  onReattach?: () => void;
}) {
  // Unconditional and first: a persisted draft carries an expired signed URL, which
  // resolves to nothing and renders the gradient placeholder until the page is
  // reloaded. The hyperframe early return below must not be able to skip the re-sign.
  const { draft, freshUrls, signSettled } = useDraftWithFreshMediaState(persistedDraft);
  const draftId = persistedDraft.id;
  const mediaIdentity = draftMediaIdentity(persistedDraft);
  const failedUrl = useDraftMediaFailedUrl(draftId, mediaIdentity);
  const beginEditingDraft = useCalendarStore((state) => state.beginEditingDraft);

  const hyperframeCover = isHyperframeDraft(draft) ? resolveDraftHyperframeCover(draft) : null;
  const hyperframeCoverUrl = hyperframeCover ? resolveHyperframeCoverUrl(hyperframeCover) : null;
  const media = hyperframeCoverUrl ? null : resolveDraftMedia(draft);
  const imageUrl = hyperframeCoverUrl ?? (media?.kind === 'image' ? media.url : null);

  // A failure on the STORED URL while its re-sign is still out says nothing about the object
  // (that URL is usually just expired): hold it, and judge it only once the re-sign answers.
  // A failure on a URL this surface minted, or once there is nothing fresher to try, is real.
  const [heldFailureUrl, setHeldFailureUrl] = React.useState<string | null>(null);
  const markImageFailed = (url: string) => {
    if (freshUrls.has(url) || signSettled) {
      reportDraftMediaMissing(draftId, mediaIdentity, url);
    } else {
      setHeldFailureUrl(url);
    }
  };
  React.useEffect(() => {
    // The re-sign answered without a fresher URL: the stored one is all there is, and it failed.
    if (heldFailureUrl && signSettled && heldFailureUrl === imageUrl) {
      reportDraftMediaMissing(draftId, mediaIdentity, heldFailureUrl);
    }
  }, [heldFailureUrl, signSettled, imageUrl, draftId, mediaIdentity]);
  const markImageLoaded = React.useCallback(() => {
    setHeldFailureUrl(null);
    clearDraftMediaMissing(draftId, mediaIdentity);
  }, [draftId, mediaIdentity]);
  // Waiting on the re-sign after the stored URL failed: the placeholder, not a broken image.
  const awaitingFreshUrl = heldFailureUrl !== null && heldFailureUrl === imageUrl;

  // The tile only while THIS URL is the one that failed: a re-signed URL for the same media
  // gets its own try.
  if (imageUrl && failedUrl === imageUrl) {
    return (
      <DraftMediaMissing
        aspectClass={aspectClass}
        className={className}
        onReattach={onReattach ?? (() => beginEditingDraft(draftId))}
        probeUrl={imageUrl}
        onProbeLoaded={markImageLoaded}
      />
    );
  }
  const platform = draft.platforms[0] ?? 'instagram';
  const [gradientStart, gradientEnd] = isPostPlatform(platform)
    ? POST_PLATFORMS[platform].gradient
    : ['#5A48F9', '#7C6FFF'];
  const altText =
    typeof draft.mediaSuggestion?.alt === 'string' && draft.mediaSuggestion.alt.trim()
      ? draft.mediaSuggestion.alt.trim()
      : draft.title;

  if (hyperframeCoverUrl) {
    return (
      <div className={cn('relative overflow-hidden', aspectClass, className)}>
        <Image
          src={hyperframeCoverUrl}
          alt={altText}
          fill
          unoptimized
          className={cn('object-cover', awaitingFreshUrl && 'invisible')}
          sizes={sizes}
          onError={() => markImageFailed(hyperframeCoverUrl)}
          onLoad={markImageLoaded}
        />
        <div className="absolute inset-0 flex items-center justify-center">
          <span className="flex h-9 w-9 items-center justify-center rounded-full bg-black/45 text-white backdrop-blur-sm">
            <Play className="h-4 w-4 translate-x-[1px]" />
          </span>
        </div>
      </div>
    );
  }

  if (media?.kind === 'video') {
    return (
      <div className={cn('relative overflow-hidden', aspectClass, className)}>
        {/* The poster as a lazy still, else the first frame once near the screen. */}
        <VideoStill
          src={`${media.url}#t=0.01`}
          poster={media.poster}
          alt={altText}
          className="absolute inset-0 h-full w-full object-cover"
        />
        <div className="absolute inset-0 flex items-center justify-center">
          <span className="flex h-9 w-9 items-center justify-center rounded-full bg-black/45 text-white backdrop-blur-sm">
            <Play className="h-4 w-4 translate-x-[1px]" />
          </span>
        </div>
      </div>
    );
  }

  return (
    <div className={cn('relative overflow-hidden', aspectClass, className)}>
      {imageUrl && !awaitingFreshUrl ? (
        <Image
          src={imageUrl}
          alt={altText}
          fill
          unoptimized
          className="object-cover"
          sizes={sizes}
          onError={() => markImageFailed(imageUrl)}
          onLoad={markImageLoaded}
        />
      ) : (
        <div
          className="absolute inset-0 flex items-end p-3"
          style={{ background: `linear-gradient(135deg, ${gradientStart}, ${gradientEnd})` }}
        >
          <p className="line-clamp-3 text-xs font-bold leading-tight text-white/90 drop-shadow-sm">
            {draft.creativeIdea || draft.title}
          </p>
        </div>
      )}
    </div>
  );
}
