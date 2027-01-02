'use client';

import type { LibraryAspectRatioBin, LibraryPreviewFrame, MediaAsset } from '@continuum/contracts';
import {
  libraryAspectRatioBin,
  placementPreviewCrops,
  videoCodecFamily,
} from '@continuum/contracts';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import Image from 'next/image';
import { useLocale as useUiLocale, useTranslations as useUiTranslations } from 'next-intl';
import { type DragEvent, useCallback, useEffect, useRef, useState } from 'react';
import {
  AudioLines,
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  File,
  FileText,
  ImageOff,
  Layers2,
  Play,
  Scaling,
  Scissors,
  Spinner,
} from '@/components/icons';
import { VideoStill } from '@/components/media/VideoStill';
import { HoverCard, HoverCardContent, HoverCardTrigger } from '@/components/ui/hover-card';
import { ViralityScoreBadge } from '@/components/virality/ViralityScoreBadge';
import { useNearViewport } from '@/hooks/useNearViewport';
import type { CaptionStyle } from '@/lib/clips/clipCaptionStyle';
import { formatUsesCompanionPreview, officeDocumentType } from '@/lib/library/previewPlayable';
import { normalizeReviewStatus } from '@/lib/library/reviewStatus';
import { seekVideoPreviewFrame } from '@/lib/library/videoPoster';
import { libraryKindLabel, librarySourceLabel } from '@/lib/media/filters';
import { cn } from '@/lib/utils';
import { viralityScoreForAsset } from '@/lib/virality/assetScore';
import { AssetDownloadButton } from './AssetDownloadButton';
import { ClipCaptionToggle } from './ClipCaptionToggle';
import { ClipProgressStrip } from './ClipProgressStrip';
import { ClipQualityToggle } from './ClipQualityToggle';
import { fileExtension, formatBytes } from './detail/assetFileMeta';
import { useClipCaptionPreference } from './hooks/useClipCaptionPreference';
import { useClipQualityPreference } from './hooks/useClipQualityPreference';
import { useGenerateClips } from './hooks/useGenerateClips';
import { MediaBoundingBoxes } from './MediaBoundingBoxes';
import { OfficeDocumentIcon } from './OfficeDocumentIcon';
import { QuickReformatMenu } from './reformat/QuickReformatMenu';
import { reviewDisplay } from './review/reviewDisplay';
import { useReviewCustomStates, useReviewStateLabels } from './review/useReviewStateLabels';
import { useCardScrub } from './ScrubSprite';
import {
  assetDragInFlight,
  assetDragInFlightIncludes,
  endAssetDrag,
  isAssetDrag,
  readAssetDrag,
} from './views/assetDrag';
import {
  type CardViewOptions,
  cardAspectClass as chosenAspectClass,
  formatDurationMs,
  visibleCardFields,
} from './views/cardOptions';

export type CardFieldValue = { key: string; label: string; value: string };

type Props = {
  brandId: string;
  asset: MediaAsset;
  index?: number;
  showBoundingBoxes?: boolean;
  captionStyle?: CaptionStyle;
  onOpen?: (asset: MediaAsset) => void;
  onAssetChanged?: () => void;
  selected?: boolean;
  onToggleSelected?: (asset: MediaAsset) => void;
  /** Cover-crop into a device frame. Native uses the asset's own ratio. */
  previewFrame?: LibraryPreviewFrame;
  /** The user's saved card presentation (size is the grid's concern, not the card's). */
  card?: CardViewOptions;
  /** Values of the custom fields the user chose to show, already formatted. */
  customFieldValues?: CardFieldValue[];
  /** Makes the card draggable; the caller writes the drag payload (it knows the selection). */
  onDragAssetStart?: (event: DragEvent<HTMLElement>, asset: MediaAsset) => void;
  /** Makes the card a drop target: other cards dropped here stack onto it as new versions. */
  onStackDrop?: (target: MediaAsset, sourceAssetIds: string[]) => void;
};

const BADGE_BASE =
  'absolute bottom-1.5 left-1.5 flex items-center gap-1 rounded px-1.5 py-0.5 text-2xs';

// Matches MediaGrid column breakpoints: 2-col mobile → 3-col sm → 4-col lg → 5-col xl
const IMAGE_SIZES =
  '(max-width: 640px) 50vw, (max-width: 1024px) 33vw, (max-width: 1280px) 25vw, 20vw';

const NATIVE_ASPECT_CLASS: Record<LibraryAspectRatioBin, string> = {
  '9:16': 'aspect-[9/16]',
  '4:5': 'aspect-[4/5]',
  '1:1': 'aspect-square',
  '16:9': 'aspect-video',
  other: 'aspect-[4/3]',
};

const FRAME_ASPECT_CLASS: Record<Exclude<LibraryPreviewFrame, 'native'>, string> = {
  story: 'aspect-[9/16]',
  feed: 'aspect-[4/5]',
  square: 'aspect-square',
  landscape: 'aspect-video',
};

