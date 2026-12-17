'use client';

// One piece of the wall: its real thumbnail as the tile, its border the performance against the
// wall's average (good / about average / bad), desaturated when its life bar is in the red zone.
// A video plays muted while the cursor rests on it (its source is asked for on the first hover);
// clicking opens the piece's sheet. Dragged onto the Live chat, it attaches as a typed reference.

import type { CreativePiece, LiveTone } from '@continuum/contracts';
import { useState } from 'react';
import { Film, ImageOff, Layers2 } from '@/components/icons';
import { cn } from '@/lib/utils';
import { referenceDragProps } from '../composer/references';
import { LiveThumbnail } from '../media/LiveThumbnail';
import { useCreativeMedia } from './api';
import { type CreativesLocale, useCreativesCopy } from './copy';
import { pieceReference } from './reference';

/** The border each verdict draws (semantic tokens, both themes). */
export const TONE_BORDER: Record<LiveTone, string> = {
  good: 'border-success',
  bad: 'border-destructive',
  warning: 'border-warning',
  neutral: 'border-border',
  info: 'border-primary',
};

export type CreativeTileProps = {
  piece: CreativePiece;
  brandId: string;
  locale: CreativesLocale;
  onOpen(piece: CreativePiece): void;
  className?: string;
};

export function CreativeTile({ piece, brandId, locale, onOpen, className }: CreativeTileProps) {
  const copy = useCreativesCopy();
  const [hovered, setHovered] = useState(false);
  const [asked, setAsked] = useState(false);
  const video = piece.format === 'video' && piece.videoId !== null;
  const media = useCreativeMedia(brandId, piece.adId, locale, video && asked);
  const source = media.data?.mediaUrl ?? null;
  const playing = hovered && source !== null;
  const tone = piece.performance.tone;
  return (
    <button
      type="button"
      {...referenceDragProps(pieceReference(brandId, piece))}
      className={cn(
        'group/tile relative h-full w-full overflow-hidden rounded-md border-2 bg-muted text-left',
        // The drag is the tile's (a typed reference), never its image's URL.
        '[&_img]:pointer-events-none',
        'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring',
        TONE_BORDER[tone],
        className,
      )}
      data-testid="creative-tile"
      data-ad-id={piece.adId}
      data-tone={tone}
      data-fatigued={piece.fatigued ? '' : undefined}
      aria-label={copy.openPiece(piece.name)}
      onClick={() => onOpen(piece)}
      onMouseEnter={() => {
        setHovered(true);
        if (video) setAsked(true);
      }}
      onMouseLeave={() => setHovered(false)}
      onFocus={() => video && setAsked(true)}
    >
      <LiveThumbnail
        src={piece.thumbnailUrl}
        decoding="async"
        className={cn(
          'absolute inset-0 size-full object-cover transition-[filter,opacity] duration-300',
          piece.fatigued && 'opacity-80 grayscale',
          playing && 'opacity-0',
        )}
        data-testid="creative-tile-thumb"
        fallback={
          <span className="absolute inset-0 flex items-center justify-center text-muted-foreground">
            <ImageOff className="size-5" aria-hidden />
          </span>
        }
      />
      {playing ? (
        <video
          src={source}
          muted
          autoPlay
          loop
          playsInline
          aria-label={copy.videoMuted}
          className={cn('absolute inset-0 size-full object-cover', piece.fatigued && 'grayscale')}
          data-testid="creative-tile-video"
        />
      ) : null}
      <span className="absolute top-1 left-1 flex items-center gap-1 rounded bg-background/80 px-1 py-0.5 text-[10px] text-foreground">
        {piece.format === 'video' ? <Film className="size-3" aria-hidden /> : null}
        {piece.format === 'carousel' ? <Layers2 className="size-3" aria-hidden /> : null}
        <span className="tabular-nums">
          {piece.spend.value === null
            ? '—'
            : new Intl.NumberFormat(locale === 'es' ? 'es-MX' : 'en-US', {
                style: piece.spend.currency ? 'currency' : 'decimal',
                ...(piece.spend.currency ? { currency: piece.spend.currency } : {}),
                notation: 'compact',
                maximumFractionDigits: 1,
              }).format(piece.spend.value)}
        </span>
      </span>
      <span className="sr-only">{piece.name}</span>
    </button>
  );
}
