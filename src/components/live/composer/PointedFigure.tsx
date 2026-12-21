'use client';

// The figure beside an answer about a module ("explica este punto", a question asked from a
// card's menu or a pointed-at mark): the module's own drawing, small, from the canvas the page
// already holds — no read of its own. The pointed-at marks stay lit while the rest dim, so the
// answer's text can stay to a line or two and the drawing says the rest. A module with nothing
// drawable (not ready, no form fits its shape) shows nothing: the text answers alone.
//
// No motion at rest: the chart key is the canvas's own (`<module>:<form>`), so a chart the canvas
// already drew does not replay its entrance here.

import type { LiveModule, LiveSelection } from '@continuum/contracts';
import { useLayoutEffect, useMemo, useRef } from 'react';
import { cn } from '@/lib/utils';
import { useArchetypeLocale } from '../archetypes/copy';
import { livePaletteClass } from '../archetypes/palette';
import { assignForms, formById, shapeOfModule } from '../forms/choose';
import { ChartMotionKey } from '../forms/motion';
import { useSlotBox } from '../forms/slot';
import { ChartBoxProvider } from '../forms/svg';

/** The keys of the marks a selection points at (a whole-module question points at none). */
export function pointedKeys(selection: Pick<LiveSelection, 'elements'>): Set<string> {
  return new Set(
    selection.elements.flatMap((element) =>
      element.kind === 'module' ? [] : [element.key ?? element.label],
    ),
  );
}

/**
 * The module a turn asked about, as the first canvas holding it has it now, and the form that
 * canvas draws it with (the same assignment the canvas makes, so the figure looks like the card
 * it came from).
 */
export function pointedDrawing(
  moduleId: string,
  canvases: readonly (readonly LiveModule[])[],
): { module: LiveModule; formId: string } | null {
  for (const canvasModules of canvases) {
    const shown = canvasModules.filter((module) => module.state !== 'removed');
    const module = shown.find((candidate) => candidate.id === moduleId);
    if (!module) continue;
    if (!shapeOfModule(module)) return null;
    const formId = assignForms(shown).get(module.id);
    return formId ? { module, formId } : null;
  }
  return null;
}

export function PointedFigure({
  selection,
  canvases,
  onShowModule,
}: {
  selection: LiveSelection;
  /** The canvases the module may be on, first match wins (the one on screen first). */
  canvases: readonly (readonly LiveModule[])[];
  onShowModule?: (moduleId: string) => void;
}) {
  const locale = useArchetypeLocale();
  const drawing = useMemo(
    () => pointedDrawing(selection.moduleId, canvases),
    [selection.moduleId, canvases],
  );
  const chartRef = useRef<HTMLDivElement>(null);
  const box = useSlotBox(chartRef, drawing !== null);
  const keys = useMemo(() => pointedKeys(selection), [selection]);

  // Light the pointed-at marks, dim the rest (a whole-module question dims nothing).
  useLayoutEffect(() => {
    const node = chartRef.current;
    if (!node) return;
    for (const mark of node.querySelectorAll<Element>('[data-form-item]')) {
      const key = mark.getAttribute('data-form-item') ?? '';
      if (keys.size === 0) mark.removeAttribute('data-pointed');
      else mark.setAttribute('data-pointed', keys.has(key) ? 'true' : 'false');
    }
  });

  if (!drawing) return null;
  const form = formById(drawing.formId);
  const shape = shapeOfModule(drawing.module);
  if (!form || !shape || form.kind !== shape.kind) return null;
  const reading = form.read(shape, locale);
  const Chart = form.Chart;
  const title = (
    <span className="min-w-0 truncate text-muted-foreground text-xs">{drawing.module.title}</span>
  );
  return (
    <figure
      className={cn(
        'flex w-full min-w-0 flex-col gap-1.5 rounded-lg bg-muted/40 px-3 py-2.5',
        livePaletteClass,
      )}
      data-module-id={drawing.module.id}
      data-live-form={form.id}
      data-testid="live-chat-pointed-figure"
    >
      <figcaption className="flex min-w-0 items-baseline justify-between gap-2">
        {onShowModule ? (
          <button
            className="min-w-0 truncate text-left hover:underline focus-visible:outline-2 focus-visible:outline-primary"
            data-testid="live-chat-pointed-show"
            onClick={() => onShowModule(drawing.module.id)}
            type="button"
          >
            {title}
          </button>
        ) : (
          title
        )}
        {reading.hero ? (
          <span className="shrink-0 whitespace-nowrap font-mono font-semibold text-primary text-sm tabular-nums">
            {reading.hero.value}
          </span>
        ) : null}
      </figcaption>
      <div
        className={cn(
          'relative h-28 min-w-0 overflow-hidden',
          '[&_[data-pointed=false]]:opacity-30 [&_[data-pointed=true]]:opacity-100',
        )}
        ref={chartRef}
      >
        <ChartMotionKey value={`${drawing.module.id}:${form.id}`}>
          <ChartBoxProvider value={box}>
            <Chart locale={locale} shape={shape} size="S" />
          </ChartBoxProvider>
        </ChartMotionKey>
      </div>
    </figure>
  );
}
