'use client';

// Draws a canvas stream (solver.ts) as an open, editorial page (owner decision, stage 4): no boxes
// — modules are separated by space and named sections. Top to bottom: the headline (Jaina's brief)
// across the page, the key-figure band, the protagonists, then the named sections (Performance,
// Content, Competition, Operations). Sections sit in bands; two short sections can share a band,
// side by side, each with its own title. The canvas scrolls down; it never scrolls sideways. On a
// stage (Now, an opened canvas) the grid is its own scroller and returns to the top when a newer
// answer arrives, so the latest answer is in view; elsewhere (a session's modules) the page scrolls.
//
// Every module cell is the demo's `.piece`: a size container named `piece` with a fixed height
// (a short row, or a tall one when the module needs it — solver.ts), so what a module draws fits the
// cell it was given. A module whose drawing has a height of its own (figures, a feed, an alert, a
// week: solver `flow`) is as tall as it draws instead, up to a short row; a row of only those is
// as tall as its tallest, so no fixed row leaves a band of empty canvas under them. Narrower than the canvas breakpoint everything stacks in one column, in
// reading order: the brief and the key figures first, charts full width.
//
// Under the headline, before the key-figure band, the canvas's lede (`lede`: the filter line and
// Jaina's open suggestions) reads as the brief's last lines, not as a section of its own.
//
// After the last band, `after` draws inside the same scroller: Now's personal layer (the reader's
// own questions, below the shared base). It is its own stream, so it never moves the base.
//
// Under the "Estrellas" backdrop (owner pick 2B, 2026-12-28) every module, section title and the
// lede carry a halo of the canvas colour (LIVE_SKY_HALO), and the grid draws the real
// constellations in its empty bands (LiveSky), with room at its foot for one more.
//
// Ahora (`dense`, owner-approved screens S1/S2/S5) sets its sections closer: 26px between bands
// and between the two sections of a band, which share it 1.6 : 1 (wide beside narrow) or evenly,
// and top-aligned. A section can draw its own presentation (`renderSection`: Ahora's cards); when it
// returns nothing the section draws as above.
//
// Motion (../motion): on first paint modules enter staggered in reading order (up to the stagger
// cap and only on screen: the rest are drawn at rest); a module that changes place glides; one that
// arrives later as the latest answer enters with a brief violet glow. Each cell is keyed by module id, so a module that only gets new data keeps its node and
// does not move. Under prefers-reduced-motion nothing moves. (No AnimatePresence: it clones its
// children on every render, which would redraw every module body on each realtime fold.)

import type { LiveModule } from '@continuum/contracts';
import { motion } from 'motion/react';
import { useTranslations } from 'next-intl';
import {
  type ComponentProps,
  type CSSProperties,
  type ReactNode,
  useLayoutEffect,
  useMemo,
  useRef,
} from 'react';
import { liveCatalogWindows } from '@/lib/live/catalogIndex';
import { cn } from '@/lib/utils';
import { LiveSky, LiveSkyHost, useLiveSky } from '../backdrop/LiveSky';
import { ArrivalMark } from '../index/ArrivalMark';
import { ArrivalGlow } from '../motion/ArrivalGlow';
import { type LiveEntrance, useCanvasMotion, useCellEntrance } from '../motion/canvasMotion';
import { LIVE_SKY_HALO, LIVE_SKY_TEXT_HALO } from '../shell/frame';
import '../tokens.generated.css';
import {
  isSeeded,
  type LivePlacement,
  type LiveRowHeight,
  type LiveStream,
  type LiveStreamSection,
  streamOrder,
} from './solver';
import { LIVE_TYPE } from './typeScale';

type CellStyle = CSSProperties & Record<'--c' | '--s' | '--r', number>;

/** A row's track: a fixed height a chart fills, or (`fit`) its tallest content up to a short row. */
const ROW_HEIGHT: Record<LiveRowHeight, string> = {
  fit: 'fit-content(18rem)',
  short: '18rem',
  tall: '22rem',
};
/** The key-figure band reads as a band: its rows are compact, whatever the figure. */
const KPI_ROW = '14rem';
const KPI_FIT_ROW = 'fit-content(14rem)';

