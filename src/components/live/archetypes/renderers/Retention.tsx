'use client';

// retention (V2, F25) — how many viewers are still watching at each quartile, drawn over the
// video's own poster: the x axis is the video's timeline (25 %, 50 %, 75 %, 95 %, 100 % of its
// length), the curve's height the share still watching. Hook (3-second plays over impressions) and
// hold (ThruPlays over 3-second plays) sit beside it. When the account returned no quartiles the
// module draws hook and hold only and says why — the curve is never guessed. Every figure written
// under the curve is the payload's own.

import {
  LIVE_RETENTION_MARK_AT,
  type LiveSelectionElement,
  type RetentionData,
} from '@continuum/contracts';
import { Film } from '@/components/icons';
import { SelectableMark } from '@/components/live/ask/Selectable';
import { cn } from '@/lib/utils';
import { LiveEmpty } from '../../states/LiveStates';
import { useArchetypeCopy } from '../copy';
import { ArchetypeRoot, Caption, FigureValue } from '../primitives';
import type { ArchetypeViewProps } from '../types';

type CurvePoint = { at: number; level: number };

/** Curve vertices (x = share of the video, y = share still watching), measured points only. */
export function retentionCurve(data: RetentionData): CurvePoint[] {
  const base =
    data.plays?.value ?? Math.max(0, ...data.points.map((point) => point.viewers.value ?? 0));
  const points: CurvePoint[] = [];
  if (data.plays?.value != null && data.plays.value > 0) points.push({ at: 0, level: 1 });
  for (const point of data.points) {
    const share =
      point.share?.value ??
      (point.viewers.value != null && base > 0 ? point.viewers.value / base : null);
    if (share == null || !Number.isFinite(share)) continue;
    points.push({ at: LIVE_RETENTION_MARK_AT[point.mark], level: Math.max(0, Math.min(1, share)) });
  }
  return points.sort((a, b) => a.at - b.at);
}

function curvePath(points: readonly CurvePoint[]): { line: string; area: string } {
  const xy = points.map((point) => [point.at * 100, 96 - point.level * 88] as const);
  const line = xy
    .map(([x, y], index) => `${index === 0 ? 'M' : 'L'}${x.toFixed(2)} ${y.toFixed(2)}`)
    .join(' ');
  const first = xy[0];
  const last = xy[xy.length - 1];
  const area =
    first && last ? `${line} L${last[0].toFixed(2)} 100 L${first[0].toFixed(2)} 100 Z` : '';
  return { line, area };
}

