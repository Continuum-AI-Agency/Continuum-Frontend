'use client';

import Image from 'next/image';
import { useTranslations } from 'next-intl';
import { memo, useCallback, useEffect, useRef, useState } from 'react';
import { File, Play, SquareArrowOutUpRight } from '@/components/icons';
import { MediaLightbox } from '@/components/organic/primitives/MediaLightbox';
import {
  Carousel,
  type CarouselApi,
  CarouselContent,
  CarouselItem,
  CarouselNext,
  CarouselPrevious,
} from '@/components/ui/carousel';
import { cn } from '@/lib/utils';
import { ChatPreview } from '../ChatPreview';
import { describeSource } from '../previewModel';
import type { ChatMedia } from './media';
import { mediaSource, publicMediaLink } from './previewUrls';

/**
 * Branded tile shown when media has no usable URL or its URL failed to load —
 * the same letter-glyph idiom the dashboard leaderboards used, so a dead
 * creative degrades to something intentional instead of a broken-image glyph.
 */
export function MediaFallbackTile({ seed, className }: { seed?: string; className?: string }) {
  const letter = seed?.trim().charAt(0) ?? '';
  return (
    <span
      aria-hidden="true"
      className={cn(
        'flex size-full items-center justify-center border border-border/60 bg-muted/60 font-mono text-xs uppercase text-muted-foreground',
        className,
      )}
    >
      {letter || '·'}
    </span>
  );
}

type ChatMediaThumbProps = {
  media: ChatMedia;
  className?: string;
  /** Seed for the fallback letter tile. Defaults to media.name ?? media.caption. */
  fallbackSeed?: string;
  /**
   * Fired at most once per failed URL. Surfaces with a fresh-URL strategy
   * re-resolve and pass updated media; the URL change resets the failure and
   * the thumb retries automatically.
   */
  onRecover?: (media: ChatMedia) => void;
  /** Natural dimensions once an image paints (aspect-ratio badges need this). */
  onLoadDimensions?: (dims: { width: number; height: number }) => void;
  /**
   * Play a video on pointer-enter and pause on leave, instead of sitting on its poster.
   * Off by default: a page of autonomously-playing tiles is noise, and every existing
   * call site was written against the still.
   */
  hoverPlay?: boolean;
  preferThumbnail?: boolean;
};

