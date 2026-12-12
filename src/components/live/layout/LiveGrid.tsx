'use client';

// Draws a canvas stream (solver.ts): the headline across the top, then one section per turn,
// newest first, each a 12-column grid that adds rows as modules arrive. The canvas scrolls down;
// it never scrolls sideways. On a stage (Now, an opened canvas) the grid is its own scroller and
// returns to the top when a newer section arrives, so the latest answer is in view; elsewhere (a
// session's modules) the page scrolls.
//
// Every module cell is the demo's `.piece`: a size container named `piece` with a fixed height
// (a short row, or a tall one when the module needs it — solver.ts), so what a module draws fits the cell
// it was given (container units, archetypes.module.css and the forms' height caps). Narrower than
// the canvas breakpoint, cells stack one per row at the same heights.
//
// Each cell is keyed by module id, so a module that updates, transforms or moves to a newer
// section keeps its DOM node and changes in place.

import type { LiveModule } from '@continuum/contracts';
import { motion, useReducedMotion } from 'motion/react';
import { useLocale, useTranslations } from 'next-intl';
import { type CSSProperties, type ReactNode, useLayoutEffect, useMemo, useRef } from 'react';
import { cn } from '@/lib/utils';
import { whyChip } from '../now/LiveModuleFrame';
import type { LivePlacement, LiveRowHeight, LiveStream, LiveStreamSection } from './solver';

type CellStyle = CSSProperties & Record<'--c' | '--s' | '--r', number>;

const ROW_HEIGHT: Record<LiveRowHeight, string> = { short: '18rem', tall: '22rem' };

/** Grid placement applies only once the canvas is wide; narrower, cells stack. */
const PLACED_CELL =
  '@4xl/live-canvas:[grid-column:var(--c)/span_var(--s)] @4xl/live-canvas:[grid-row:var(--r)] @4xl/live-canvas:h-auto';

/** The demo's piece: a size container, so a module's content can use the cell's height. */
const PIECE = '[container-type:size] [container-name:piece]';

export type RenderLiveModule = (module: LiveModule, options: { headline: boolean }) => ReactNode;

type LiveGridProps = {
  stream: LiveStream;
  modules: readonly LiveModule[];
  /** The grid fills a stage and scrolls inside it (Now, an opened canvas). */
  scroll?: boolean;
  renderModule: RenderLiveModule;
};

const SECTION_COPY = {
  es: { open: 'Al abrir', now: 'ahora' },
  en: { open: 'On open', now: 'just now' },
} as const;

/** "hace 5 min" / "5 min ago", from an ISO time; empty when it cannot be read. */
function relativeTime(iso: string, locale: 'es' | 'en', now = Date.now()): string {
  const at = Date.parse(iso);
  if (Number.isNaN(at)) return '';
  const seconds = Math.round((at - now) / 1000);
  if (Math.abs(seconds) < 45) return SECTION_COPY[locale].now;
  const format = new Intl.RelativeTimeFormat(locale, { numeric: 'auto', style: 'short' });
  const minutes = Math.round(seconds / 60);
  if (Math.abs(minutes) < 60) return format.format(minutes, 'minute');
  const hours = Math.round(minutes / 60);
  if (Math.abs(hours) < 24) return format.format(hours, 'hour');
  return format.format(Math.round(hours / 24), 'day');
}

/** The one line that names where a section came from, and when. */
export function sectionLabel(
  section: Pick<LiveStreamSection, 'turn' | 'updatedAt'>,
  lead: Pick<LiveModule, 'reason'> | undefined,
  locale: 'es' | 'en',
  now?: number,
): string {
  const where =
    section.turn === null ? SECTION_COPY[locale].open : whyChip(lead?.reason ?? '').trim();
  const when = relativeTime(section.updatedAt, locale, now);
  return [where, when].filter(Boolean).join(' · ');
}

