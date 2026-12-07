'use client';

// breakdown — a total sliced by one dimension. Up to five slices with known shares draw as a donut
// with a direct-labelled legend (one categorical slot per slice, in fixed order); anything else —
// more slices, an unmeasured share, a small module — draws as bars in one hue, longest first as
// the read listed them. The share and the figure are always written, never left to the mark.

import type { BreakdownData } from '@continuum/contracts';
import { breakdownSliceElement, SelectableRow } from '@/components/live/ask';
import { cn } from '@/lib/utils';
import { useArchetypeCopy, useArchetypeLocale } from '../copy';
import { fitClass } from '../fit';
import { barPercent, maxMeasured } from '../format';
import {
  ArchetypeRoot,
  Caption,
  FigureValue,
  MoreLine,
  seriesColor,
  ValueBar,
} from '../primitives';
import { type ArchetypeViewProps, ROWS_BY_SIZE } from '../types';

const DONUT_MAX_SLICES = 5;

export function breakdownForm(data: BreakdownData, size: string): 'donut' | 'bars' {
  if (size === 'S') return 'bars';
  if (data.slices.length > DONUT_MAX_SLICES || data.slices.length < 2) return 'bars';
  if (!data.slices.every((slice) => slice.share != null)) return 'bars';
  // A ring with one slice at 100 % says nothing a bar does not say better.
  return data.slices.filter((slice) => (slice.share ?? 0) > 0).length >= 2 ? 'donut' : 'bars';
}

function shareLabel(share: number | null, locale: string): string | null {
  if (share == null) return null;
  return new Intl.NumberFormat(locale, { style: 'percent', maximumFractionDigits: 1 }).format(
    share,
  );
}

/** Arc paths for a ring of radius 40 (inner 28) around 50,50, with a 2-unit gap between slices. */
export function donutArcs(shares: readonly number[]): string[] {
  const total = shares.reduce((sum, share) => sum + share, 0) || 1;
  const outer = 40;
  const inner = 28;
  const gap = shares.length > 1 ? 0.02 : 0;
  let start = -Math.PI / 2;
  return shares.map((share) => {
    const sweep = (share / total) * Math.PI * 2;
    const a0 = start + gap / 2;
    const a1 = start + Math.max(sweep - gap / 2, gap / 2 + 0.0001);
    start += sweep;
    const large = a1 - a0 > Math.PI ? 1 : 0;
    const point = (radius: number, angle: number) =>
      `${(50 + radius * Math.cos(angle)).toFixed(3)} ${(50 + radius * Math.sin(angle)).toFixed(3)}`;
    if (sweep >= Math.PI * 2 - 0.0001) {
      return `M${point(outer, 0)} A${outer} ${outer} 0 1 1 ${point(outer, Math.PI)} A${outer} ${outer} 0 1 1 ${point(outer, 0)} M${point(inner, 0)} A${inner} ${inner} 0 1 0 ${point(inner, Math.PI)} A${inner} ${inner} 0 1 0 ${point(inner, 0)} Z`;
    }
    return `M${point(outer, a0)} A${outer} ${outer} 0 ${large} 1 ${point(outer, a1)} L${point(inner, a1)} A${inner} ${inner} 0 ${large} 0 ${point(inner, a0)} Z`;
  });
}

export function BreakdownView({ module, data, size }: ArchetypeViewProps<'breakdown'>) {
  const copy = useArchetypeCopy();
  const locale = useArchetypeLocale();
  const form = breakdownForm(data, size);
  const shown = form === 'donut' ? data.slices : data.slices.slice(0, ROWS_BY_SIZE[size]);
  const hidden = data.slices.length - shown.length;
  const max = maxMeasured(data.slices.map((slice) => slice.figure.value));
  return (
    <ArchetypeRoot archetype="breakdown" size={size}>
      <div className="flex min-w-0 flex-wrap items-baseline justify-between gap-2">
        <Caption>{data.dimension}</Caption>
        {data.total ? (
          <span className="inline-flex items-baseline gap-1.5 text-xs">
            <span className="text-muted-foreground">{data.total.label || copy.total}</span>
            <FigureValue figure={data.total} />
          </span>
        ) : null}
      </div>
      {form === 'donut' ? (
        <div
          className="flex min-w-0 flex-col items-center gap-4 @sm/archetype:flex-row @sm/archetype:items-center"
          data-form="donut"
        >
          <svg
            aria-label={shown
              .map((slice) => `${slice.label} ${shareLabel(slice.share, locale) ?? ''}`.trim())
              .join(', ')}
            className={cn('size-32 shrink-0 @lg/archetype:size-40', fitClass.donut)}
            role="img"
            viewBox="0 0 100 100"
          >
            {donutArcs(shown.map((slice) => slice.share ?? 0)).map((path, index) => (
              <path
                d={path}
                fill={seriesColor(index)}
                fillRule="evenodd"
                key={shown[index]?.key ?? index}
              />
            ))}
          </svg>
          <ul className="flex w-full min-w-0 flex-col gap-1.5">
            {shown.map((slice, index) => (
              <SelectableRow
                className="flex min-w-0 items-center gap-2"
                element={breakdownSliceElement(slice)}
                key={slice.key}
                module={module}
              >
                <span
                  aria-hidden="true"
                  className="size-2.5 shrink-0 rounded-sm"
                  style={{ background: seriesColor(index) }}
                />
                <span className="min-w-0 flex-1 truncate">{slice.label}</span>
                <span className="text-muted-foreground text-xs tabular-nums">
                  {shareLabel(slice.share, locale)}
                </span>
                <FigureValue className="w-20 text-right" compact figure={slice.figure} />
              </SelectableRow>
            ))}
          </ul>
        </div>
      ) : (
        <ul className="flex flex-col gap-2" data-form="bars">
          {shown.map((slice) => (
            <SelectableRow
              className="flex min-w-0 flex-col gap-1"
              element={breakdownSliceElement(slice)}
              key={slice.key}
              module={module}
            >
              <div className="flex min-w-0 items-baseline gap-2">
                <span className="min-w-0 flex-1 truncate">{slice.label}</span>
                {slice.share != null ? (
                  <span className="text-muted-foreground text-xs tabular-nums">
                    {shareLabel(slice.share, locale)}
                  </span>
                ) : null}
                <FigureValue compact figure={slice.figure} />
              </div>
              <ValueBar percent={barPercent(slice.figure.value, max)} />
              {slice.figure.value == null ? (
                <span className="text-muted-foreground text-xs">
                  {slice.figure.note ?? copy.notMeasured}
                </span>
              ) : null}
            </SelectableRow>
          ))}
        </ul>
      )}
      <MoreLine count={hidden} />
    </ArchetypeRoot>
  );
}