function cardAspectClass(
  asset: MediaAsset,
  previewFrame: LibraryPreviewFrame,
  card: CardViewOptions | undefined,
): string {
  if (previewFrame !== 'native') return FRAME_ASPECT_CLASS[previewFrame];
  const chosen = chosenAspectClass(card?.aspect);
  if (chosen) return chosen;
  const bin = asset.aspectRatio ?? libraryAspectRatioBin(asset.width, asset.height) ?? 'other';
  return NATIVE_ASPECT_CLASS[bin];
}

// One class for every control in the card's hover corner, so a control added later
// cannot drift into a different size or a different contrast against the thumbnail.
const HOVER_CHROME_BUTTON =
  'flex size-8 items-center justify-center rounded-md border border-white/15 bg-black/55 text-white opacity-0 backdrop-blur-sm transition-opacity hover:bg-black/75 focus-visible:opacity-100 group-hover:opacity-100';

// A video card with a poster paints the poster and downloads ZERO video bytes —
// `preload="none"` plus a withheld `src` — until the pointer enters, at which
// point the real video mounts and plays over the still. A video WITHOUT a poster
// keeps the old behavior (lazy src + preload="metadata"), so un-postered assets
// are unchanged rather than broken. Once the clip's scrub sprite is known, hovering
// scrubs through it by pointer x instead of playing the video at all.
function VideoThumbnail({
  asset,
  priority,
  onMediaError,
}: {
  asset: MediaAsset;
  priority: boolean;
  onMediaError: () => void;
}) {
  const posterUrl =
    asset.preview?.state === 'ready' && asset.preview.kind === 'image'
      ? asset.preview.signedUrl
      : (asset.thumbnailUrl ?? null);
  const [hovered, setHovered] = useState(false);
  const hoveredRef = useRef(false);
  const videoRef = useRef<HTMLVideoElement>(null);
  const [observe, near] = useNearViewport(priority && !posterUrl);
  const setVideo = useCallback(
    (video: HTMLVideoElement | null) => {
      videoRef.current = video;
      observe(video);
    },
    [observe],
  );
  const activeSrc = near && asset.signedUrl ? asset.signedUrl : undefined;
  const src = !posterUrl || hovered ? activeSrc : undefined;
  const scrub = useCardScrub(asset);

  // The first hover plays while the sprite is still being looked up; it stops once known.
  useEffect(() => {
    if (scrub.sprite) videoRef.current?.pause();
  }, [scrub.sprite, videoRef]);

  return (
    <>
      {posterUrl ? (
        // A lazy still: a <video poster> downloads its poster on screen or not.
        // biome-ignore lint/performance/noImgElement: signed storage still behind a video element
        <img
          src={posterUrl}
          alt=""
          loading={priority ? 'eager' : 'lazy'}
          decoding="async"
          className="absolute inset-0 size-full object-cover"
        />
      ) : null}
      {/* biome-ignore lint/a11y/useMediaCaption: silent grid preview of the user's own creative; no caption track exists */}
      <video
        ref={setVideo}
        src={src}
        className="relative size-full object-cover outline outline-1 -outline-offset-1 outline-black/10 dark:outline-white/10"
        muted
        playsInline
        preload={posterUrl ? 'none' : 'metadata'}
        onError={onMediaError}
        onLoadedMetadata={() => {
          if (!posterUrl && videoRef.current) seekVideoPreviewFrame(videoRef.current);
        }}
        onLoadedData={() => {
          if (hoveredRef.current && !scrub.sprite) void videoRef.current?.play();
        }}
        onPointerEnter={(event) => {
          hoveredRef.current = true;
          scrub.arm(event);
          if (scrub.sprite) return;
          setHovered(true);
          if (src) void videoRef.current?.play();
        }}
        onPointerMove={scrub.track}
        onPointerLeave={() => {
          hoveredRef.current = false;
          scrub.release();
          videoRef.current?.pause();
        }}
      />
      {scrub.overlay}
      <div className="pointer-events-none absolute bottom-2 right-2 rounded-full bg-black/50 p-1.5 text-white transition-opacity group-hover:opacity-0">
        <Play className="size-3 fill-current" />
      </div>
    </>
  );
}