/** Grid placement applies only once the canvas is wide; narrower, cells stack. */
const PLACED_CELL =
  '@4xl/live-canvas:[grid-column:var(--c)/span_var(--s)] @4xl/live-canvas:[grid-row:var(--r)] @4xl/live-canvas:h-auto';

/**
 * On a touch screen the window chips sit in a row of their own under the card's title
 * (LiveModuleFrame WINDOW_CHIPS_UNDER_TITLE). Stacked, that card is taller by that row, so the
 * chips never take the chart's height: a suggested card with an offer drew no chart at all.
 */
const CHIPS_ROW = '[@media(hover:none)]:[--chips-row:3rem]';

/** A stacked cell's height: its row's, plus the chips' row when it has one. */
const STACKED_HEIGHT = {
  kpi: 'h-[calc(14rem+var(--chips-row,0rem))]',
  short: 'h-[calc(18rem+var(--chips-row,0rem))]',
  tall: 'h-[calc(22rem+var(--chips-row,0rem))]',
} as const;
const STACKED_CAP = {
  kpi: 'max-h-[calc(14rem+var(--chips-row,0rem))]',
  short: 'max-h-[calc(18rem+var(--chips-row,0rem))]',
} as const;

/** The demo's piece: a size container, so a module's content can use the cell's height. */
const PIECE = '[container-type:size] [container-name:piece]';
/** A module drawn in flow (solver `flow`) is as tall as what it draws: an inline-size piece (a
 *  size container would have no height of its own) and a column whose frame shrinks to the cap,
 *  where its body scrolls. Placed in a row, the grid stretches it to the row. */
const FLOW_PIECE =
  '[container-type:inline-size] [container-name:piece] flex flex-col [&>*:not(span)]:min-h-0 [&>*:not(span)]:shrink';

/** A row's height in rem, for a section's size while the browser skips drawing it. */
const ROW_REM: Record<LiveRowHeight, number> = { fit: 18, short: 18, tall: 22 };
/** gap-y-7 between rows; the section title and its gap-3 above the grid. */
const ROW_GAP_REM = 1.75;
const TITLE_REM = 2.5;

/**
 * A named section off screen is not laid out or painted until it nears the viewport
 * (content-visibility: auto): a 50-module canvas lays out only what is in view on its first frame.
 * Its height while skipped is estimated from its rows (`auto` then remembers the drawn one), and the
 * clip margin keeps a cell's glow and focus ring, which reach past the section, from being cut.
 */
const SKIPPED_OFF_SCREEN =
  '[content-visibility:auto] [overflow-clip-margin:1rem] [contain-intrinsic-size:auto_var(--section-h)]';

function estimatedHeight(rows: readonly LiveRowHeight[]): string {
  const rem = rows.reduce((sum, row) => sum + ROW_REM[row], 0);
  return `${rem + Math.max(0, rows.length - 1) * ROW_GAP_REM + TITLE_REM}rem`;
}

/** The space between modules: the open canvas separates them by air, not by borders. */
const GAP = 'gap-x-8 gap-y-7';

export type RenderLiveModule = (module: LiveModule, options: { headline: boolean }) => ReactNode;

type LiveGridProps = {
  stream: LiveStream;
  modules: readonly LiveModule[];
  /** The grid fills a stage and scrolls inside it (Now, an opened canvas). */
  scroll?: boolean;
  renderModule: RenderLiveModule;
  /** Quiet lines under the headline, before the key-figure band (the filter, the suggestions). */
  lede?: ReactNode;
  /** Drawn after the last band, in the same scroller (Now's personal layer). */
  after?: ReactNode;
  /** What the page opens with in the headline's place: a base tab's conclusion (4B). */
  opening?: ReactNode;
  /** Drawn beside a section's title (Ahora: a slot's pin and its menu). */
  sectionTools?: (section: LiveStreamSection) => ReactNode;
  /** Floats at the top of the scroller, over the canvas (Ahora's «N novedades arriba»). */
  top?: ReactNode;
  /** The first thing on the canvas, above its headline (Ahora paused for non-payment). */
  banner?: ReactNode;
  /**
   * A section's own presentation (Ahora's cards), given the tools its title would carry; null
   * draws the section as usual.
   */
  renderSection?: (section: LiveStreamSection, tools: ReactNode) => ReactNode | null;
  /** Ahora's spacing: 26px between bands and sections, a band shared 1.6 : 1 or evenly. */
  dense?: boolean;
};

