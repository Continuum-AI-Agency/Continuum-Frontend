'use client';

// F24 as its own module (`creative-life`): the active ads with the least life first, each with its
// bar, and in the red zone the Action for the inbox. It reads the same wall the CreativeWall reads
// (one Graph read, shared by the query cache); tapping a row opens the same piece sheet. Loading,
// a failed read, a missing wall and an empty list are the shared Live states (states/), on the
// open canvas like every other surface.

import type { CreativePiece, LiveModule } from '@continuum/contracts';
import { useMemo, useState } from 'react';
import { MoreLine } from '@/components/live/archetypes/primitives';
import { LiveEmpty, LiveError, LiveLoading, LiveShimmer } from '../states/LiveStates';
import { useCreativeWall } from './api';
import { CreativeCard } from './CreativeCard';
import { useCreativesCopy, useCreativesLocale } from './copy';
import { LifeBar } from './LifeBar';

const DEFAULT_ROWS = 8;

/** Least life first; a piece with no reading goes last. */
export function byLife(pieces: readonly CreativePiece[]): CreativePiece[] {
  return [...pieces].sort(
    (a, b) =>
      (a.life.score ?? Number.POSITIVE_INFINITY) - (b.life.score ?? Number.POSITIVE_INFINITY) ||
      a.adId.localeCompare(b.adId),
  );
}

export function CreativeLifeList({ module, brandId }: { module: LiveModule; brandId: string }) {
  const copy = useCreativesCopy();
  const locale = useCreativesLocale();
  const wall = useCreativeWall(brandId, 'cpa', locale);
  const [open, setOpen] = useState<CreativePiece | null>(null);
  const pieces = useMemo(
    () => (wall.data?.pages ?? []).flatMap((page) => (page.status === 'ready' ? page.pieces : [])),
    [wall.data],
  );
  const asked = Number.parseInt(String(module.params.limit ?? ''), 10);
  const rows = Number.isFinite(asked) && asked > 0 ? asked : DEFAULT_ROWS;
  const first = wall.data?.pages[0];
  if (wall.isPending)
    return (
      <LiveLoading className="flex flex-col gap-2" data-testid="creative-life-loading">
        {Array.from({ length: 3 }, (_, i) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: placeholders have no identity
          <LiveShimmer key={i} className="h-12 w-full" />
        ))}
      </LiveLoading>
    );
  if (wall.isError && !first)
    return (
      <LiveError
        onRetry={() => void wall.refetch()}
        reason={copy.readFailed}
        retryLabel={copy.retry}
      />
    );
  if (first && first.status !== 'ready')
    return (
      <LiveEmpty
        className="text-sm"
        data-testid="creative-life-missing"
        inline
        message={first.reason}
      />
    );
  const ranked = byLife(pieces).filter((piece) => piece.life.score !== null);
  if (ranked.length === 0)
    return (
      <LiveEmpty
        className="text-sm"
        data-testid="creative-life-empty"
        inline
        message={copy.lifeListEmpty}
      />
    );
  return (
    <div className="flex flex-col gap-2" data-testid="creative-life-list">
      <ul className="flex flex-col divide-y divide-[var(--live-line-soft)]">
        {ranked.slice(0, rows).map((piece) => (
          <li key={piece.adId} className="flex gap-3 py-2">
            <button
              type="button"
              className="size-12 shrink-0 overflow-hidden rounded-md bg-muted"
              aria-label={copy.openPiece(piece.name)}
              onClick={() => setOpen(piece)}
            >
              {piece.thumbnailUrl ? (
                // biome-ignore lint/performance/noImgElement: platform CDN URLs, not optimizable assets
                <img
                  src={piece.thumbnailUrl}
                  alt=""
                  loading="lazy"
                  className={
                    piece.fatigued ? 'size-full object-cover grayscale' : 'size-full object-cover'
                  }
                />
              ) : null}
            </button>
            <div className="flex min-w-0 flex-1 flex-col gap-1">
              <span className="truncate text-xs font-medium">{piece.name}</span>
              <LifeBar piece={piece} brandId={brandId} locale={locale} compact />
            </div>
          </li>
        ))}
      </ul>
      {ranked.length > rows ? <MoreLine count={ranked.length - rows} /> : null}
      <CreativeCard
        piece={open}
        module={module}
        brandId={brandId}
        locale={locale}
        onClose={() => setOpen(null)}
      />
    </div>
  );
}
