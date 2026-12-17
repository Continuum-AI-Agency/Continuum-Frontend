'use client';

import { type ChatMediaItem, type ChatMediaKind, chatMediaRefKey } from '@continuum/contracts';
import { useTranslations } from 'next-intl';
import { memo, useMemo, useState } from 'react';
import { Film, Layers2, SquareArrowOutUpRight } from '@/components/icons';
import { SkeletonText } from '@/components/ui/skeleton';
import { useChatMediaTiles, useNearViewport } from '@/lib/media/chatMediaRefs';
import { translateControlLabel } from '@/lib/ui/controlLabels';
import { cn } from '@/lib/utils';
import { ChatPreview } from '../ChatPreview';
import { ChatMediaThumb, ChatMediaViewer, MediaFallbackTile, MediaPreviewCard } from './ChatMedia';
import type { ChatMedia } from './media';
import { mediaSource, publicMediaLink } from './previewUrls';

// Every tile is this tall; its width follows the media's own aspect, or the kind's when the
// provider does not report one (Instagram). Sizes are fixed before a byte arrives, so a strip
// filling in never moves the transcript.
export const MEDIA_STRIP_TILE_HEIGHT = 120;
const KIND_ASPECT: Record<ChatMediaKind, number> = { image: 1, carousel: 4 / 5, video: 9 / 16 };
const MIN_ASPECT = 9 / 16;
const MAX_ASPECT = 16 / 9;

export function mediaStripTileWidth(
  item: Pick<ChatMediaItem, 'kind' | 'w' | 'h'>,
  tileHeight = MEDIA_STRIP_TILE_HEIGHT,
): number {
  const aspect = item.w && item.h ? item.w / item.h : KIND_ASPECT[item.kind];
  return Math.round(tileHeight * Math.min(MAX_ASPECT, Math.max(MIN_ASPECT, aspect)));
}

const KIND_LABEL: Record<ChatMediaKind, string> = {
  image: 'Image',
  carousel: 'Carousel',
  video: 'Video',
};

function formatDuration(ms: number): string {
  const total = Math.round(ms / 1000);
  return `${Math.floor(total / 60)}:${`${total % 60}`.padStart(2, '0')}`;
}

type TileState = 'pending' | 'ready' | 'empty';

const platforms = {
  instagram: 'Instagram',
  facebook: 'Facebook',
  tiktok: 'TikTok',
  youtube: 'YouTube',
  linkedin: 'LinkedIn',
  x: 'X',
  unsplash: 'Unsplash',
};

function attribution(item: ChatMediaItem, own: string, competitor: string) {
  const ref = item.ref;
  if (ref.type === 'competitor')
    return [competitor, ref.source === 'instagram' ? 'Instagram' : 'Meta Ad Library'].join(' · ');
  if (ref.type === 'platform')
    return ref.platform === 'unsplash'
      ? platforms.unsplash
      : [own, platforms[ref.platform]].join(' · ');
  return '';
}

type PreviewContext = {
  account?: string | null;
  caption?: string | null;
  detail?: string | null;
};