/** The columns of an Ahora band: a wide section beside a narrow one at 1.6 : 1, equals evenly. */
export function denseBandColumns(spans: readonly number[]): string {
  const even = spans.every((span) => span === spans[0]);
  return spans.map((span) => `minmax(0,${even ? 1 : span > 6 ? 1.6 : 1}fr)`).join(' ');
}

type Motion = ReturnType<typeof useCanvasMotion>;

/** A section's title as the canvas draws it (a tab's index names its groups with the same). */
export function liveSectionTitle(
  t: ReturnType<typeof useTranslations<'dashboard'>>,
  section: Pick<LiveStreamSection, 'kind' | 'family' | 'title'>,
): string {
  if (section.title) return section.title;
  if (section.kind === 'kpis') return t('live_section_kpis');
  if (section.kind === 'lead') return t('live_section_lead');
  return t(`live_section_${section.family ?? 'other'}`);
}

/** A module's cell: it plays its entrance once when it mounts (../motion useCellEntrance). */
function Cell({
  entrance,
  ...props
}: ComponentProps<typeof motion.div> & { entrance: LiveEntrance }) {
  const cell = useRef<HTMLDivElement>(null);
  useCellEntrance(cell, entrance);
  return <motion.div ref={cell} {...props} />;
}

function Section({
  section,
  byId,
  renderModule,
  motionOf,
  readingIndex,
  latest,
  tools,
  renderSection,
  dense = false,
}: {
  section: LiveStreamSection;
  byId: ReadonlyMap<string, LiveModule>;
  renderModule: RenderLiveModule;
  motionOf: Motion;
  readingIndex: ReadonlyMap<string, number>;
  latest: (module: LiveModule) => boolean;
  tools?: LiveGridProps['sectionTools'];
  renderSection?: LiveGridProps['renderSection'];
  dense?: boolean;
}) {
  const t = useTranslations('dashboard');
  const title = liveSectionTitle(t, section);
  // A family's title, and an Ahora slot's; a lone module Ahora has no slot for says its own.
  const named = section.kind === 'family' || (section.kind === 'ahora' && Boolean(section.slot));
  const extra = named ? tools?.(section) : null;
  const own = renderSection?.(section, extra ?? null);
  if (own)
    return (
      <section
        aria-label={title}
        className={cn(
          'min-w-0',
          !dense && '@4xl/live-canvas:[grid-column:var(--sc)/span_var(--ss)]',
        )}
        data-section={section.key}
        data-section-kind={section.kind}
        data-testid="live-canvas-section"
        style={{ '--sc': section.col, '--ss': section.columns } as CSSProperties}
      >
        {own}
      </section>
    );
  // A module's own height when cells stack: what the solver says it needs; by its size otherwise.
  const tallCell = (placement: LivePlacement) => {
    if (placement.tall !== undefined) return placement.tall;
    const size = byId.get(placement.id)?.size ?? 'M';
    return size === 'L' || size === 'XL';
  };
  const kpis = section.kind === 'kpis';
  const rows = section.rows
    .map((row) => (kpis ? (row === 'fit' ? KPI_FIT_ROW : KPI_ROW) : ROW_HEIGHT[row]))
    .join(' ');
  return (
    <section
      aria-label={title}
      className={cn(
        'flex min-w-0 flex-col gap-3',
        !dense && '@4xl/live-canvas:[grid-column:var(--sc)/span_var(--ss)]',
        named && SKIPPED_OFF_SCREEN,
      )}
      data-section={section.key}
      data-section-kind={section.kind}
      data-testid="live-canvas-section"
      style={
        {
          '--sc': section.col,
          '--ss': section.columns,
          '--section-h': estimatedHeight(section.rows),
        } as CSSProperties
      }
    >
      {extra ? (
        <div className="flex min-w-0 items-center justify-between gap-2 pr-1.5">
          <h2
            className={cn(LIVE_TYPE.section, 'min-w-0 truncate px-3.5')}
            data-testid="live-canvas-section-label"
          >
            <span className={LIVE_SKY_TEXT_HALO} data-live-sky-avoid="">
              {title}
            </span>
          </h2>
          {extra}
        </div>
      ) : (
        <h2
          // In line with the modules' own titles (their frame's inner padding).
          className={cn(named ? cn(LIVE_TYPE.section, 'truncate px-3.5') : 'sr-only')}
          data-testid="live-canvas-section-label"
        >
          <span className={LIVE_SKY_TEXT_HALO} data-live-sky-avoid="">
            {title}
          </span>
        </h2>
      )}
      <div
        className={cn(
          'grid grid-cols-1',
          GAP,
          '@4xl/live-canvas:[grid-template-columns:repeat(var(--cols),minmax(0,1fr))] @4xl/live-canvas:[grid-template-rows:var(--rows)]',
        )}
        style={{ '--rows': rows, '--cols': section.columns } as CSSProperties}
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
            const entrance = motionOf.entranceOf(
              module.id,
              readingIndex.get(module.id) ?? 0,
              latest(module),
            );
            return (
              <Cell
                className={cn(
                  'relative min-w-0',
                  LIVE_SKY_HALO,
                  placement.flow
                    ? cn(FLOW_PIECE, STACKED_CAP[kpis ? 'kpi' : 'short'])
                    : cn(PIECE, STACKED_HEIGHT[kpis ? 'kpi' : tall ? 'tall' : 'short']),
                  liveCatalogWindows(module.type).length > 0 && CHIPS_ROW,
                  PLACED_CELL,
                  placement.flow && '@4xl/live-canvas:max-h-none',
                )}
                data-flow={placement.flow ? 'true' : undefined}
                data-col={placement.col}
                data-latest={latest(module) ? 'true' : undefined}
                data-module-id={placement.id}
                data-row={placement.row}
                data-section={section.key}
                data-span={placement.colSpan}
                data-testid="live-cell"
                entrance={entrance}
                key={placement.id}
                // A module that changes place (the person or Jaina moved it) glides there; a read
                // landing changes no place, so it never moves anything.
                layout={motionOf.reduce ? false : 'position'}
                style={style}
                transition={{ layout: motionOf.glideTransition }}
              >
                {entrance.glow ? <ArrivalGlow /> : null}
                <ArrivalMark target={`module:${placement.id}`} />
                {renderModule(module, { headline: false })}
              </Cell>
            );
          })}
      </div>
    </section>
  );
}

