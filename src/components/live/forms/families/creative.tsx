// Creatives: the ads and posts themselves, each with its figure on top. Drawn only when the
// payload carries real thumbnails; a tile without one shows its name on a neutral ground.

import { useId } from 'react';
import { cn } from '@/lib/utils';
import type { ArchetypeLocale } from '../../archetypes/copy';
import { LiveThumbnail } from '../../media/LiveThumbnail';
import { prefer } from '../prefers';
import { type ItemsShape, meanOf, measuredItems, rankedItems, type VisualItem } from '../shape';
import { Chart, clip, fmt, INK, Label, n1, pctDiff, VIEW_W } from '../svg';
import { type AnyFormSpec, defineForm, type FormChartProps, type FormReading, say } from '../types';

type Measured = VisualItem & { value: number };

const withThumbs = (shape: ItemsShape) => measuredItems(shape).filter((item) => item.thumbnailUrl);

/** Better than the mean, honouring a cost's "lower is better". */
function beatsMean(shape: ItemsShape, value: number, mean: number): boolean {
  return shape.metric.lowIsGood ? value <= mean : value >= mean;
}

function bestRead(shape: ItemsShape, locale: ArchetypeLocale): FormReading {
  const items = rankedItems(shape);
  const best = items[0];
  const worst = items[items.length - 1];
  if (!best || !worst) return { take: shape.metric.label };
  const mean = meanOf(items.map((item) => item.value));
  const off = Math.abs(pctDiff(worst.value, mean));
  return {
    hero: { value: fmt(shape.metric, best.value, locale), caption: clip(best.label, 32) },
    take: shape.metric.lowIsGood
      ? say(
          locale,
          `${clip(best.label, 22)} es el más barato; ${clip(worst.label, 18)}, ${off}% sobre el promedio.`,
          `${clip(best.label, 22)} is cheapest; ${clip(worst.label, 18)} sits ${off}% above average.`,
        )
      : say(
          locale,
          `${clip(best.label, 22)} lidera; ${clip(worst.label, 18)} queda ${off}% bajo el promedio.`,
          `${clip(best.label, 22)} leads; ${clip(worst.label, 18)} sits ${off}% below average.`,
        ),
  };
}

// --- gallery -------------------------------------------------------------------------------

const GALLERY_MAX = 6;