function StatusBadge({ status }: { status: MediaAsset['status'] }) {
  const translateUi = useUiTranslations('library');

  const reduceMotion = useReducedMotion();
  if (status === 'ready') return null;

  const content =
    status === 'analyzing' ? (
      <span className={cn(BADGE_BASE, 'bg-black/60 text-white backdrop-blur-sm')}>
        <Spinner className="size-2.5 animate-spin" /> {translateUi('analyzing_0141ee95')}
      </span>
    ) : status === 'skipped_free' ? (
      <span className={cn(BADGE_BASE, 'bg-amber-900/80 text-amber-200')}>
        {translateUi('upgrade_to_analyze_f55a17bb')}
      </span>
    ) : status === 'skipped_long_form' ? (
      // Neutral, not a warning: the video is fine and fully usable, it just has no
      // AI metadata because vision analysis only covers short ad creative.
      <span className={cn(BADGE_BASE, 'bg-black/60 text-white')}>
        {translateUi('not_analyzed_42ab8d62')}
      </span>
    ) : status === 'error' ? (
      <span className={cn(BADGE_BASE, 'bg-red-900/80 text-red-200')}>
        {translateUi('error_54a0e8c1')}
      </span>
    ) : (
      <span className={cn(BADGE_BASE, 'bg-black/60 text-white')}>{status}</span>
    );

  return (
    <AnimatePresence mode="wait">
      <motion.div
        key={status}
        initial={reduceMotion ? false : { opacity: 0, scale: 0.25, filter: 'blur(4px)' }}
        animate={{ opacity: 1, scale: 1, filter: 'blur(0px)' }}
        exit={{ opacity: 0, scale: 0.25, filter: 'blur(4px)' }}
        transition={{ type: 'spring', duration: 0.3, bounce: 0 }}
      >
        {content}
      </motion.div>
    </AnimatePresence>
  );
}

// A saved clip already carries its virality score (origin_ref.scoreStub, written at
// register time) — surface it on the card so the grade survives past generation.
function ClipViralityBadge({ asset }: { asset: MediaAsset }) {
  const virality = viralityScoreForAsset(asset);
  if (!virality) return null;
  // Positioned by the hover-chrome row it sits in, not by itself: it used to be
  // `absolute right-2 top-2`, which is the same corner the card's controls occupy —
  // fine while the only control was image-only Reformat, a collision the moment
  // every card gained a Download (Airtable #299).
  return (
    <div className="rounded-full bg-background/90 p-0.5 shadow-sm backdrop-blur">
      <ViralityScoreBadge overall={virality.overall} grade={virality.grade} />
    </div>
  );
}

