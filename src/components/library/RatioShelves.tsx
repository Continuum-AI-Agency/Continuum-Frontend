'use client';

import {
  LIBRARY_ASPECT_RATIO_BINS,
  type LibraryAspectRatioBin,
  libraryAspectRatioBin,
  type MediaAsset,
} from '@continuum/contracts';
import { useTranslations } from 'next-intl';
import type { ComponentProps } from 'react';
import { MediaGrid } from './MediaGrid';

function shelfFor(asset: MediaAsset): LibraryAspectRatioBin {
  return asset.aspectRatio ?? libraryAspectRatioBin(asset.width, asset.height) ?? 'other';
}

export function groupAssetsByRatio(
  assets: readonly MediaAsset[],
): { bin: LibraryAspectRatioBin; assets: MediaAsset[] }[] {
  return LIBRARY_ASPECT_RATIO_BINS.map((bin) => ({
    bin,
    assets: assets.filter((asset) => shelfFor(asset) === bin),
  })).filter((group) => group.assets.length > 0);
}

/** Each shelf's first card's place on the page, so "the first ten cards" means the page's. */
export function shelfFirstIndexes(groups: readonly { assets: readonly unknown[] }[]): number[] {
  let next = 0;
  return groups.map((group) => {
    const first = next;
    next += group.assets.length;
    return first;
  });
}

const SHELF_LABEL_KEYS = {
  '9:16': 'ratioShelfStory',
  '4:5': 'ratioShelfFeed',
  '1:1': 'square_c11092bc',
  '16:9': 'ratioShelfLandscape',
  other: 'boardOther',
} as const satisfies Record<LibraryAspectRatioBin, string>;

type Props = ComponentProps<typeof MediaGrid> & {
  onSelectBin?: (bin: LibraryAspectRatioBin) => void;
};

export function RatioShelves({ onSelectBin, ...gridProps }: Props) {
  const t = useTranslations('library');
  const grouped = groupAssetsByRatio(gridProps.assets);

  if (grouped.length === 0) {
    return <MediaGrid {...gridProps} />;
  }

  const firstIndexOf = shelfFirstIndexes(grouped);

  return (
    <div className="flex flex-col gap-8">
      {grouped.map((group, index) => (
        <section key={group.bin} className="space-y-3">
          <h2 className="text-sm font-semibold text-muted-foreground">
            {onSelectBin ? (
              <button
                type="button"
                className="hover:text-foreground"
                onClick={() => onSelectBin(group.bin)}
              >
                {t(SHELF_LABEL_KEYS[group.bin])}
              </button>
            ) : (
              t(SHELF_LABEL_KEYS[group.bin])
            )}
            <span className="ml-2 text-xs font-normal tabular-nums">{group.assets.length}</span>
          </h2>
          <MediaGrid
            {...gridProps}
            previewFrame="native"
            assets={group.assets}
            firstIndex={firstIndexOf[index]}
            emptyHint={undefined}
            onLoadMore={index === grouped.length - 1 ? gridProps.onLoadMore : undefined}
            hasMore={index === grouped.length - 1 ? gridProps.hasMore : false}
            loadingMore={index === grouped.length - 1 ? gridProps.loadingMore : false}
          />
        </section>
      ))}
    </div>
  );
}