const MediaStripTile = memo(function MediaStripTile({
  index,
  item,
  media,
  state,
  onRecover,
  onOpen,
  compact,
  source,
  previewContext,
}: {
  index: number;
  item: ChatMediaItem;
  media: ChatMedia;
  state: TileState;
  onRecover: (key: string) => void;
  onOpen: (index: number) => void;
  compact: boolean;
  source: string;
  previewContext?: PreviewContext;
}) {
  const tUi = useTranslations('common');
  const name = media.name ?? tUi('m_0c77aeece8');
  const href = media.permalink;
  const duration =
    item.kind === 'video' && item.durationMs ? formatDuration(item.durationMs) : null;
  const kind =
    item.kind === 'video'
      ? tUi('chatVideoPoster')
      : translateControlLabel(KIND_LABEL[item.kind], tUi);
  const Glyph = item.kind === 'video' ? Film : item.kind === 'carousel' ? Layers2 : null;
  const body = (
    <>
      {state === 'ready' ? (
        <ChatMediaThumb
          media={media}
          fallbackSeed={item.label}
          onRecover={() => onRecover(media.id)}
        />
      ) : state === 'pending' ? (
        <SkeletonText className="block size-full rounded-none" />
      ) : (
        <MediaFallbackTile seed={item.label} />
      )}
      {Glyph ? (
        <span className="pointer-events-none absolute left-1 top-1 flex items-center gap-1 rounded bg-popover/95 px-1 py-0.5 text-3xs tabular-nums text-popover-foreground shadow-xs">
          <Glyph aria-hidden className="size-3" />
          {!compact ? duration : null}
        </span>
      ) : null}
    </>
  );
  const frame =
    'relative block size-full overflow-hidden rounded-lg bg-muted focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring';
  const external = tUi('m_6447282c66', { v0: name });
  if (state !== 'ready') {
    return state === 'empty' && href ? (
      <a
        href={href}
        target="_blank"
        rel="noopener noreferrer"
        className={frame}
        aria-label={external}
      >
        {body}
        <SquareArrowOutUpRight aria-hidden className="absolute bottom-1 right-1 size-3" />
      </a>
    ) : (
      <span role="img" aria-label={name} className={frame}>
        {body}
      </span>
    );
  }
  return (
    <>
      <ChatPreview
        media
        activateOnTap
        trigger={
          <button
            type="button"
            aria-label={name}
            aria-haspopup="dialog"
            className={cn(frame, 'cursor-zoom-in')}
            onClick={() => onOpen(index)}
          >
            {body}
          </button>
        }
      >
        <MediaPreviewCard
          media={{ ...media, caption: previewContext?.caption?.trim() || item.label }}
          source={source}
          account={previewContext?.account}
          summary={previewContext?.detail}
          kindLabel={kind}
          detail={duration}
        />
      </ChatPreview>
      {href && !compact ? (
        <a
          href={href}
          target="_blank"
          rel="noopener noreferrer"
          aria-label={external}
          className="absolute right-1 bottom-1 rounded-md bg-popover/95 p-1.5 text-popover-foreground shadow-xs focus-visible:outline-2 focus-visible:outline-ring"
        >
          <SquareArrowOutUpRight aria-hidden className="size-3" />
        </a>
      ) : null}
    </>
  );
});

type MediaStripProps = {
  brandId: string | null | undefined;
  items: readonly ChatMediaItem[];
  /** How many the source found; above items.length the strip was capped. */
  total?: number;
  /** What the strip is ("Recent media"); names the group for assistive tech. */
  label?: string;
  className?: string;
  /** Identifies the strip in the DOM (the tool call it belongs to). */
  stripId?: string;
  /** Tiles shorter than the chat's (a batch card's rows); widths follow from it. */
  tileHeight?: number;
  /** A single preview beside post details. The parent supplies its width. */
  cover?: boolean;
  /** Context for a single post cover. Its row already shows these details. */
  previewContext?: PreviewContext;
  /** Explicitly revealed results join the same signing batch even below the fold. */
  eager?: boolean;
};

/**
 * One renderer for every media strip: a tool result in the Organic chat, and headless outputs.
 * Items are refs; the strip signs them in one call on view and re-signs a tile that fails.
 */
export const MediaStrip = memo(function MediaStrip(props: MediaStripProps) {
  // Signed pixels, pending retries and an open viewer belong to exactly one brand.
  return <SignedStrip key={props.brandId} {...props} />;
});