function GalleryChart({ shape, locale }: FormChartProps<'items'>) {
  const items: Measured[] = measuredItems(shape).slice(0, GALLERY_MAX);
  const mean = meanOf(measuredItems(shape).map((item) => item.value));
  return (
    // A tile needs about 4rem for its figure: a narrow card shows fewer tiles (the rest are in
    // "Ver datos") instead of cutting every figure.
    <div className="@container/gallery h-full min-h-20">
      <div
        aria-label={shape.metric.label}
        // One row of tiles that takes the slot's height (a card's chart slot has one), so the tiles
        // never push the take and "Ver datos" out of the cell, at any width.
        className="grid h-full min-h-20 auto-cols-[minmax(0,1fr)] grid-flow-col gap-2"
        data-testid="live-form-chart"
        role="img"
      >
        {items.map((item, index) => {
          const good = beatsMean(shape, item.value, mean);
          return (
            <div
              className={cn(
                'relative grid min-h-0 max-w-full place-items-center overflow-hidden rounded-lg bg-muted',
                index === 3 && 'hidden @[17.5rem]/gallery:grid',
                index === 4 && 'hidden @[22rem]/gallery:grid',
                index >= 5 && 'hidden @[26.5rem]/gallery:grid',
              )}
              data-form-item={item.key}
              key={item.key}
              title={item.label}
            >
              <LiveThumbnail
                className="absolute inset-0 size-full object-cover"
                fallback={
                  // The name sits above the figure's chip, never under it: two lines at most,
                  // broken inside a name with no spaces, ended with an ellipsis.
                  <span
                    className="absolute inset-x-1.5 top-1.5 bottom-7 flex items-center justify-center"
                    data-form-tile-name=""
                  >
                    <span className="line-clamp-2 text-center text-muted-foreground text-xs leading-snug [overflow-wrap:anywhere]">
                      {item.label}
                    </span>
                  </span>
                }
                src={item.thumbnailUrl}
              />
              <span
                className={cn(
                  'absolute bottom-1.5 left-1.5 max-w-[calc(100%-0.75rem)] truncate rounded-md bg-card px-1.5 py-px font-mono font-semibold text-xs tabular-nums',
                  good ? 'text-success-ink' : 'text-destructive-ink',
                )}
                data-form-tone={good ? 'good' : 'bad'}
              >
                {fmt(shape.metric, item.value, locale)}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

const gallery = defineForm({
  id: 'gallery',
  kind: 'items' as const,
  family: 'creative',
  rank: 110,
  prefers: (shape) => prefer(4, Math.min(withThumbs(shape).length, GALLERY_MAX) * 2, 'x'),
  // Three pictures, or every item's when there are only two (QA 2026-12-31, QE-23: two pictured
  // ads drew as bars without them).
  fits: (shape) => {
    const count = measuredItems(shape).length;
    return count >= 2 && withThumbs(shape).length >= Math.min(3, count);
  },
  Chart: GalleryChart,
  read: bestRead,
});

// --- mosaic --------------------------------------------------------------------------------

type Tile = Measured & { x: number; y: number; w: number; h: number };

function splitTiles(
  items: readonly Measured[],
  x: number,
  y: number,
  w: number,
  h: number,
): Tile[] {
  const [only] = items;
  if (items.length === 1 && only) return [{ ...only, x, y, w, h }];
  const total = items.reduce((sum, item) => sum + item.value, 0);
  let acc = 0;
  let cut = 0;
  while (cut < items.length - 1 && acc + (items[cut]?.value ?? 0) <= total / 2) {
    acc += items[cut]?.value ?? 0;
    cut += 1;
  }
  if (cut === 0) {
    acc = items[0]?.value ?? 0;
    cut = 1;
  }
  const ratio = total > 0 ? acc / total : 0.5;
  const a = items.slice(0, cut);
  const b = items.slice(cut);
  return w >= h
    ? [...splitTiles(a, x, y, w * ratio, h), ...splitTiles(b, x + w * ratio, y, w * (1 - ratio), h)]
    : [
        ...splitTiles(a, x, y, w, h * ratio),
        ...splitTiles(b, x, y + h * ratio, w, h * (1 - ratio)),
      ];
}

const MOSAIC_H = 180;
const MOSAIC_MAX = 8;

function MosaicChart({ shape, locale }: FormChartProps<'items'>) {
  const clipBase = useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const items = [...measuredItems(shape)]
    .filter((item) => item.value > 0)
    .sort((a, b) => b.value - a.value)
    .slice(0, MOSAIC_MAX);
  const tiles = splitTiles(items, 0, 0, VIEW_W, MOSAIC_H);
  return (
    <Chart height={MOSAIC_H} label={shape.metric.label}>
      {tiles.map((tile, index) => {
        const clipId = `${clipBase}-tile-${index}`;
        const x = tile.x + 1;
        const y = tile.y + 1;
        const w = Math.max(tile.w - 2, 1);
        const h = Math.max(tile.h - 2, 1);
        return (
          <g data-form-item={tile.key} key={tile.key}>
            <clipPath id={clipId}>
              <rect height={n1(h)} rx={6} width={n1(w)} x={n1(x)} y={n1(y)} />
            </clipPath>
            <rect fill={INK.track} height={n1(h)} rx={6} width={n1(w)} x={n1(x)} y={n1(y)} />
            {tile.thumbnailUrl ? (
              <image
                clipPath={`url(#${clipId})`}
                height={n1(h)}
                href={tile.thumbnailUrl}
                preserveAspectRatio="xMidYMid slice"
                width={n1(w)}
                x={n1(x)}
                y={n1(y)}
              />
            ) : null}
            <title>{`${tile.label}: ${fmt(shape.metric, tile.value, locale)}`}</title>
            {w > 54 && h > 26 ? (
              <>
                <rect
                  fill={INK.card}
                  fillOpacity={0.9}
                  height={18}
                  rx={4}
                  width={n1(Math.min(w - 8, 84))}
                  x={n1(x + 4)}
                  y={n1(y + h - 22)}
                />
                <Label
                  max={Math.max(4, Math.floor((Math.min(w - 8, 84) - 8) / 6.5))}
                  tone="value"
                  x={x + 8}
                  y={y + h - 9}
                >
                  {fmt(shape.metric, tile.value, locale)}
                </Label>
              </>
            ) : null}
          </g>
        );
      })}
    </Chart>
  );
}

const mosaic = defineForm({
  id: 'mosaic',
  kind: 'items' as const,
  family: 'creative',
  rank: 30,
  prefers: () => prefer(4, 6, 'both', true),
  fits: (shape) =>
    shape.metric.additive &&
    withThumbs(shape).length >= 3 &&
    measuredItems(shape).every((item) => item.value >= 0),
  Chart: MosaicChart,
  read: (shape, locale) => {
    const items = [...measuredItems(shape)].sort((a, b) => b.value - a.value);
    const total = items.reduce((sum, item) => sum + item.value, 0);
    const top = items[0];
    if (!top || total <= 0) return { take: shape.metric.label };
    const share = Math.round((top.value / total) * 100);
    return {
      hero: {
        value: fmt(shape.metric, total, locale),
        caption: say(locale, 'en total', 'in total'),
      },
      take: say(
        locale,
        `Tamaño = ${clip(shape.metric.label, 18)}; ${clip(top.label, 18)} se lleva ${share}%.`,
        `Size = ${clip(shape.metric.label, 18)}; ${clip(top.label, 18)} takes ${share}%.`,
      ),
    };
  },
});

export const CREATIVE_FORMS: AnyFormSpec[] = [gallery, mosaic];
