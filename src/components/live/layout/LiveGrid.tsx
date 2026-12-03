'use client';

// Draws a solved Live layout. Every module sits in the explicit cell the solver gave it (CSS
// grid line numbers), so the browser never auto-places one on top of another. Each cell is a
// motion element keyed by the module id with a shared layoutId: when a module is refreshed,
// resized or moved between zones it animates from where it was instead of being re-mounted.
//
// Widths come from container queries on the canvas, not the viewport: below the wide breakpoint
// the zones collapse to one column in solver order (headline, focus, rail, shelf).

import type { LiveModule } from '@continuum/contracts';
import { LayoutGroup, motion, useReducedMotion } from 'motion/react';
import { useTranslations } from 'next-intl';
import type { CSSProperties, ReactNode } from 'react';
import { cn } from '@/lib/utils';
import type { LiveLayout, LivePlacement } from './solver';

type CellStyle = CSSProperties & Record<'--c' | '--s' | '--r' | '--rs', number>;

const cellStyle = (placement: LivePlacement): CellStyle => ({
  '--c': placement.col,
  '--s': placement.colSpan,
  '--r': placement.row,
  '--rs': placement.rowSpan,
});

/** Grid placement applies only once the canvas is wide; narrower, cells stack. */
const PLACED_CELL =
  '@4xl/live-canvas:[grid-column:var(--c)/span_var(--s)] @4xl/live-canvas:[grid-row:var(--r)/span_var(--rs)]';

const byReadingOrder = (a: LivePlacement, b: LivePlacement) => a.row - b.row || a.col - b.col;

type LiveGridProps = {
  layout: LiveLayout;
  modules: readonly LiveModule[];
  renderModule: (module: LiveModule, placement: LivePlacement) => ReactNode;
};

export function LiveGrid({ layout, modules, renderModule }: LiveGridProps) {
  const t = useTranslations('dashboard');
  const reduceMotion = useReducedMotion();
  const byId = new Map(modules.map((module) => [module.id, module]));
  const transition = reduceMotion
    ? { duration: 0 }
    : { type: 'spring' as const, stiffness: 420, damping: 38, mass: 0.8 };

  const cell = (placement: LivePlacement, className?: string) => {
    const module = byId.get(placement.id);
    if (!module) return null;
    return (
      <motion.div
        key={placement.id}
        layout
        layoutId={`live-module-${placement.id}`}
        transition={transition}
        initial={reduceMotion ? false : { opacity: 0, scale: 0.98 }}
        animate={{ opacity: 1, scale: 1 }}
        exit={{ opacity: 0, scale: 0.98 }}
        className={cn('min-w-0', className)}
        style={cellStyle(placement)}
        data-testid="live-cell"
        data-zone={placement.zone}
        data-col={placement.col}
        data-span={placement.colSpan}
        data-row={placement.row}
      >
        {renderModule(module, placement)}
      </motion.div>
    );
  };

  const hasRail = layout.rail.length > 0;
  return (
    <LayoutGroup id="live-canvas">
      <div className="@container/live-canvas flex flex-col gap-4" data-testid="live-grid">
        {layout.headline ? (
          <section aria-label={t('live_title')} data-testid="live-zone-headline">
            {cell(layout.headline)}
          </section>
        ) : null}

        <div className="grid grid-cols-1 gap-4 @4xl/live-canvas:grid-cols-12">
          <section
            className={cn(
              'grid grid-cols-1 content-start gap-4',
              hasRail ? '@4xl/live-canvas:col-span-8' : '@4xl/live-canvas:col-span-12',
              hasRail ? '@4xl/live-canvas:grid-cols-8' : '@4xl/live-canvas:grid-cols-12',
            )}
            data-testid="live-zone-focus"
            data-columns={layout.focusColumns}
          >
            {[...layout.focus]
              .sort(byReadingOrder)
              .map((placement) => cell(placement, PLACED_CELL))}
          </section>
          {hasRail ? (
            <aside
              // The rail holds at most two modules; it stays in view beside a long focus column
              // instead of leaving the right third of the canvas empty below it.
              className="flex flex-col gap-4 @4xl/live-canvas:sticky @4xl/live-canvas:top-4 @4xl/live-canvas:col-span-4 @4xl/live-canvas:self-start"
              data-testid="live-zone-rail"
            >
              {layout.rail.map((placement) => cell(placement))}
            </aside>
          ) : null}
        </div>

        {layout.shelf.length > 0 ? (
          <section
            className="flex flex-col gap-2 border-t border-dashed border-border/70 pt-4"
            data-testid="live-zone-shelf"
          >
            <div className="flex items-baseline gap-2">
              <h2 className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                {t('live_now_shelf')}
              </h2>
              <span className="text-xs text-muted-foreground/80">{t('live_now_shelf_hint')}</span>
            </div>
            <div className="grid grid-cols-1 gap-3 @xl/live-canvas:grid-cols-2 @4xl/live-canvas:grid-cols-12">
              {[...layout.shelf]
                .sort(byReadingOrder)
                .map((placement) => cell(placement, PLACED_CELL))}
            </div>
          </section>
        ) : null}
      </div>
    </LayoutGroup>
  );
}
