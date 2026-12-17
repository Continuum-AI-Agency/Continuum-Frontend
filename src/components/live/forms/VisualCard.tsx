'use client';

// A module drawn as a form: the figure that answers, the drawing, and one line that says what it
// means. "Ver datos" turns the card over to the archetype's own renderer (the full table, every
// figure), and back.

import type { LiveModule } from '@continuum/contracts';
import { type ReactNode, useRef, useState } from 'react';
import { cn } from '@/lib/utils';
import { useArchetypeLocale } from '../archetypes/copy';
import { livePaletteClass } from '../archetypes/palette';
import type { ArchetypeSize } from '../archetypes/types';
import { ChartMotionKey, POINT_DIM_CLASS } from './motion';
import { PointReadout } from './PointReadout';
import { useFormPointing } from './pointing';
import { RollingFigure } from './rolling';
import type { VisualShape } from './shape';
import { useSlotBox } from './slot';
import { ChartBoxProvider } from './svg';
import { type AnyFormSpec, say } from './types';

/** A money hero is drawn without its ISO code (like the chart's own labels); the code follows it
 *  once, so the card still says which currency it is. */
function heroCurrency(value: string, shape: VisualShape): string | null {
  const currency =
    shape.kind === 'items' || shape.kind === 'series'
      ? shape.metric.currency
      : shape.kind === 'figure'
        ? shape.figure.currency
        : undefined;
  if (!currency || value.includes(currency) || /^[\s\d−-]/.test(value)) return null;
  return currency;
}

export function VisualCard({
  module,
  form,
  shape,
  size,
  dataView,
}: {
  module: LiveModule;
  form: AnyFormSpec;
  shape: VisualShape;
  size: ArchetypeSize;
  dataView: ReactNode;
}) {
  const locale = useArchetypeLocale();
  const [showData, setShowData] = useState(false);
  const reading = form.read(shape, locale);
  const Chart = form.Chart;
  const chartRef = useRef<HTMLDivElement>(null);
  const pointed = useFormPointing(chartRef, module, shape, !showData, locale);
  const box = useSlotBox(chartRef, !showData);
  return (
    <div
      className={cn('flex h-full min-h-0 min-w-0 flex-col gap-2 text-sm', livePaletteClass)}
      data-live-form={form.id}
      data-live-form-family={form.family}
      data-live-form-view={showData ? 'data' : 'chart'}
      data-module-id={module.id}
    >
      {showData ? (
        <div className="min-h-0 flex-1 overflow-auto">{dataView}</div>
      ) : (
        <>
          {reading.hero ? (
            <p className="flex min-w-0 items-baseline gap-1.5" data-testid="live-form-hero">
              <span
                className={cn(
                  'whitespace-nowrap font-mono font-semibold tabular-nums leading-none tracking-tight',
                  size === 'S' || size === 'M' ? 'text-2xl' : 'text-3xl',
                )}
              >
                <RollingFigure locale={locale} value={reading.hero.value} />
              </span>
              {heroCurrency(reading.hero.value, shape) ? (
                <span className="font-mono text-muted-foreground text-xs">
                  {heroCurrency(reading.hero.value, shape)}
                </span>
              ) : null}
              {reading.hero.caption ? (
                <span className="truncate text-muted-foreground text-xs">
                  {reading.hero.caption}
                </span>
              ) : null}
            </p>
          ) : null}
          <div
            className={cn(
              'relative flex min-h-0 flex-1 flex-col gap-1.5',
              POINT_DIM_CLASS,
              // With no hero figure the drawing holds the figures (a before → after): it starts
              // where a hero would, so cards side by side share one baseline.
              reading.hero ? 'justify-center' : 'justify-start',
            )}
            ref={chartRef}
          >
            <ChartMotionKey value={`${module.id}:${form.id}`}>
              <ChartBoxProvider value={box}>
                <Chart locale={locale} shape={shape} size={size} />
              </ChartBoxProvider>
            </ChartMotionKey>
            {pointed ? <PointReadout reading={pointed} /> : null}
          </div>
        </>
      )}
      {/* The take and the flip share the card's last line (a row of its own would take the
          chart's height): the take reads first, "Ver datos" sits at its end, always on screen. */}
      <div className="flex shrink-0 items-end justify-between gap-3">
        {showData ? (
          <span className="min-w-0" />
        ) : (
          // A name with no spaces (an ad named "BOFU|Offer|…") breaks inside the line instead of
          // running past the card's edge, where it would be cut with no ellipsis.
          <p
            className="line-clamp-2 min-w-0 text-[13px] leading-snug [overflow-wrap:anywhere]"
            data-testid="live-form-take"
          >
            {reading.take}
          </p>
        )}
        <span className="flex shrink-0 items-center gap-2 text-xs">
          {form.estimate ? (
            <span className="rounded-full border border-warning px-2 py-px text-warning">
              {say(locale, 'Estimado', 'Estimate')}
            </span>
          ) : null}
          <button
            className="whitespace-nowrap font-semibold text-primary hover:underline focus-visible:outline-2 focus-visible:outline-primary"
            data-testid="live-form-flip"
            onClick={() => setShowData((value) => !value)}
            type="button"
          >
            {showData
              ? say(locale, 'Ver gráfico', 'View chart')
              : say(locale, 'Ver datos', 'View data')}
          </button>
        </span>
      </div>
    </div>
  );
}
