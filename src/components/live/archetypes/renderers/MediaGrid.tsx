'use client';

// media_grid — creatives and posts as thumbnails with the figures that judge them. Columns follow
// the container (two on a rail, up to four across the focus). A thumbnail the platform did not
// give is said in words, never replaced by a stock image.

import type { LiveMediaItem } from '@continuum/contracts';
import { ImageOff, Images, Play } from 'lucide-react';
import { useState } from 'react';
import { mediaItemElement } from '@/components/live/ask/elements';
import { SelectableRow } from '@/components/live/ask/Selectable';
import { cn } from '@/lib/utils';
import { LiveEmpty } from '../../states/LiveStates';
import { useArchetypeCopy } from '../copy';
import {
  ActionButton,
  ArchetypeRoot,
  FigureValue,
  MoreLine,
  ReadContext,
  ToneBadge,
} from '../primitives';
import type { ArchetypeSize, ArchetypeViewProps } from '../types';

const ITEMS_BY_SIZE: Record<ArchetypeSize, number> = { S: 2, M: 4, L: 6, XL: 12 };

function Thumbnail({ item }: { item: LiveMediaItem }) {
  const copy = useArchetypeCopy();
  const [failed, setFailed] = useState(false);
  const KindIcon = item.kind === 'video' ? Play : item.kind === 'carousel' ? Images : null;
  return (
    <div className="relative aspect-square w-full overflow-hidden rounded-md bg-muted">
      {item.thumbnailUrl && !failed ? (
        // biome-ignore lint/performance/noImgElement: platform thumbnails are signed, unoptimisable URLs
        <img
          alt={item.caption ?? item.entity?.name ?? ''}
          className="size-full object-cover"
          loading="lazy"
          onError={() => setFailed(true)}
          // A server-rendered thumbnail can fail before React attaches onError (an expired signed
          // URL): caught here, or the browser's broken-image glyph and alt text stay on screen.
          ref={(image) => {
            if (image?.complete && image.naturalWidth === 0) setFailed(true);
          }}
          src={item.thumbnailUrl}
        />
      ) : (
        // The placeholder is an icon: its sentence is the tooltip, not text on every tile.
        <div
          className="flex size-full items-center justify-center text-muted-foreground"
          data-no-thumbnail=""
          title={copy.noThumbnail}
        >
          <ImageOff aria-hidden="true" className="size-5" />
          <span className="sr-only">{copy.noThumbnail}</span>
        </div>
      )}
      {KindIcon ? (
        <span
          className="absolute top-1.5 right-1.5 rounded-full bg-background/80 p-1 backdrop-blur"
          data-media-kind={item.kind}
        >
          <KindIcon aria-hidden="true" className="size-3" />
        </span>
      ) : null}
      {item.badge ? (
        <ToneBadge
          badge={item.badge}
          className="absolute bottom-1.5 left-1.5 bg-background/85 backdrop-blur"
        />
      ) : null}
    </div>
  );
}

export function MediaGridView({ module, data, size }: ArchetypeViewProps<'media_grid'>) {
  const copy = useArchetypeCopy();
  const shown = data.items.slice(0, ITEMS_BY_SIZE[size]);
  const hidden = data.items.length - shown.length + (data.more ?? 0);
  const figuresShown = size === 'S' ? 1 : size === 'M' ? 2 : 4;
  return (
    <ArchetypeRoot archetype="media_grid" size={size}>
      {data.orderedBy ? <ReadContext>{data.orderedBy}</ReadContext> : null}
      {shown.length === 0 ? (
        <LiveEmpty inline message={copy.noItems} />
      ) : (
        <ul
          className={cn(
            'grid grid-cols-2 gap-3',
            '@lg/archetype:grid-cols-3 @3xl/archetype:grid-cols-4',
          )}
        >
          {shown.map((item) => (
            <SelectableRow
              className="flex min-w-0 flex-col gap-1.5"
              data-media-id={item.id}
              element={mediaItemElement(item)}
              key={item.id}
              module={module}
            >
              {item.mediaUrl ? (
                <a
                  aria-label={copy.openOriginal}
                  className="rounded-md focus-visible:outline-2 focus-visible:outline-ring"
                  href={item.mediaUrl}
                  rel="noreferrer"
                  target="_blank"
                >
                  <Thumbnail item={item} />
                </a>
              ) : (
                <Thumbnail item={item} />
              )}
              {item.caption ? (
                <p
                  className="truncate text-xs leading-snug"
                  data-media-caption=""
                  title={item.caption}
                >
                  {item.caption}
                </p>
              ) : null}
              {item.figures && item.figures.length > 0 ? (
                <dl className="grid grid-cols-2 gap-x-2 gap-y-0.5">
                  {item.figures.slice(0, figuresShown).map((figure) => (
                    <div className="flex min-w-0 flex-col" key={figure.label}>
                      <dt className="truncate text-muted-foreground text-xs">{figure.label}</dt>
                      <dd className="text-xs">
                        <FigureValue compact figure={figure} />
                      </dd>
                    </div>
                  ))}
                </dl>
              ) : null}
              {item.action && size !== 'S' ? (
                <ActionButton action={item.action} module={module} variant="ghost" />
              ) : null}
            </SelectableRow>
          ))}
        </ul>
      )}
      <MoreLine count={hidden} />
    </ArchetypeRoot>
  );
}