export function LiveGrid({
  stream,
  modules,
  scroll = false,
  renderModule,
  lede,
  after,
  opening,
  sectionTools,
  top: floating,
  banner,
  renderSection,
  dense = false,
}: LiveGridProps) {
  const t = useTranslations('dashboard');
  const motionOf = useCanvasMotion();
  const byId = useMemo(() => new Map(modules.map((module) => [module.id, module])), [modules]);
  const order = useMemo(() => streamOrder(stream), [stream]);
  const readingIndex = useMemo(() => new Map(order.map((id, index) => [id, index])), [order]);
  motionOf.settle(order);
  const root = useRef<HTMLDivElement>(null);
  const sky = useLiveSky();
  const latest = (module: LiveModule) =>
    stream.latestTurn !== null && !isSeeded(module) && module.turn === stream.latestTurn;

  // A newer answer arriving brings the scroller back up to the protagonists.
  const top = stream.latestTurn;
  const lastTop = useRef(top);
  useLayoutEffect(() => {
    if (top === lastTop.current) return;
    lastTop.current = top;
    if (scroll && root.current) root.current.scrollTop = 0;
  }, [top, scroll]);

  const bands = useMemo(() => {
    const out: LiveStreamSection[][] = [];
    for (const section of stream.sections) {
      const band = out[section.band] ?? [];
      band.push(section);
      out[section.band] = band;
    }
    return out.filter(Boolean);
  }, [stream.sections]);

  const headline = stream.headline ? byId.get(stream.headline) : undefined;
  return (
    <div
      className={cn(
        '@container/live-canvas relative flex min-w-0 flex-col overflow-x-hidden',
        dense ? 'gap-[26px]' : 'gap-12',
        scroll &&
          cn(
            'px-4 pt-5 pb-16 md:h-full md:overflow-y-auto md:overscroll-contain',
            dense ? 'md:px-[26px]' : 'md:px-8',
          ),
        // Room at the foot for a constellation.
        sky && 'pb-36',
      )}
      data-scroll={scroll ? 'true' : 'false'}
      data-testid="live-grid"
      ref={root}
    >
      {sky ? <LiveSky root={root} /> : null}
      {floating ? (
        // No height of its own: it floats over the canvas's first lines and stays as it scrolls.
        <div
          className="pointer-events-none sticky top-0 z-20 -mb-12 flex h-0 justify-center overflow-visible"
          data-testid="live-grid-top"
        >
          {floating}
        </div>
      ) : null}
      {banner}
      {opening ? (
        <div
          className={cn('relative min-w-0', LIVE_SKY_HALO)}
          data-live-sky-avoid=""
          data-testid="live-zone-opening"
        >
          <ArrivalMark target="opening" />
          {opening}
          {lede ? <div className="mt-4 min-w-0 px-3.5">{lede}</div> : null}
        </div>
      ) : headline ? (
        <section aria-label={t('live_title')} data-testid="live-zone-headline">
          <Cell
            className={cn(
              'relative min-w-0 [container-type:inline-size] [container-name:piece]',
              LIVE_SKY_HALO,
            )}
            data-module-id={headline.id}
            data-section="headline"
            data-testid="live-cell"
            entrance={motionOf.entranceOf(headline.id, 0, false)}
          >
            <ArrivalMark target={`module:${headline.id}`} />
            {renderModule(headline, { headline: true })}
          </Cell>
          {lede ? (
            <div
              // Dense (Ahora): a lede with nothing to say (its one row empty) takes no room under
              // the brief.
              className={cn(
                'mt-4 min-w-0 px-3.5',
                dense && 'has-[>:only-child:empty]:hidden',
                LIVE_SKY_HALO,
              )}
              data-live-sky-avoid=""
            >
              {lede}
            </div>
          ) : null}
        </section>
      ) : lede ? (
        <div className={cn('min-w-0', LIVE_SKY_HALO)} data-live-sky-avoid="">
          {lede}
        </div>
      ) : null}
      {bands.map((band) => (
        <div
          className={cn(
            'grid min-w-0 grid-cols-1',
            dense
              ? 'items-start gap-[26px] @4xl/live-canvas:[grid-template-columns:var(--band)]'
              : cn('gap-y-12 @4xl/live-canvas:grid-cols-12', GAP),
          )}
          data-testid="live-canvas-band"
          key={band.map((section) => section.key).join('+')}
          style={
            dense
              ? ({
                  '--band': denseBandColumns(band.map((section) => section.columns)),
                } as CSSProperties)
              : undefined
          }
        >
          {band.map((section) => (
            <Section
              byId={byId}
              dense={dense}
              key={section.key}
              latest={latest}
              motionOf={motionOf}
              readingIndex={readingIndex}
              renderModule={renderModule}
              renderSection={renderSection}
              section={section}
              tools={sectionTools}
            />
          ))}
        </div>
      ))}
      {/* One canvas, one sky: a grid drawn inside `after` draws none of its own. */}
      {after ? <LiveSkyHost backdrop={null}>{after}</LiveSkyHost> : null}
    </div>
  );
}