// The single media renderer for every surface that shows a creative. It branches on `kind`, which
// is the whole point: every previous renderer was an <img>, so a video creative or a reel rendered
// its MP4 into an image tag. Video gets a real <video> with a poster; a failed URL degrades to the
// poster and then to the branded fallback tile, never a broken-image glyph.
export function ChatMediaThumb({
  media,
  className,
  fallbackSeed,
  onRecover,
  onLoadDimensions,
  hoverPlay = false,
  preferThumbnail = false,
}: ChatMediaThumbProps) {
  const tUi = useTranslations('common');

  // Failures are keyed to the URL that failed, so recovered media (a new signed
  // URL arriving via props) invalidates the failure without an explicit reset.
  const [failedImageUrl, setFailedImageUrl] = useState<string | null>(null);
  const [failedVideoUrl, setFailedVideoUrl] = useState<string | null>(null);
  const recoveredUrls = useRef<Set<string>>(new Set());

  const requestRecovery = () => {
    if (!onRecover || recoveredUrls.current.has(media.url)) return;
    recoveredUrls.current.add(media.url);
    onRecover(media);
  };

  const videoFailed = media.kind === 'video' && failedVideoUrl === media.url;
  // A failed video degrades to its poster rendered as an image, when it has one.
  const poster = mediaSource(media.thumbnailUrl);
  const source = mediaSource(media.url);
  const useThumbnail =
    preferThumbnail &&
    poster &&
    poster !== source &&
    failedImageUrl !== poster &&
    failedImageUrl !== source;
  const imageSrc =
    media.kind === 'video' ? (poster ?? null) : ((useThumbnail ? poster : source) ?? null);
  const showImage = media.kind === 'image' || (videoFailed && imageSrc);
  const imageFailed = imageSrc !== null && failedImageUrl === imageSrc;
  const exhausted =
    (media.kind === 'video' && videoFailed && (!imageSrc || imageFailed)) ||
    (media.kind === 'image' && (!imageSrc || imageFailed)) ||
    (media.kind === 'video' && !source);

  const seed = fallbackSeed ?? media.name ?? media.caption;
  // Every tile names its content: an empty alt would mark a creative as decoration.
  const label =
    [media.name, media.caption, media.badge].find((text) => text?.trim()) ??
    (media.kind === 'video' ? tUi('m_bc17c1f017') : tUi('m_50e19fda0d'));

  const videoRef = useRef<HTMLVideoElement>(null);
  // `activated` is sticky (the first hover mounts the bytes, which then stay); `hovered`
  // tracks the pointer so the play mark comes back when it leaves.
  const [activated, setActivated] = useState(false);
  const [hovered, setHovered] = useState(false);
  const hoveredRef = useRef(false);
  // ZERO video bytes before hover or play. `preload="none"` on every tile, and a
  // hover-play tile withholds its src until the pointer arrives — strictly stronger than
  // an IntersectionObserver gate: an off-screen tile has nothing to fetch either way. A
  // tile without a poster stays a neutral muted tile with a play mark; no `#t=` first-frame
  // seek, which is a metadata download per tile just to paint a still.
  const resolvedVideoSrc = hoverPlay && !activated ? undefined : source;

  return (
    <div className={cn('relative size-full overflow-hidden rounded-md bg-muted', className)}>
      {exhausted ? (
        <MediaFallbackTile seed={seed} />
      ) : media.kind === 'video' && !videoFailed ? (
        <>
          <video
            // Keyed on the URL: swapping `src` on a live element leaves the previous
            // frame painted until the new one decodes (a <video> does not even reload
            // without an explicit .load()), which reads as "the same media twice" when
            // a carousel is paged quickly.
            key={media.url}
            ref={videoRef}
            src={resolvedVideoSrc}
            poster={poster}
            aria-label={label}
            // A withheld src mounting under `preload="none"` would never load, so the
            // hovered tile asks for the bytes it is about to play; onLoadedData starts it.
            preload={hoverPlay && activated ? 'auto' : 'none'}
            muted
            playsInline
            loop={hoverPlay}
            onError={() => {
              setFailedVideoUrl(media.url);
              requestRecovery();
            }}
            onLoadedData={() => {
              if (hoveredRef.current) void videoRef.current?.play().catch(() => setHovered(false));
            }}
            onPointerEnter={
              hoverPlay
                ? () => {
                    hoveredRef.current = true;
                    setActivated(true);
                    setHovered(true);
                    if (resolvedVideoSrc)
                      void videoRef.current?.play().catch(() => setHovered(false));
                  }
                : undefined
            }
            onPointerLeave={
              hoverPlay
                ? () => {
                    hoveredRef.current = false;
                    setHovered(false);
                    videoRef.current?.pause();
                  }
                : undefined
            }
            className="size-full object-cover"
          >
            <track kind="captions" />
          </video>
          <span
            className={cn(
              'pointer-events-none absolute inset-0 flex items-center justify-center transition-opacity',
              hoverPlay && hovered && 'opacity-0',
            )}
          >
            <Play
              className="size-5 fill-neutral-50/90 text-neutral-50/90 drop-shadow"
              aria-hidden="true"
            />
          </span>
        </>
      ) : showImage && imageSrc ? (
        <Image
          key={imageSrc}
          loading="lazy"
          decoding="async"
          src={imageSrc}
          alt={label}
          fill
          unoptimized
          sizes="(max-width: 768px) 40vw, 240px"
          onError={() => {
            setFailedImageUrl(imageSrc);
            if (!useThumbnail || videoFailed) requestRecovery();
          }}
          onLoad={(event) => {
            const { naturalWidth, naturalHeight } = event.currentTarget;
            if (naturalWidth > 0 && naturalHeight > 0) {
              onLoadDimensions?.({ width: naturalWidth, height: naturalHeight });
            }
          }}
          className="object-cover"
        />
      ) : (
        <span className="flex size-full items-center justify-center text-muted-foreground">
          <File width={18} height={18} aria-hidden="true" />
        </span>
      )}

      {media.badge ? (
        <span className="pointer-events-none absolute left-1 top-1 rounded bg-black/60 px-1.5 py-0.5 font-medium text-3xs text-white">
          {media.badge}
        </span>
      ) : null}
    </div>
  );
}