function Thumbnail({
  asset,
  showBoundingBoxes,
  priority,
}: {
  asset: MediaAsset;
  showBoundingBoxes: boolean;
  priority: boolean;
}) {
  const translateUi = useUiTranslations('library');

  const [mediaError, setMediaError] = useState(false);
  // A small derivative that fails to load (e.g. a transform quota) still has the
  // original behind it; only give up once the original fails too.
  const [thumbnailFailed, setThumbnailFailed] = useState(false);
  const preview = asset.preview?.state === 'ready' ? asset.preview : null;

  const companionFormat = formatUsesCompanionPreview(asset.fileName, asset.mimeType);

  if ((asset.kind === 'file' || companionFormat) && preview?.signedUrl) {
    return preview.kind === 'video' ? (
      // A silent visual companion for a source project: its first frame, once near the screen.
      <VideoStill
        src={preview.signedUrl}
        alt={asset.title ?? asset.fileName}
        eager={priority}
        className="size-full object-cover outline outline-1 -outline-offset-1 outline-black/10 dark:outline-white/10"
        onError={() => setMediaError(true)}
      />
    ) : (
      <Image
        src={preview.signedUrl}
        alt={asset.title ?? asset.fileName}
        fill
        sizes={IMAGE_SIZES}
        priority={priority}
        className="object-cover outline outline-1 -outline-offset-1 outline-black/10 dark:outline-white/10"
        onError={() => setMediaError(true)}
      />
    );
  }

  const officeType = officeDocumentType(asset.fileName, asset.mimeType);
  if (officeType) {
    const ext = fileExtension(asset.fileName);
    return (
      <div className="flex size-full flex-col items-center justify-center gap-1.5 bg-muted px-3">
        <OfficeDocumentIcon
          type={officeType}
          className="size-8 text-muted-foreground/50"
          strokeWidth={1.5}
        />
        {ext && (
          <span className="rounded border border-border bg-background px-1.5 py-0.5 text-2xs font-semibold tracking-wide text-muted-foreground">
            {ext}
          </span>
        )}
        <span className="max-w-full truncate text-2xs text-muted-foreground/70">
          {asset.fileName}
        </span>
        <span data-testid="card-no-preview" className="text-2xs text-muted-foreground/60">
          {translateUi('no_preview_download_to_open_2a5c1eb0')}
        </span>
      </div>
    );
  }

  if (asset.mimeType === 'application/pdf') {
    return (
      <div className="flex size-full flex-col items-center justify-center gap-1.5 bg-muted px-3">
        <FileText className="size-8 text-muted-foreground/50" strokeWidth={1.5} aria-hidden />
        <span className="rounded border border-border bg-background px-1.5 py-0.5 text-2xs font-semibold tracking-wide text-muted-foreground">
          PDF
        </span>
        <span className="max-w-full truncate text-2xs text-muted-foreground/70">
          {asset.fileName}
        </span>
      </div>
    );
  }

  if (asset.kind === 'audio') {
    const duration = formatDurationMs(asset.durationMs);
    return (
      <div className="flex size-full flex-col items-center justify-center gap-1.5 bg-muted px-3">
        <AudioLines className="size-8 text-muted-foreground/50" strokeWidth={1.5} aria-hidden />
        {duration ? (
          <span className="text-2xs tabular-nums text-muted-foreground">{duration}</span>
        ) : null}
        <span className="max-w-full truncate text-2xs text-muted-foreground/70">
          {asset.fileName}
        </span>
      </div>
    );
  }

  if (asset.kind === 'file' || companionFormat) {
    const ext = fileExtension(asset.fileName);
    const isAfterEffects = ext === 'AEP';
    return (
      <div className="flex size-full flex-col items-center justify-center gap-1.5 bg-muted px-3">
        {isAfterEffects ? (
          <span className="flex size-10 items-center justify-center rounded-lg bg-[#00005b] text-sm font-semibold tracking-tight text-[#9999ff]">
            Ae
          </span>
        ) : ext === 'PRPROJ' ? (
          <span className="flex size-10 items-center justify-center rounded-lg bg-[#2d1b4e] text-sm font-semibold tracking-tight text-[#c9a0ff]">
            Pr
          </span>
        ) : (
          <File className="size-8 text-muted-foreground/40" strokeWidth={1.5} />
        )}
        {ext && (
          <span className="rounded border border-border bg-background px-1.5 py-0.5 text-2xs font-semibold tracking-wide text-muted-foreground">
            {ext}
          </span>
        )}
        <span className="max-w-full truncate text-2xs text-muted-foreground/70">
          {asset.fileName}
        </span>
        {isAfterEffects ? (
          <span className="text-2xs text-muted-foreground/60">
            {translateUi('after_effects_project_e3b562fa')}
          </span>
        ) : ext === 'PRPROJ' ? (
          <span className="text-2xs text-muted-foreground/60">
            {translateUi('premiere_project_e6426978')}
          </span>
        ) : ext === 'MXF' ? (
          <span className="text-2xs text-muted-foreground/60">
            {translateUi('broadcast_mxf_852ba060')}
          </span>
        ) : null}
        {asset.preview?.state === 'awaiting_companion' ? (
          <span className="text-2xs text-muted-foreground/60">
            {translateUi('add_companion_preview_5ef3ef2e')}
          </span>
        ) : null}
      </div>
    );
  }

  if (!asset.signedUrl || mediaError) {
    return (
      <div className="flex size-full items-center justify-center bg-muted">
        <ImageOff className="size-8 text-muted-foreground/40" />
      </div>
    );
  }

  if (asset.kind === 'video') {
    return (
      <VideoThumbnail asset={asset} priority={priority} onMediaError={() => setMediaError(true)} />
    );
  }

  // The thumbnail comes first: for an image with no rendition, `preview` is the full
  // original, and a grid of ~3 MB originals is what the thumbnail exists to avoid.
  const cardSrc = asset.thumbnailUrl ?? preview?.signedUrl;
  return (
    <>
      <Image
        src={(thumbnailFailed ? null : cardSrc) ?? asset.signedUrl}
        alt={asset.title ?? asset.fileName}
        fill
        sizes={IMAGE_SIZES}
        priority={priority}
        className="object-cover outline outline-1 -outline-offset-1 outline-black/10 dark:outline-white/10"
        onError={() => {
          if (!thumbnailFailed && cardSrc) {
            setThumbnailFailed(true);
          } else {
            setMediaError(true);
          }
        }}
      />
      {showBoundingBoxes && asset.detectedObjects.length > 0 && (
        <MediaBoundingBoxes objects={asset.detectedObjects} />
      )}
    </>
  );
}