function Section({
  section,
  byId,
  renderModule,
  locale,
  reduceMotion,
}: {
  section: LiveStreamSection;
  byId: ReadonlyMap<string, LiveModule>;
  renderModule: RenderLiveModule;
  locale: 'es' | 'en';
  reduceMotion: boolean;
}) {
  const label = sectionLabel(section, byId.get(section.leadId), locale);
  // A module's own height when cells stack: what the solver says it needs; by its size otherwise.
  const tallCell = (placement: LivePlacement) => {
    if (placement.tall !== undefined) return placement.tall;
    const size = byId.get(placement.id)?.size ?? 'M';
    return size === 'L' || size === 'XL';
  };
  const rows = section.rows.map((row) => ROW_HEIGHT[row]).join(' ');
  return (
    <section
      aria-label={label}
      className="flex flex-col gap-2"
      data-section-turn={section.turn ?? 'open'}
      data-testid="live-canvas-section"
    >
      <h2
        className="truncate px-0.5 text-[11.5px] font-medium text-muted-foreground"
        data-testid="live-canvas-section-label"
        title={label}
      >
        {label}
      </h2>
      <div
        className="grid grid-cols-1 gap-4 @4xl/live-canvas:grid-cols-12 @4xl/live-canvas:[grid-template-rows:var(--rows)]"
        style={{ '--rows': rows } as CSSProperties}
      >
        {[...section.placements]
          .sort((a, b) => a.row - b.row || a.col - b.col)
          .map((placement) => {
            const module = byId.get(placement.id);
            if (!module) return null;
            const tall = tallCell(placement);
            const style: CellStyle = {
              '--c': placement.col,
              '--s': placement.colSpan,
              '--r': placement.row,
            };
            return (
              <motion.div
                animate={{ opacity: 1, y: 0 }}
                className={cn('min-w-0', PIECE, tall ? 'h-[22rem]' : 'h-[18rem]', PLACED_CELL)}
                data-col={placement.col}
                data-module-id={placement.id}
                data-row={placement.row}
                data-section={section.key}
                data-span={placement.colSpan}
                data-testid="live-cell"
                initial={reduceMotion ? false : { opacity: 0, y: 10 }}
                key={placement.id}
                // A module that changes place (the person or Jaina moved it) glides there; a read
                // landing changes no place, so it never moves anything.
                layout={reduceMotion ? false : 'position'}
                style={style}
                transition={reduceMotion ? { duration: 0 } : { duration: 0.35, ease: 'easeOut' }}
              >
                {renderModule(module, { headline: false })}
              </motion.div>
            );
          })}
      </div>
    </section>
  );
}

export function LiveGrid({ stream, modules, scroll = false, renderModule }: LiveGridProps) {
  const t = useTranslations('dashboard');
  const locale = useLocale().toLowerCase().startsWith('es') ? 'es' : 'en';
  const reduceMotion = useReducedMotion() ?? false;
  const byId = useMemo(() => new Map(modules.map((module) => [module.id, module])), [modules]);
  const root = useRef<HTMLDivElement>(null);

  // A newer section arriving at the top brings the scroller back up to it.
  const top = stream.sections[0]?.key ?? null;
  const lastTop = useRef(top);
  useLayoutEffect(() => {
    if (top === lastTop.current) return;
    lastTop.current = top;
    if (scroll && root.current) root.current.scrollTop = 0;
  }, [top, scroll]);

  const headline = stream.headline ? byId.get(stream.headline) : undefined;
  return (
    <div
      className={cn(
        '@container/live-canvas flex min-w-0 flex-col gap-5 overflow-x-hidden',
        scroll && 'p-4 md:h-full md:overflow-y-auto md:overscroll-contain',
      )}
      data-scroll={scroll ? 'true' : 'false'}
      data-testid="live-grid"
      ref={root}
    >
      {headline ? (
        <section aria-label={t('live_title')} data-testid="live-zone-headline">
          <div
            className="min-w-0 [container-type:inline-size] [container-name:piece]"
            data-module-id={headline.id}
            data-section="headline"
            data-testid="live-cell"
          >
            {renderModule(headline, { headline: true })}
          </div>
        </section>
      ) : null}
      {stream.sections.map((section) => (
        <Section
          byId={byId}
          key={section.key}
          locale={locale}
          reduceMotion={reduceMotion}
          renderModule={renderModule}
          section={section}
        />
      ))}
    </div>
  );
}