/** A creative, an attachment or a Library still, larger than its tile, with what it is. */
export function MediaPreviewCard({
  media,
  detail,
  kindLabel: kindOverride,
  source,
  account,
  summary,
}: {
  media: ChatMedia;
  detail?: string | null;
  source?: string;
  account?: string | null;
  summary?: string | null;
  /** What the media is when its tile is only a still of it (a video's poster, a carousel's cover). */
  kindLabel?: string;
}) {
  const tUi = useTranslations('common');
  const kindLabel =
    kindOverride ??
    (media.kind === 'video'
      ? tUi('m_bc17c1f017')
      : media.kind === 'image'
        ? tUi('m_50e19fda0d')
        : tUi('m_0c77aeece8'));
  const permalink = publicMediaLink(media.permalink);
  const host = permalink ? describeSource(permalink)?.host : null;
  const title = media.name?.trim() || media.caption?.trim();
  const caption = media.caption?.trim();
  // The preview only reuses a tile's still. The viewer owns full-size images and playback.
  const still =
    mediaSource(media.thumbnailUrl) ??
    (media.kind === 'image' ? mediaSource(media.url) : undefined);
  const credit = [account?.trim(), source || host].filter(Boolean).join(' · ');

  return (
    <div className="flex min-w-0 flex-col gap-2" data-testid="chat-preview-media">
      {still ? (
        <div className="relative aspect-square max-h-[clamp(5rem,calc(var(--available-height)-9rem),55dvh)] w-full overflow-hidden rounded-lg bg-muted">
          <ChatMediaThumb
            media={{ ...media, kind: 'image', url: still }}
            className="[&_img]:object-contain"
          />
        </div>
      ) : null}
      <div className="flex min-w-0 flex-col gap-1 px-1 pb-1 [overflow-wrap:anywhere]">
        {credit ? <p className="line-clamp-2 font-medium text-sm">{credit}</p> : null}
        {title && title !== credit ? (
          <p className={cn('line-clamp-2 text-sm leading-snug', !credit && 'font-medium')}>
            {title}
          </p>
        ) : null}
        {caption && caption !== title ? (
          <p className="line-clamp-2 text-muted-foreground text-xs">{caption}</p>
        ) : null}
        {summary ? <p className="line-clamp-2 text-xs tabular-nums">{summary}</p> : null}
        <div className="flex flex-wrap items-baseline justify-between gap-x-2 gap-y-1 text-xs">
          <p className="text-muted-foreground tabular-nums">
            {[kindLabel, detail].filter(Boolean).join(' · ')}
          </p>
          {permalink ? (
            <a
              href={permalink}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 text-primary hover:underline focus-visible:outline-2 focus-visible:outline-ring"
            >
              {tUi('m_5eaf58bc5a')}
              <SquareArrowOutUpRight className="size-3" aria-hidden="true" />
            </a>
          ) : null}
        </div>
      </div>
    </div>
  );
}

type ChatMediaCarouselProps = {
  items: readonly ChatMedia[];
  className?: string;
  /** Seed for the fallback letter tile on every slide. */
  fallbackSeed?: string;
  onRecoverItem?: (media: ChatMedia) => void;
  /** Natural dimensions of the FIRST slide, once it paints. */
  onLoadDimensions?: (dims: { width: number; height: number }) => void;
  /** Forwarded to every slide's thumb. */
  hoverPlay?: boolean;
  /** Called with the slide index when the media is activated (click or Enter). */
  onOpen?: (index: number) => void;
};