export function RetentionView({ module, data, size }: ArchetypeViewProps<'retention'>) {
  const copy = useArchetypeCopy();
  const curve = retentionCurve(data);
  const drawn = curve.length >= 2;
  const { line, area } = drawn ? curvePath(curve) : { line: '', area: '' };
  const showVideo = size !== 'S';
  const pointElement = (point: RetentionData['points'][number]): LiveSelectionElement => ({
    kind: 'point',
    label: `${Math.round(LIVE_RETENTION_MARK_AT[point.mark] * 100)}%`,
    key: point.mark,
    ...(point.viewers.value == null
      ? {}
      : { value: point.viewers.value, unit: point.viewers.unit }),
  });
  return (
    <ArchetypeRoot archetype="retention" size={size}>
      <div
        className={cn(
          'flex min-w-0 gap-3',
          // A short, narrow piece (an M cell) has no height for the poster above the figures:
          // they sit beside it, so the quartiles still show without scrolling the card. In a
          // piece the poster is never taller than the piece leaves after the frame and the
          // quartile row (its width alone would push them out of the cell).
          showVideo
            ? '@md/archetype:flex-row [@container_piece_(max-width:30rem)_and_(max-height:22rem)]:flex-row flex-col'
            : 'flex-col',
        )}
      >
        {showVideo ? (
          <figure
            className="relative aspect-video w-full shrink-0 overflow-hidden rounded-md bg-muted [@container_piece_(min-height:1px)]:max-h-[clamp(5rem,calc(100cqh-8.5rem),16rem)] @md/archetype:w-3/5 [@container_piece_(max-width:30rem)_and_(max-height:22rem)]:w-1/2 [@container_piece_(max-width:30rem)_and_(max-height:22rem)]:self-start"
            data-testid="live-retention-video"
          >
            {data.video.posterUrl ? (
              // biome-ignore lint/performance/noImgElement: platform CDN URLs, not optimizable assets
              <img
                alt={data.video.title ?? ''}
                className="absolute inset-0 size-full object-cover opacity-80"
                loading="lazy"
                src={data.video.posterUrl}
              />
            ) : (
              <span className="absolute inset-0 flex items-center justify-center text-muted-foreground">
                <Film aria-hidden="true" className="size-6" />
                <span className="sr-only">{copy.noThumbnail}</span>
              </span>
            )}
            {drawn ? (
              <svg
                aria-label={copy.retentionCurve}
                className="absolute inset-0 size-full"
                data-testid="live-retention-curve"
                preserveAspectRatio="none"
                role="img"
                viewBox="0 0 100 100"
              >
                <path d={area} fill="var(--live-series-1)" fillOpacity={0.28} />
                <path
                  d={line}
                  fill="none"
                  stroke="var(--live-series-1)"
                  strokeLinejoin="round"
                  strokeWidth={2}
                  vectorEffect="non-scaling-stroke"
                />
                <path
                  d={line}
                  fill="none"
                  stroke="white"
                  strokeOpacity={0.5}
                  strokeWidth={0.75}
                  vectorEffect="non-scaling-stroke"
                />
              </svg>
            ) : null}
            {data.video.title ? (
              <figcaption className="absolute inset-x-0 bottom-0 truncate bg-gradient-to-t from-black/70 to-transparent px-2 pt-4 pb-1 text-white text-xs">
                {data.video.title}
              </figcaption>
            ) : null}
          </figure>
        ) : null}
        <dl className="grid min-w-0 flex-1 grid-cols-2 content-start gap-x-4 gap-y-2">
          {data.hook ? (
            <div className="flex min-w-0 flex-col">
              <dt className="truncate text-muted-foreground text-xs">{copy.hook}</dt>
              <dd>
                <FigureValue className="text-xl" figure={data.hook} />
              </dd>
            </div>
          ) : null}
          {data.hold ? (
            <div className="flex min-w-0 flex-col">
              <dt className="truncate text-muted-foreground text-xs">{copy.hold}</dt>
              <dd>
                <FigureValue className="text-xl" figure={data.hold} />
              </dd>
            </div>
          ) : null}
          {data.plays ? (
            <div className="flex min-w-0 flex-col">
              <dt className="truncate text-muted-foreground text-xs">
                {data.plays.label || copy.plays}
              </dt>
              <dd>
                <FigureValue compact figure={data.plays} />
              </dd>
            </div>
          ) : null}
          <div className="flex min-w-0 flex-col">
            <dt className="truncate text-muted-foreground text-xs">{data.duration.label}</dt>
            <dd>
              <FigureValue compact figure={data.duration} />
            </dd>
          </div>
        </dl>
      </div>
      {data.points.length > 0 ? (
        <ol className="grid grid-cols-5 gap-1.5" data-testid="live-retention-marks">
          {data.points.map((point) => (
            <SelectableMark
              as="li"
              className="flex min-w-0 flex-col gap-0.5 border-t pt-1"
              element={pointElement(point)}
              key={point.mark}
              module={module}
            >
              <span className="text-muted-foreground text-xs tabular-nums">
                {Math.round(LIVE_RETENTION_MARK_AT[point.mark] * 100)}%
              </span>
              {point.share ? (
                <FigureValue className="text-sm" compact figure={point.share} />
              ) : null}
              {size !== 'S' || !point.share ? (
                <FigureValue
                  className={cn(
                    point.share ? 'font-normal text-muted-foreground text-xs' : 'text-sm',
                  )}
                  compact
                  figure={point.viewers}
                />
              ) : null}
            </SelectableMark>
          ))}
        </ol>
      ) : (
        <LiveEmpty data-not-measured="" inline message={data.note ?? copy.noQuartiles} />
      )}
      {data.points.length > 0 && data.note ? <Caption>{data.note}</Caption> : null}
    </ArchetypeRoot>
  );
}