// A grouped, saved carousel (e.g. a competitor post): pages through its slides in
// place. The count badge doubles as position ("k / N"); prev/next surface on hover.
function CarouselThumbnail({
  slides,
  priority,
  alt,
}: {
  slides: NonNullable<MediaAsset['carousel']>['slides'];
  priority: boolean;
  alt: string;
}) {
  const translateUi = useUiTranslations('library');

  const [index, setIndex] = useState(0);
  const [mediaError, setMediaError] = useState(false);
  const slide = slides[index] ?? slides[0];

  const page = (delta: number) => (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setMediaError(false);
    setIndex((prev) => (prev + delta + slides.length) % slides.length);
  };

  return (
    <>
      {slide?.signedUrl && !mediaError ? (
        slide.kind === 'video' ? (
          <VideoStill
            key={slide.slideIndex}
            src={slide.signedUrl}
            alt={translateUi('value0_slide_value1_2a44f863', {
              value0: String(alt),
              value1: String(index + 1),
            })}
            className="size-full object-cover outline outline-1 -outline-offset-1 outline-black/10 dark:outline-white/10"
            onError={() => setMediaError(true)}
            onLoadedMetadata={(event) => seekVideoPreviewFrame(event.currentTarget)}
          />
        ) : (
          <Image
            key={slide.slideIndex}
            src={slide.signedUrl}
            alt={translateUi('value0_slide_value1_2a44f863', {
              value0: String(alt),
              value1: String(index + 1),
            })}
            fill
            sizes={IMAGE_SIZES}
            priority={priority && index === 0}
            className="object-cover outline outline-1 -outline-offset-1 outline-black/10 dark:outline-white/10"
            onError={() => setMediaError(true)}
          />
        )
      ) : (
        <div className="flex size-full flex-col items-center justify-center gap-1.5 bg-muted px-3 text-center">
          <ImageOff className="size-8 text-muted-foreground/40" />
          <span className="text-2xs text-muted-foreground/70">
            {slide?.signedUrl
              ? translateUi('preview_unavailable_b99fa6c0')
              : translateUi('media_file_unavailable_5ca11d34')}
          </span>
        </div>
      )}

      <span
        className={cn(BADGE_BASE, 'left-auto right-1.5 bg-black/60 text-white backdrop-blur-sm')}
      >
        <Layers2 className="size-2.5" />
        {index + 1}/{slides.length}
      </span>

      <button
        type="button"
        aria-label={translateUi('previous_slide_bfb54922')}
        onClick={page(-1)}
        className="absolute left-1 top-1/2 flex size-6 -translate-y-1/2 items-center justify-center rounded-full bg-black/50 text-white opacity-0 transition-opacity hover:bg-black/70 group-hover:opacity-100"
      >
        <ChevronLeft className="size-4" />
      </button>
      <button
        type="button"
        aria-label={translateUi('next_slide_cdc93d1c')}
        onClick={page(1)}
        className="absolute right-1 top-1/2 flex size-6 -translate-y-1/2 items-center justify-center rounded-full bg-black/50 text-white opacity-0 transition-opacity hover:bg-black/70 group-hover:opacity-100"
      >
        <ChevronRight className="size-4" />
      </button>
    </>
  );
}

function CopyDescriptionButton({ text }: { text: string }) {
  const translateUi = useUiTranslations('library');

  const [copied, setCopied] = useState(false);

  function handleCopy(e: React.MouseEvent) {
    e.stopPropagation();
    navigator.clipboard.writeText(text).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    });
  }

  return (
    <button
      className="-m-2 ml-auto flex size-9 shrink-0 items-center justify-center text-muted-foreground/60 transition-colors hover:text-foreground"
      onClick={handleCopy}
      title={translateUi('copy_description_4821fdb4')}
      type="button"
    >
      {copied ? <Check className="size-3 text-emerald-500" /> : <Copy className="size-3" />}
    </button>
  );
}

// Detail surfaces on hover (in context), not in a takeover modal. Data-only:
// no per-asset actions live here.
function MediaCardHoverDetail({
  asset,
  formattedDate,
}: {
  asset: MediaAsset;
  formattedDate: string;
}) {
  const translateUi = useUiTranslations('library');

  const dimensions = asset.width && asset.height ? `${asset.width} × ${asset.height}` : null;
  const tags = asset.tags ?? [];
  const objects = asset.detectedObjects ?? [];

  return (
    <HoverCardContent side="right" align="start" className="z-40 w-80">
      <div className="flex flex-col gap-2.5">
        <div className="relative aspect-video w-full overflow-hidden rounded-lg bg-muted">
          {asset.signedUrl && asset.kind === 'image' && asset.mimeType !== 'application/pdf' ? (
            <Image
              // The 480 px still fills this 320 px box; the original only when there is none.
              src={asset.thumbnailUrl ?? asset.signedUrl}
              alt={asset.title ?? asset.fileName}
              fill
              sizes="320px"
              className="object-contain"
            />
          ) : asset.signedUrl && asset.kind === 'video' ? (
            // biome-ignore lint/a11y/useMediaCaption: silent hover preview of the user's own creative; no caption track exists
            <video
              src={asset.thumbnailUrl ? undefined : asset.signedUrl}
              poster={asset.thumbnailUrl ?? undefined}
              muted
              playsInline
              preload={asset.thumbnailUrl ? 'none' : 'metadata'}
              onLoadedMetadata={(event) => {
                if (!asset.thumbnailUrl) seekVideoPreviewFrame(event.currentTarget);
              }}
              className="h-full w-full object-contain"
            />
          ) : (
            <div className="flex h-full w-full items-center justify-center text-muted-foreground">
              <ImageOff className="size-6" />
            </div>
          )}
        </div>

        <p className="text-sm font-medium leading-snug">{asset.title ?? asset.fileName}</p>

        {asset.description ? (
          <p className="line-clamp-4 text-xs text-muted-foreground">{asset.description}</p>
        ) : null}

        <div className="flex flex-wrap items-center gap-1.5">
          <span className="rounded-full bg-muted px-2 py-0.5 text-2xs font-medium uppercase tracking-wide text-muted-foreground">
            {librarySourceLabel(asset.source, (key) => translateUi(key))}
          </span>
          <span className="rounded-full bg-muted px-2 py-0.5 text-2xs font-medium uppercase tracking-wide text-muted-foreground">
            {libraryKindLabel(asset.kind, (key) => translateUi(key))}
          </span>
          {dimensions ? (
            <span className="text-2xs tabular-nums text-muted-foreground/80">{dimensions}</span>
          ) : null}
        </div>

        {tags.length > 0 ? (
          <div className="flex flex-wrap gap-1">
            {tags.slice(0, 3).map((tag) => (
              <span
                key={tag}
                className="rounded-md bg-muted/70 px-1.5 py-0.5 text-2xs text-muted-foreground"
              >
                {tag}
              </span>
            ))}
            {tags.length > 3 ? (
              <span className="rounded-md bg-muted/70 px-1.5 py-0.5 text-2xs text-muted-foreground">
                +{tags.length - 3}
              </span>
            ) : null}
          </div>
        ) : null}

        {objects.length > 0 ? (
          <div className="flex flex-wrap gap-1">
            {objects.slice(0, 6).map((obj, i) => (
              <span
                key={`${obj.label}-${i}`}
                className="rounded-md border border-border/60 px-1.5 py-0.5 text-2xs text-muted-foreground"
              >
                {obj.label}
                {typeof obj.confidence === 'number' ? ` ${Math.round(obj.confidence * 100)}%` : ''}
              </span>
            ))}
          </div>
        ) : null}

        <dl className="grid grid-cols-2 gap-x-3 gap-y-1 text-2xs text-muted-foreground">
          <div>
            <dt className="inline text-muted-foreground/60">{translateUi('size_1af85190')} </dt>
            <dd className="inline tabular-nums">{formatBytes(asset.sizeBytes ?? 0)}</dd>
          </div>
          <div>
            <dt className="inline text-muted-foreground/60">{translateUi('status_920e413c')} </dt>
            <dd className="inline">{asset.status}</dd>
          </div>
          <div className="col-span-2">
            <dt className="inline text-muted-foreground/60">{translateUi('added_6b02e0d3')} </dt>
            <dd className="inline">{formattedDate}</dd>
          </div>
        </dl>
      </div>
    </HoverCardContent>
  );
}