/**
 * One creative, paged in place — a carousel ad shown the way someone scrolling the feed
 * would see it, rather than flattened to its cover slide.
 *
 * A single-item list renders as a bare thumb with no chrome, so callers can hand this
 * whatever a creative turned out to be without branching on the count first.
 */
export function ChatMediaCarousel({
  items,
  className,
  fallbackSeed,
  onRecoverItem,
  onLoadDimensions,
  hoverPlay = false,
  onOpen,
}: ChatMediaCarouselProps) {
  const tUi = useTranslations('common');

  const [api, setApi] = useState<CarouselApi | null>(null);
  const [current, setCurrent] = useState(0);

  useEffect(() => {
    if (!api) return;
    const syncCurrent = () => setCurrent(api.selectedScrollSnap());
    syncCurrent();
    api.on('select', syncCurrent);
    api.on('reInit', syncCurrent);
    return () => {
      api.off('select', syncCurrent);
      api.off('reInit', syncCurrent);
    };
  }, [api]);

  if (items.length === 0) return null;

  const slide = (media: ChatMedia, index: number) => {
    const thumb = (
      <ChatMediaThumb
        fallbackSeed={fallbackSeed}
        hoverPlay={hoverPlay}
        media={media}
        onLoadDimensions={index === 0 ? onLoadDimensions : undefined}
        onRecover={onRecoverItem}
      />
    );
    if (!onOpen) return thumb;
    return (
      <button
        aria-label={tUi('m_f1d760a593', { v0: String(media.name ?? media.caption ?? 'creative') })}
        className="relative block size-full cursor-zoom-in"
        onClick={(event) => {
          event.stopPropagation();
          onOpen(index);
        }}
        type="button"
      >
        {thumb}
      </button>
    );
  };

  if (items.length === 1) {
    const only = items[0];
    return only ? (
      <div className={cn('relative size-full', className)}>{slide(only, 0)}</div>
    ) : null;
  }

  // The arrows sit inside the tile and surface on hover — a creative grid should read as
  // creatives, not as a row of controls.
  const arrowClass =
    'size-7 border-0 bg-black/55 text-white opacity-0 backdrop-blur-sm transition-opacity ' +
    'group-hover/carousel:opacity-100 hover:bg-black/75 hover:text-white disabled:opacity-0';

  return (
    <div className={cn('group/carousel relative size-full', className)}>
      <Carousel className="size-full" opts={{ loop: false }} setApi={setApi}>
        <CarouselContent className="ml-0 size-full">
          {items.map((media, index) => (
            <CarouselItem className="pl-0" key={media.id}>
              {slide(media, index)}
            </CarouselItem>
          ))}
        </CarouselContent>
        <CarouselPrevious className={cn('left-2', arrowClass)} />
        <CarouselNext className={cn('right-2', arrowClass)} />
      </Carousel>
      <span className="pointer-events-none absolute right-2 top-2 rounded-full bg-black/60 px-2 py-0.5 font-medium text-2xs text-white backdrop-blur-sm">
        {current + 1}/{items.length}
      </span>
    </div>
  );
}

// Filter only the navigable list, leaving every original tile and take in place.
export function ChatMediaViewer({
  items,
  selected,
  title,
  onSelect,
  onRecover,
}: {
  items: readonly ChatMedia[];
  selected: number;
  title: string;
  onSelect: (index: number | null) => void;
  onRecover?: (media: ChatMedia) => void;
}) {
  const t = useTranslations('common');
  const ready = items.flatMap((media, index) =>
    media.kind !== 'file' && mediaSource(media.url) ? [{ media, index }] : [],
  );
  const index = ready.findIndex((entry) => entry.index === selected);
  const current = ready[index]?.media;
  if (!current) return null;
  const href = publicMediaLink(current.permalink);
  return (
    <MediaLightbox
      open
      title={title}
      items={ready.map(({ media }) => ({
        url: media.url,
        caption: media.caption || media.name || title,
        isVideo: media.kind === 'video',
      }))}
      index={index}
      onIndexChange={(next) => onSelect(ready[next]?.index ?? null)}
      onOpenChange={(open) => {
        if (!open) onSelect(null);
      }}
      onMediaError={() => onRecover?.(current)}
      actions={
        href ? (
          <a
            href={href}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 rounded-sm text-sm text-primary hover:underline focus-visible:outline-2"
          >
            <SquareArrowOutUpRight aria-hidden className="size-3.5" />
            {t('m_5eaf58bc5a')}
          </a>
        ) : null
      }
    />
  );
}

