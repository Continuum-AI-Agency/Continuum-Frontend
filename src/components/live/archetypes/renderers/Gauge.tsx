'use client';

// gauge — one figure on a scale from min to max (pacing, a context score, frequency against its
// ceiling). A half-ring: the bands under it say which part of the scale is good, the filled arc
// says where the figure sits, a tick marks the target. The figure and the verdict are written in
// the middle; the arc never carries the meaning alone.

import type { GaugeData } from '@continuum/contracts';
import { useArchetypeCopy, useArchetypeLocale } from '../copy';
import { formatFigureValue, formatInUnit } from '../format';
import {
  ArchetypeRoot,
  DeltaChip,
  FigureValue,
  figureValueClass,
  NotMeasuredNote,
  TONE_STROKE,
} from '../primitives';
import type { ArchetypeViewProps } from '../types';

const CX = 60;
const CY = 58;
const R = 48;

/** Where a value sits on the scale, 0..1 (clamped); null when it cannot be placed. */
export function gaugeFraction(
  value: number | null | undefined,
  min: number,
  max: number,
): number | null {
  if (value == null || !Number.isFinite(value) || max <= min) return null;
  return Math.max(0, Math.min(1, (value - min) / (max - min)));
}

function pointAt(fraction: number, radius: number): [number, number] {
  const angle = Math.PI * (1 - fraction);
  return [CX + radius * Math.cos(angle), CY - radius * Math.sin(angle)];
}

function arcPath(from: number, to: number, radius: number): string {
  const [x0, y0] = pointAt(from, radius);
  const [x1, y1] = pointAt(to, radius);
  return `M${x0.toFixed(2)} ${y0.toFixed(2)} A${radius} ${radius} 0 0 1 ${x1.toFixed(2)} ${y1.toFixed(2)}`;
}

function toneAt(data: GaugeData, value: number | null): string {
  if (value == null || !data.bands) return 'var(--live-series-1)';
  const band = data.bands.find((candidate) => value >= candidate.from && value <= candidate.to);
  return band ? TONE_STROKE[band.tone] : 'var(--live-series-1)';
}

export function GaugeView({ data, size }: ArchetypeViewProps<'gauge'>) {
  const copy = useArchetypeCopy();
  const locale = useArchetypeLocale();
  const { figure, min, max } = data;
  const fraction = gaugeFraction(figure.value, min, max);
  const targetFraction = gaugeFraction(data.target, min, max);
  const ariaLabel = [
    `${figure.label}: ${formatFigureValue(figure, locale)}`,
    `${copy.min} ${formatInUnit(min, figure.unit, figure.currency, locale)}`,
    `${copy.max} ${formatInUnit(max, figure.unit, figure.currency, locale)}`,
    data.target != null
      ? `${copy.target} ${formatInUnit(data.target, figure.unit, figure.currency, locale)}`
      : null,
  ]
    .filter(Boolean)
    .join(', ');
  return (
    <ArchetypeRoot archetype="gauge" size={size}>
      <div className="flex min-w-0 flex-col items-center gap-1 @md/archetype:flex-row @md/archetype:items-center @md/archetype:gap-6">
        <div className="relative w-full max-w-56 shrink-0">
          <svg
            aria-label={ariaLabel}
            className="w-full"
            data-fraction={fraction?.toFixed(3) ?? ''}
            role="img"
            viewBox="0 0 120 64"
          >
            <path
              d={arcPath(0, 1, R)}
              fill="none"
              stroke="var(--muted)"
              strokeLinecap="round"
              strokeWidth={9}
            />
            {data.bands?.map((band) => {
              const from = gaugeFraction(band.from, min, max);
              const to = gaugeFraction(band.to, min, max);
              if (from == null || to == null || to <= from) return null;
              return (
                <path
                  d={arcPath(from, to, R + 7.5)}
                  data-band-tone={band.tone}
                  fill="none"
                  key={`${band.from}-${band.to}`}
                  opacity={0.75}
                  stroke={TONE_STROKE[band.tone]}
                  strokeWidth={2.5}
                />
              );
            })}
            {fraction != null && fraction > 0 ? (
              <path
                d={arcPath(0, fraction, R)}
                fill="none"
                stroke={toneAt(data, figure.value)}
                strokeLinecap="round"
                strokeWidth={9}
              />
            ) : null}
            {targetFraction != null
              ? (() => {
                  const [x0, y0] = pointAt(targetFraction, R - 8);
                  const [x1, y1] = pointAt(targetFraction, R + 8);
                  return (
                    <line
                      stroke="var(--foreground)"
                      strokeDasharray="2 1.5"
                      strokeWidth={1.5}
                      x1={x0}
                      x2={x1}
                      y1={y0}
                      y2={y1}
                      data-testid="live-gauge-target"
                    />
                  );
                })()
              : null}
          </svg>
          <div className="absolute inset-x-0 bottom-0 flex flex-col items-center">
            <FigureValue className={figureValueClass('strip', size)} figure={figure} />
          </div>
        </div>
        <div className="flex min-w-0 flex-col items-center gap-1 text-center @md/archetype:items-start @md/archetype:text-left">
          <p className="text-muted-foreground text-xs">{figure.label}</p>
          {figure.delta ? <DeltaChip delta={figure.delta} figure={figure} /> : null}
          <p className="flex gap-3 text-muted-foreground text-xs tabular-nums">
            <span>
              {copy.min} {formatInUnit(min, figure.unit, figure.currency, locale)}
            </span>
            {data.target != null ? (
              <span className="text-foreground">
                {copy.target} {formatInUnit(data.target, figure.unit, figure.currency, locale)}
              </span>
            ) : null}
            <span>
              {copy.max} {formatInUnit(max, figure.unit, figure.currency, locale)}
            </span>
          </p>
          <NotMeasuredNote figure={figure} />
          {data.verdict ? (
            <p className="text-xs leading-snug @md/archetype:text-sm">{data.verdict}</p>
          ) : null}
        </div>
      </div>
    </ArchetypeRoot>
  );
}