function GenerateClipsButton({
  onGenerate,
  disabled,
  title,
}: {
  onGenerate: () => void;
  disabled: boolean;
  title: string;
}) {
  const translateUi = useUiTranslations('library');

  return (
    <button
      type="button"
      onClick={(e) => {
        e.stopPropagation();
        onGenerate();
      }}
      disabled={disabled}
      className="flex items-center gap-1 rounded-md px-1.5 py-1 text-xs text-muted-foreground/70 transition-colors hover:text-foreground disabled:opacity-50"
      title={title}
    >
      <Scissors className="size-3" /> {translateUi('clips_4b782ddc')}
    </button>
  );
}

export function MediaCard({
  brandId,
  asset,
  index,
  showBoundingBoxes = false,
  captionStyle,
  onOpen,
  onAssetChanged,
  selected = false,
  onToggleSelected,
  previewFrame = 'native',
  card,
  customFieldValues = [],
  onDragAssetStart,
  onStackDrop,
}: Props) {
  const displayLocale = useUiLocale();

  const translateUi = useUiTranslations('library');

  const reduceMotion = useReducedMotion();
  const [stackTarget, setStackTarget] = useState(false);
  const fields = visibleCardFields(card);
  const reviewStatus = normalizeReviewStatus(asset.reviewStatus);
  const reviewLabels = useReviewStateLabels(asset.brandId);
  const customStates = useReviewCustomStates(asset.brandId);
  const review = reviewDisplay(reviewStatus, asset.reviewStateId, reviewLabels, customStates);
  const duration = formatDurationMs(asset.durationMs);
  const metaFacts = [
    fields.includes('size') && asset.sizeBytes ? formatBytes(asset.sizeBytes) : null,
    fields.includes('duration') ? duration : null,
    fields.includes('review') && reviewStatus !== 'none' ? review.label : null,
  ].filter((fact): fact is string => !!fact);
  const { generate, isGenerating, progress } = useGenerateClips();
  const { quality, setQuality } = useClipQualityPreference();
  const { captionsEnabled, setCaptionsEnabled } = useClipCaptionPreference();
  const [hoverDetailOpen, setHoverDetailOpen] = useState(false);
  const suppressHoverDetailRef = useRef(false);
  const priority = (index ?? Infinity) < 10;
  const formattedDate = new Date(asset.createdAt).toLocaleDateString(displayLocale, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
  // Mirrors CLIP_STT_MAX_AUDIO_SEC in clip-transcribe. Enforced here as well so an
  // over-long video is refused before any bytes move, rather than after the browser has
  // downloaded it and extracted its audio. An unknown duration stays eligible: the edge
  // function refuses it with a real message, which beats hiding the action over a value
  // the upload simply failed to read.
  const clipSourceTooLongMs = 5 * 60 * 1000;
  const clipSourceTooLong = asset.durationMs != null && asset.durationMs > clipSourceTooLongMs;
  const canGenerateClips =
    asset.kind === 'video' && (asset.status === 'ready' || asset.status === 'skipped_long_form');
  const activeProgress = progress && progress.sourceAssetId === asset.id ? progress : null;
  const openDetail = () => {
    // Hover content is portalled above the grid. Close it before docking the
    // workspace so its preview can never intercept annotation/comment actions.
    suppressHoverDetailRef.current = true;
    setHoverDetailOpen(false);
    onOpen?.(asset);
  };

  // A hover card is portalled over the neighbouring cards: during a drag it would sit on top
  // of the very cards and collections the user is aiming at, so none opens mid-drag.
  const handleHoverDetailOpenChange = (open: boolean) => {
    if (open && (suppressHoverDetailRef.current || assetDragInFlight())) return;
    setHoverDetailOpen(open);
  };

  // A card never accepts itself — including when it is part of the dragged selection.
  const acceptsStack = (event: DragEvent<HTMLElement>) =>
    !!onStackDrop && isAssetDrag(event) && !assetDragInFlightIncludes(asset.id);

  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: drag source/target wrapper; the card inside is the keyboard-accessible control
    <div
      data-testid="media-card"
      data-asset-id={asset.id}
      data-drop-target={stackTarget ? 'stack' : undefined}
      className="relative"
      draggable={!!onDragAssetStart}
      onDragStart={
        onDragAssetStart
          ? (event) => {
              setHoverDetailOpen(false);
              onDragAssetStart(event, asset);
            }
          : undefined
      }
      onDragEnd={endAssetDrag}
      onDragOver={(event) => {
        if (!acceptsStack(event)) return;
        event.preventDefault();
        event.dataTransfer.dropEffect = 'move';
        setStackTarget(true);
      }}
      onDragLeave={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
          setStackTarget(false);
        }
      }}
      onDrop={(event) => {
        setStackTarget(false);
        if (!onStackDrop) return;
        const payload = readAssetDrag(event);
        if (!payload || payload.brandId !== brandId) return;
        event.preventDefault();
        event.stopPropagation();
        endAssetDrag();
        const sources = payload.assetIds.filter((id) => id !== asset.id);
        if (sources.length > 0) onStackDrop(asset, sources);
      }}
    >
      <HoverCard
        open={hoverDetailOpen}
        onOpenChange={handleHoverDetailOpenChange}
        openDelay={150}
        closeDelay={100}
      >
        {/* The whole card opens the detail takeover; inner controls (clip tools,
          copy, carousel paging) stopPropagation so they keep their own click.
          A native <button> cannot wrap those nested controls, hence the role. */}
        <HoverCardTrigger
          render={
            // biome-ignore lint/a11y/useSemanticElements: nested interactive controls preclude a native button wrapper
            <motion.div
              role="button"
              tabIndex={0}
              aria-label={translateUi('open_value0_3dfbdb80', {
                value0: String(asset.title ?? asset.fileName),
              })}
              onClick={openDetail}
              onPointerEnter={() => {
                // Opening the modal causes a synthetic leave on the covered card.
                // Only a fresh enter after the modal closes may re-enable preview.
                if (suppressHoverDetailRef.current) suppressHoverDetailRef.current = false;
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  openDetail();
                }
              }}
              className={cn(
                'group flex flex-col overflow-hidden rounded-lg border border-border/70 bg-card',
                'transition-[border-color] hover:border-foreground/20',
                selected && 'border-primary ring-2 ring-primary/20',
                onOpen &&
                  'cursor-pointer focus-visible:outline-2 focus-visible:outline-ring focus-visible:outline-offset-2',
              )}
              whileHover={reduceMotion ? undefined : { y: -2 }}
              transition={{ type: 'spring', duration: 0.3, bounce: 0 }}
            >
              <div
                data-card-media
                className={cn(
                  'relative w-full overflow-hidden bg-muted',
                  cardAspectClass(asset, previewFrame, card),
                )}
              >
                {previewFrame !== 'native' &&
                placementPreviewCrops(asset.width, asset.height, previewFrame) ? (
                  <span className="absolute bottom-1.5 right-1.5 z-10 rounded bg-black/60 px-1.5 py-0.5 text-2xs text-white">
                    {translateUi('cropped_a54e16d8')}
                  </span>
                ) : null}
                {onToggleSelected ? (
                  <button
                    type="button"
                    aria-label={`${selected ? translateUi('deselect_142174c1') : translateUi('select_2a78025d')} ${asset.title ?? asset.fileName}`}
                    aria-pressed={selected}
                    onClick={(event) => {
                      event.stopPropagation();
                      onToggleSelected(asset);
                    }}
                    className={cn(
                      'absolute left-2 top-2 z-10 flex size-7 items-center justify-center rounded-md border bg-background/90 shadow-sm backdrop-blur transition-opacity',
                      selected
                        ? 'border-primary bg-primary text-primary-foreground opacity-100'
                        : 'border-border text-muted-foreground opacity-0 hover:text-foreground focus-visible:opacity-100 group-hover:opacity-100',
                    )}
                  >
                    <Check className="size-3.5" />
                  </button>
                ) : null}
                {asset.carousel && asset.carousel.slideCount > 1 ? (
                  <CarouselThumbnail
                    slides={asset.carousel.slides}
                    priority={priority}
                    alt={asset.title ?? asset.fileName}
                  />
                ) : (
                  <Thumbnail
                    asset={asset}
                    showBoundingBoxes={showBoundingBoxes}
                    priority={priority}
                  />
                )}
                <StatusBadge status={asset.status} />
                {/* The card's top-right corner, as ONE row: the score badge and every
                    control share it, so a control added later cannot land on top of
                    what is already there. `error` is the only status with no bytes
                    behind it — every other one (including the skipped_* terminals) has
                    an intact file, so the card offers the save. */}
                <div className="absolute right-2 top-2 flex items-center gap-1.5">
                  {/* Plays in most browsers, but the video export's renderer cannot decode it. */}
                  {asset.kind === 'video' && videoCodecFamily(asset.videoCodec) === 'hevc' ? (
                    <span
                      title={translateUi('hevc_h_265_video_exports_can_t_decode_this_fi_4e3ad03')}
                      className="rounded bg-amber-900/80 px-1.5 py-0.5 text-2xs font-medium text-amber-200"
                    >
                      HEVC
                    </span>
                  ) : null}
                  <ClipViralityBadge asset={asset} />
                  {asset.kind === 'image' && asset.signedUrl ? (
                    <QuickReformatMenu
                      asset={asset}
                      brandId={brandId}
                      onCompleted={() => onAssetChanged?.()}
                      trigger={
                        <button
                          type="button"
                          title={translateUi('reformat_image_b86c06cf')}
                          aria-label={translateUi('reformat_value0_45e905e6', {
                            value0: String(asset.title ?? asset.fileName),
                          })}
                          className={HOVER_CHROME_BUTTON}
                          onClick={(event) => event.stopPropagation()}
                        >
                          <Scaling className="size-3.5" />
                        </button>
                      }
                    />
                  ) : null}
                  {asset.status !== 'error' ? (
                    <AssetDownloadButton
                      brandId={brandId}
                      asset={asset}
                      variant="icon"
                      className={HOVER_CHROME_BUTTON}
                    />
                  ) : null}
                </div>
              </div>

              <div className="flex flex-col gap-1.5 p-3">
                {fields.includes('title') ? (
                  <p className="truncate text-sm font-medium leading-snug text-balance">
                    {asset.title ?? asset.fileName}
                  </p>
                ) : null}

                {asset.description && (
                  <div className="flex items-start gap-1">
                    <p className="line-clamp-2 flex-1 text-xs leading-relaxed text-muted-foreground text-pretty">
                      {asset.description}
                    </p>
                    <CopyDescriptionButton text={asset.description} />
                  </div>
                )}

                {metaFacts.length > 0 ? (
                  <p className="truncate text-xs tabular-nums text-muted-foreground">
                    {metaFacts.join(' · ')}
                  </p>
                ) : null}

                {customFieldValues.map((entry) => (
                  <p key={entry.key} className="truncate text-xs text-muted-foreground">
                    <span className="text-muted-foreground/60">{entry.label} </span>
                    {entry.value || '—'}
                  </p>
                ))}

                <div className="flex items-center justify-between gap-2">
                  <p className="text-xs tabular-nums text-muted-foreground/60">
                    {fields.includes('created') ? formattedDate : null}
                  </p>
                  {canGenerateClips && !activeProgress && (
                    <div className="flex items-center gap-1.5">
                      <ClipCaptionToggle
                        value={captionsEnabled}
                        onChange={setCaptionsEnabled}
                        disabled={isGenerating}
                      />
                      <ClipQualityToggle
                        value={quality}
                        onChange={setQuality}
                        disabled={isGenerating}
                      />
                      <GenerateClipsButton
                        onGenerate={() =>
                          void generate(asset, { quality, captionsEnabled, captionStyle })
                        }
                        disabled={isGenerating || clipSourceTooLong}
                        title={
                          clipSourceTooLong
                            ? translateUi('clips_currently_supports_videos_up__d05b1753', {
                                value0: String(clipSourceTooLongMs / 60000),
                              })
                            : translateUi('generate_clips_from_this_video_be0bdfbf')
                        }
                      />
                    </div>
                  )}
                </div>

                {activeProgress && <ClipProgressStrip progress={activeProgress} />}
              </div>
            </motion.div>
          }
        />
        <MediaCardHoverDetail asset={asset} formattedDate={formattedDate} />
      </HoverCard>
      {stackTarget ? (
        <div className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center rounded-lg border-2 border-dashed border-primary bg-primary/10 p-3 text-center text-xs font-medium text-primary backdrop-blur-[1px]">
          {translateUi('drop_to_stack_as_a_new_version_98fc7ee6')}
        </div>
      ) : null}
    </div>
  );
}