type ChatMediaGridProps = {
  items: readonly ChatMedia[];
  /** Title of the lightbox that opens on click. Omit to render the media inert. */
  lightboxTitle?: string;
  className?: string;
  tileClassName?: string;
  /** Per-item fallback seed for the letter tile. */
  fallbackSeedFor?: (media: ChatMedia) => string;
  /** Per-item recovery, forwarded to each thumb (once per failed URL). */
  onRecoverItem?: (media: ChatMedia) => void;
};

/**
 * A grid of media that opens the shared MediaLightbox on click — the lightbox is the one component
 * in the repo that already renders video properly, and no chat surface was using it.
 */
export const ChatMediaGrid = memo(function ChatMediaGrid({
  items,
  lightboxTitle,
  className,
  tileClassName,
  fallbackSeedFor,
  onRecoverItem,
}: ChatMediaGridProps) {
  const tUi = useTranslations('common');

  const [openIndex, setOpenIndex] = useState<number | null>(null);

  const failures = useRef(new Map<string, string>());
  const recover = useCallback(
    (media: ChatMedia) => {
      if (!onRecoverItem || failures.current.get(media.id) === media.url) return;
      failures.current.set(media.id, media.url);
      onRecoverItem(media);
    },
    [onRecoverItem],
  );

  if (!items.length) return null;
  return (
    <>
      <div className={cn('flex flex-wrap gap-2', className)}>
        {items.map((media, index) => {
          const canOpen = Boolean(lightboxTitle && media.kind !== 'file' && mediaSource(media.url));
          const href = publicMediaLink(media.permalink);
          const label = media.name || media.caption || tUi('m_d15d28cf00');
          return (
            <figure key={media.id} className="relative m-0">
              <ChatPreview
                media
                activateOnTap={canOpen}
                trigger={
                  <button
                    type="button"
                    aria-label={label}
                    aria-haspopup={canOpen ? 'dialog' : undefined}
                    className={cn(
                      'relative block size-28 overflow-hidden rounded-lg bg-muted ring-1 ring-inset ring-border/60 focus-visible:outline-2 focus-visible:outline-ring',
                      canOpen ? 'cursor-zoom-in' : 'cursor-default',
                      tileClassName,
                    )}
                    onClick={() => {
                      if (canOpen) setOpenIndex(index);
                    }}
                  >
                    <ChatMediaThumb
                      media={media}
                      preferThumbnail
                      fallbackSeed={fallbackSeedFor?.(media)}
                      onRecover={recover}
                    />
                  </button>
                }
              >
                <MediaPreviewCard media={media} />
              </ChatPreview>
              {href ? (
                <a
                  href={href}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label={tUi('m_6447282c66', { v0: label })}
                  className="absolute right-1 top-1 rounded-md bg-popover/95 p-1.5 text-popover-foreground shadow-xs focus-visible:outline-2 focus-visible:outline-ring"
                >
                  <SquareArrowOutUpRight className="size-3" aria-hidden />
                </a>
              ) : null}
            </figure>
          );
        })}
      </div>
      {lightboxTitle && openIndex !== null ? (
        <ChatMediaViewer
          title={lightboxTitle}
          selected={openIndex}
          onSelect={setOpenIndex}
          items={items}
          onRecover={recover}
        />
      ) : null}
    </>
  );
});
