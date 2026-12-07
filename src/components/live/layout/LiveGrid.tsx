'use client';

// Draws a solved Live canvas. Two ways, one solver:
//
//   fit  — the demo's stage (V3.1): the canvas fills the space it is given and never scrolls.
//          `solveAndFit` gives every piece a pixel rectangle (headline on top, focus columns, the
//          rail on the right, heights split by weight); pieces sit absolutely and glide to their
//          new rectangle when the layout changes. Only a module's own body may scroll. The shelf is
//          a strip of chips along the bottom.
//   flow — everything else (a session's modules, a phone-width stage): the zones stack in solver
//          order and the page scrolls. Cells keep their grid placement from the solver once the
//          canvas is wide.
//
// A stage asked to fit is measured before its pieces show. Until the first measure (the server's
// markup, the moment before hydration) the flow layout is drawn transparent from md up, so a
// desktop never sees the long scrolling layout and then the jump to the fitted one; a phone, which
// keeps the flow layout anyway, sees it at once. Transparent, not `visibility: hidden`: the text
// stays in the accessibility tree and copyable while the page hydrates.
//
// A fitted cell is the demo's `.piece`: a size container named `piece`, so what a module draws can
// grow with the rectangle it was given (container units, archetypes.module.css).
//
// Each cell is keyed by module id, so a module that updates, transforms or moves between zones
// keeps its DOM node and changes in place.

import type { LiveModule } from '@continuum/contracts';
import { ChevronDown, ChevronUp } from 'lucide-react';
import { motion, useReducedMotion } from 'motion/react';
import { useTranslations } from 'next-intl';
import { type CSSProperties, type ReactNode, useLayoutEffect, useMemo, useState } from 'react';
import { cn } from '@/lib/utils';
import {
  LIVE_FIT_MIN_WIDTH,
  LIVE_SHELF_STRIP_PX,
  type LiveLayout,
  type LiveLayoutOptions,
  type LivePlacement,
  type LiveStageSize,
  solveAndFit,
} from './solver';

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

/** The demo's glide: pieces move and resize to their new rectangle. */
const GLIDE =
  'transition-[left,top,width,height] duration-[650ms] ease-[cubic-bezier(.2,.8,.2,1)] motion-reduce:transition-none';

export type RenderLiveModule = (module: LiveModule, placement: LivePlacement) => ReactNode;

type LiveGridProps = {
  /** The solved layout without a stage (flow mode, and the fallback before the stage is measured). */
  layout: LiveLayout;
  modules: readonly LiveModule[];
  /** Fit the canvas to its container (Now): the container must have a definite height. */
  fit?: boolean;
  /** The options the layout was solved with: the fit re-solves with them. */
  options?: LiveLayoutOptions;
  renderModule: RenderLiveModule;
};

/** The demo's piece: a size container, so a module's content can use the cell's height. */
const PIECE = '[container-type:size] [container-name:piece]';

/**
 * The stage's size, measured before the browser paints (a layout effect) and re-observed whenever
 * the measured element changes (flow ↔ fitted).
 */