function SignedStrip({
  cover = false,
  previewContext,
  eager = false,
  brandId,
  items,
  total,
  label,
  className,
  stripId,
  tileHeight = MEDIA_STRIP_TILE_HEIGHT,
}: MediaStripProps) {
  const tUi = useTranslations('common');

  const refs = useMemo(() => items.map((item) => item.ref), [items]);
  const [observe, near] = useNearViewport();
  const { tiles, settled, recover } = useChatMediaTiles(brandId, refs, { enabled: eager || near });
  const [openIndex, setOpenIndex] = useState<number | null>(null);
  const square = cover && items.length === 1;
  const context = items.length === 1 ? previewContext : undefined;
  const compact = square || tileHeight < MEDIA_STRIP_TILE_HEIGHT;
  const more = Math.max(0, (total ?? items.length) - items.length);
  const title = label ?? tUi('m_0c77aeece8');
  const groupLabel =
    title +
    ': ' +
    (more > 0
      ? tUi('chatMediaPosition', { position: items.length, count: total ?? items.length })
      : items.length);
  const rows = useMemo(
    () =>
      items.map((sourceItem, index) => {
        const key = chatMediaRefKey(sourceItem.ref);
        const signed = tiles.get(key);
        const item =
          signed?.posterUrl && sourceItem.ref.type === 'library'
            ? { ...sourceItem, kind: 'video' as const }
            : sourceItem;
        const url = mediaSource(signed?.thumbUrl) ?? mediaSource(signed?.posterUrl);
        const state: TileState = url ? 'ready' : signed || settled ? 'empty' : 'pending';
        const name =
          context?.caption?.trim() ||
          item.label?.trim() ||
          translateControlLabel(KIND_LABEL[item.kind], tUi) +
            ' ' +
            tUi('chatMediaPosition', { position: index + 1, count: items.length });
        const source = attribution(item, tUi('chatOwnPost'), tUi('chatCompetitorPost'));
        // Signed strip URLs are stills, including the poster of a video.
        const media: ChatMedia = {
          id: key,
          url: url ?? '',
          kind: 'image',
          name,
          permalink: publicMediaLink(item.permalink),
          caption: [
            source,
            context?.account,
            name,
            context?.detail,
            item.kind === 'video' ? tUi('chatVideoPoster') : null,
            item.durationMs ? formatDuration(item.durationMs) : null,
          ]
            .filter(Boolean)
            .join(' · '),
        };
        return { item, media, state, source };
      }),
    [items, tiles, settled, tUi, context],
  );
  const sharedSource = rows.every((row) => row.source === rows[0]?.source) ? rows[0]?.source : '';
  return (
    <figure
      ref={observe}
      data-slot="media-strip"
      data-strip-id={stripId}
      aria-label={groupLabel}
      className={cn('m-0 min-w-0 max-w-full', className)}
    >
      {label || sharedSource ? (
        <figcaption
          className={cn(
            'mb-1.5 flex flex-wrap items-baseline gap-x-2 gap-y-0.5 text-xs',
            compact && 'sr-only',
          )}
        >
          {label ? <span className="font-medium">{label}</span> : null}
          {sharedSource ? <span className="text-muted-foreground">{sharedSource}</span> : null}
        </figcaption>
      ) : null}
      <ul
        className={cn(
          'flex overflow-x-auto',
          !compact && 'snap-x gap-2 pb-1',
          compact && items.length > 1 && 'gap-1.5',
        )}
      >
        {rows.map(({ item, media, state, source }, index) => {
          const detail = compact ? null : item.label?.trim();
          const credit = !compact && !sharedSource && source;
          return (
            <li
              key={media.id + ':' + index}
              data-media-key={media.id}
              data-tile-state={state}
              className={cn(
                'relative shrink-0 snap-start',
                square && 'aspect-square w-full',
                credit && detail ? 'mb-12' : credit ? 'mb-8' : detail ? 'mb-5' : '',
              )}
              style={
                square
                  ? undefined
                  : { width: mediaStripTileWidth(item, tileHeight), height: tileHeight }
              }
            >
              <MediaStripTile
                item={item}
                media={media}
                state={state}
                compact={compact}
                source={source}
                previewContext={context}
                index={index}
                onOpen={setOpenIndex}
                onRecover={recover}
              />
              {credit || detail ? (
                <div className="absolute inset-x-0 top-full mt-1 text-2xs leading-3.5">
                  {credit ? (
                    <span className="line-clamp-2 font-medium" title={source}>
                      {credit}
                    </span>
                  ) : null}
                  {detail ? (
                    <span className="block truncate text-muted-foreground" title={detail}>
                      {detail}
                    </span>
                  ) : null}
                </div>
              ) : null}
            </li>
          );
        })}
        {more > 0 ? (
          <li
            className="flex shrink-0 items-center justify-center rounded-md border border-border/60 px-3 text-xs tabular-nums text-muted-foreground"
            style={{ height: tileHeight }}
          >
            +{more}
            {tUi('m_84b30f4ef3')}
          </li>
        ) : null}
      </ul>
      {openIndex !== null ? (
        <ChatMediaViewer
          title={title}
          selected={openIndex}
          onSelect={setOpenIndex}
          items={rows.map((row) => row.media)}
          onRecover={(media) => recover(media.id)}
        />
      ) : null}
    </figure>
  );
}