function useStageSize(enabled: boolean) {
  const [element, ref] = useState<HTMLDivElement | null>(null);
  const [size, setSize] = useState<LiveStageSize | null>(null);
  useLayoutEffect(() => {
    if (!enabled || !element) return;
    const measure = () => {
      const { width, height } = element.getBoundingClientRect();
      setSize((current) =>
        current && Math.abs(current.width - width) < 1 && Math.abs(current.height - height) < 1
          ? current
          : { width, height },
      );
    };
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, [enabled, element]);
  return { ref, size };
}

/**
 * How many pixels of the headline's body are hidden below its fitted height. "Ver más" exists only
 * when this is positive, and opening grows the piece by exactly this much (capped): a one-line brief
 * never offers to open, and an opened one never becomes a tall empty card over the canvas.
 */
function useHiddenBody(element: HTMLElement | null, watch: unknown) {
  const [hidden, setHidden] = useState(0);
  // biome-ignore lint/correctness/useExhaustiveDependencies: `watch` re-measures when the module or its fitted size changes
  useLayoutEffect(() => {
    if (!element) return;
    const measure = () => {
      const body = element.querySelector<HTMLElement>('[data-testid="live-module-body"]');
      const next = body ? Math.max(0, body.scrollHeight - body.clientHeight) : 0;
      setHidden((current) => (Math.abs(current - next) < 2 ? current : next));
    };
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    const body = element.querySelector('[data-testid="live-module-body"]');
    if (body?.firstElementChild) observer.observe(body.firstElementChild);
    return () => observer.disconnect();
  }, [element, watch]);
  return hidden;
}

function ShelfStrip({
  placements,
  byId,
  renderModule,
  fitted,
}: {
  placements: readonly LivePlacement[];
  byId: ReadonlyMap<string, LiveModule>;
  renderModule: RenderLiveModule;
  fitted: boolean;
}) {
  const t = useTranslations('dashboard');
  if (placements.length === 0) return null;
  return (
    <section
      className={cn(
        'flex items-center gap-1.5 overflow-x-auto border-t border-dashed border-border/80 px-4',
        fitted
          ? 'absolute inset-x-0 bottom-0 z-[3] bg-background/85 backdrop-blur-sm'
          : 'flex-wrap py-3',
      )}
      style={fitted ? { height: LIVE_SHELF_STRIP_PX } : undefined}
      aria-label={t('live_now_shelf')}
      title={t('live_now_shelf_hint')}
      data-testid="live-zone-shelf"
    >
      <h2 className="mr-1 shrink-0 text-[11px] font-medium text-muted-foreground">
        {t('live_now_shelf')}
      </h2>
      {[...placements].sort(byReadingOrder).map((placement) => {
        const module = byId.get(placement.id);
        if (!module) return null;
        return (
          <div
            key={placement.id}
            className="shrink-0"
            data-testid="live-cell"
            data-zone="shelf"
            data-col={placement.col}
            data-span={placement.colSpan}
            data-row={placement.row}
          >
            {renderModule(module, placement)}
          </div>
        );
      })}
    </section>
  );
}

export function LiveGrid({ layout, modules, fit = false, options, renderModule }: LiveGridProps) {
  const t = useTranslations('dashboard');
  const reduceMotion = useReducedMotion();
  const byId = useMemo(() => new Map(modules.map((module) => [module.id, module])), [modules]);
  const { ref, size } = useStageSize(fit);
  const [headlineOpen, setHeadlineOpen] = useState(false);
  const [headlineCell, setHeadlineCell] = useState<HTMLElement | null>(null);
  const fitted = fit && size !== null && size.width >= LIVE_FIT_MIN_WIDTH && size.height > 0;
  const solved = useMemo(
    () => (fitted && size ? solveAndFit(modules, options ?? {}, size) : null),
    [fitted, size, modules, options],
  );
  const headlineRect = solved?.rects.find((rect) => rect.zone === 'headline');
  const headlineModule = headlineRect ? byId.get(headlineRect.id) : undefined;
  const hiddenBody = useHiddenBody(headlineCell, `${headlineModule?.updatedAt}:${headlineRect?.h}`);
  // Measured while closed: an opened brief that no longer hides anything still offers to close.
  const [closedHidden, setClosedHidden] = useState(0);
  useLayoutEffect(() => {
    if (!headlineOpen) setClosedHidden(hiddenBody);
  }, [headlineOpen, hiddenBody]);

  if (solved && size) {
    const placementOf = new Map<string, LivePlacement>();
    if (solved.layout.headline) placementOf.set(solved.layout.headline.id, solved.layout.headline);
    for (const p of [...solved.layout.focus, ...solved.layout.rail]) placementOf.set(p.id, p);
    return (
      <div
        ref={ref}
        className="@container/live-canvas relative h-full w-full overflow-hidden"
        data-testid="live-grid"
        data-fit="true"
        data-stage-width={Math.round(size.width)}
        data-stage-height={Math.round(size.height)}
      >
        {solved.rects.map((rect) => {
          const module = byId.get(rect.id);
          const placement = placementOf.get(rect.id);
          if (!module || !placement) return null;
          const headline = rect.zone === 'headline';
          const canOpen = headline && (headlineOpen || closedHidden > 4);
          const open = canOpen && headlineOpen;
          const height = open
            ? Math.max(rect.h, Math.min(rect.h + closedHidden, Math.round(solved.height * 0.7)))
            : rect.h;
          return (
            <motion.div
              key={rect.id}
              initial={reduceMotion ? false : { opacity: 0, y: 10, scale: 0.98 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              transition={reduceMotion ? { duration: 0 } : { duration: 0.45, ease: 'easeOut' }}
              className={cn('absolute min-w-0', PIECE, GLIDE, open ? 'z-10' : 'z-[2]')}
              style={{ left: rect.x, top: rect.y, width: rect.w, height }}
              data-testid="live-cell"
              data-zone={placement.zone}
              data-col={placement.col}
              data-span={placement.colSpan}
              data-row={placement.row}
              data-expanded={headline ? String(open) : undefined}
            >
              {headline ? (
                <section
                  ref={setHeadlineCell}
                  aria-label={t('live_title')}
                  className="h-full"
                  data-testid="live-zone-headline"
                >
                  {renderModule(module, placement)}
                </section>
              ) : (
                renderModule(module, placement)
              )}
              {canOpen ? (
                <button
                  type="button"
                  onClick={() => setHeadlineOpen((value) => !value)}
                  aria-expanded={open}
                  className="absolute right-3 bottom-2 z-[3] inline-flex items-center gap-1 rounded-full border border-border/80 bg-background/95 px-2 py-0.5 text-[11px] font-medium text-primary shadow-sm hover:border-primary focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
                  data-testid="live-headline-more"
                >
                  {open ? t('live_headline_less') : t('live_headline_more')}
                  {open ? (
                    <ChevronUp className="size-3" aria-hidden="true" />
                  ) : (
                    <ChevronDown className="size-3" aria-hidden="true" />
                  )}
                </button>
              ) : null}
            </motion.div>
          );
        })}
        <ShelfStrip
          placements={solved.layout.shelf}
          byId={byId}
          renderModule={renderModule}
          fitted
        />
      </div>
    );
  }

  const cell = (placement: LivePlacement, className?: string) => {
    const module = byId.get(placement.id);
    if (!module) return null;
    return (
      <div
        key={placement.id}
        className={cn('min-w-0', className)}
        style={cellStyle(placement)}
        data-testid="live-cell"
        data-zone={placement.zone}
        data-col={placement.col}
        data-span={placement.colSpan}
        data-row={placement.row}
      >
        {renderModule(module, placement)}
      </div>
    );
  };

  const hasRail = layout.rail.length > 0;
  // Asked to fit and not measured yet: nothing a desktop should see (see the header comment).
  const measuring = fit && size === null;
  return (
    <div
      ref={ref}
      // Asked to fit but too narrow (a phone, a narrow window beside the chat): the canvas stacks
      // and scrolls inside the stage.
      className={cn(
        '@container/live-canvas flex flex-col gap-4',
        fit && 'p-4 md:h-full md:overflow-y-auto',
        measuring && 'md:opacity-0',
      )}
      data-testid="live-grid"
      data-fit="false"
      data-measuring={measuring ? 'true' : undefined}
    >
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
          {[...layout.focus].sort(byReadingOrder).map((placement) => cell(placement, PLACED_CELL))}
        </section>
        {hasRail ? (
          <aside
            className="flex flex-col gap-4 @4xl/live-canvas:col-span-4 @4xl/live-canvas:self-start"
            data-testid="live-zone-rail"
          >
            {layout.rail.map((placement) => cell(placement))}
          </aside>
        ) : null}
      </div>

      <ShelfStrip
        placements={layout.shelf}
        byId={byId}
        renderModule={renderModule}
        fitted={false}
      />
    </div>
  );
}
