'use client';

// <ComposedView view={v}/> — a view Jaina composed for one question, drawn from approved pieces
// only: a KPI, a chart form the canvas already draws (picked the way a module's is), a table, a
// period comparison, a short text whose {{ref}} citations print in their figure's unit, and notes
// drawn on the series they annotate. Every number comes from the view's figures table through the
// shared formatter and says its metric (a label beside it, or as its tooltip). Open canvas: no
// borders at rest, a soft surface on hover; blocks enter staggered with the Live motion tokens.

import type { LiveComposedBlock, LiveComposedFigure, LiveComposedView } from '@continuum/contracts';
import { motion, useReducedMotion } from 'motion/react';
import { useTranslations } from 'next-intl';
import { useMemo, useRef } from 'react';
import { cn } from '@/lib/utils';
import { type ArchetypeLocale, useArchetypeLocale } from '../archetypes/copy';
import {
  deltaTone,
  formatDelta,
  formatFigureValue,
  NOT_MEASURED_GLYPH,
} from '../archetypes/format';
import { livePaletteClass } from '../archetypes/palette';
import type { ArchetypeSize } from '../archetypes/types';
import { ChartMotionKey } from '../forms/motion';
import { useSlotBox } from '../forms/slot';
import { ChartBoxProvider } from '../forms/svg';
import { enterDelay, LIVE_DURATION, LIVE_EASE, LIVE_ENTER_RISE } from '../motion/tokens';
import {
  type AnnotationBlock,
  annotationsByTarget,
  cellBlocks,
  type DrawnForm,
  deltaBetween,
  drawnFormOf,
  type FiguresById,
  type FormBlock,
  figuresById,
  spanOf,
  textSegmentsOf,
  windowLabel,
} from './build';

export type ComposedViewProps = {
  view: LiveComposedView;
  /** The footprint the forms draw for; L (a focus module) when drawn on its own. */
  size?: ArchetypeSize;
  /** Off inside a module frame, which already prints the title. */
  showTitle?: boolean;
  className?: string;
};

/** Grid columns at the width the view actually has (a container query, not the viewport). */
const GRID: Record<number, string> = {
  1: 'grid-cols-1',
  2: 'grid-cols-1 @xl/view:grid-cols-2',
  3: 'grid-cols-1 @xl/view:grid-cols-2 @4xl/view:grid-cols-3',
};
const SPAN: Record<number, string> = {
  1: '',
  2: '@xl/view:col-span-2',
  3: '@xl/view:col-span-2 @4xl/view:col-span-3',
};

const TONE_CLASS = {
  good: 'text-success-ink',
  bad: 'text-destructive-ink',
  warning: 'text-[var(--live-warn-ink)]',
  info: 'text-[var(--live-info-ink)]',
  neutral: 'text-muted-foreground',
} as const;

function figureTitle(figure: LiveComposedFigure, locale: ArchetypeLocale): string {
  const window = windowLabel(figure, locale);
  return [figure.label, figure.entity, window].filter(Boolean).join(' · ');
}

/** One figure in its unit; the metric it is rides as its tooltip and accessible name. */
function Figure({
  figure,
  locale,
  className,
}: {
  figure: LiveComposedFigure | undefined;
  locale: ArchetypeLocale;
  className?: string;
}) {
  if (!figure) return <span className={className}>{NOT_MEASURED_GLYPH}</span>;
  const title = figureTitle(figure, locale);
  return (
    <span
      className={cn('font-mono tabular-nums', className)}
      data-figure-ref={figure.id}
      title={title}
    >
      {formatFigureValue(figure, locale)}
      <span className="sr-only"> ({title})</span>
    </span>
  );
}

function KpiBlock({
  block,
  figures,
  locale,
}: {
  block: Extract<LiveComposedBlock, { kind: 'kpi' }>;
  figures: FiguresById;
  locale: ArchetypeLocale;
}) {
  const t = useTranslations('dashboard');
  const figure = figures.get(block.figure);
  const other = block.compareTo ? figures.get(block.compareTo) : undefined;
  const delta = figure && other ? deltaBetween(figure, other) : null;
  const window = figure ? windowLabel(figure, locale) : null;
  return (
    <div className="flex min-w-0 flex-col gap-1" data-testid="live-view-kpi">
      <p className="truncate text-muted-foreground text-xs">
        {figure ? [figure.label, figure.entity].filter(Boolean).join(' · ') : null}
      </p>
      <p className="flex min-w-0 flex-wrap items-baseline gap-x-2">
        <span className="whitespace-nowrap font-mono font-semibold text-3xl tabular-nums leading-none tracking-tight text-[var(--live-ink)]">
          {figure ? formatFigureValue(figure, locale) : NOT_MEASURED_GLYPH}
        </span>
        {delta && figure ? (
          <span className={cn('font-mono text-sm tabular-nums', TONE_CLASS[deltaTone(delta)])}>
            {formatDelta(delta, figure, locale)}
          </span>
        ) : null}
      </p>
      {other ? (
        <p className="truncate text-muted-foreground text-xs">
          {t('live_view_versus', { label: figureTitle(other, locale) })}{' '}
          <Figure figure={other} locale={locale} />
        </p>
      ) : window ? (
        <p className="truncate text-muted-foreground text-xs">{window}</p>
      ) : null}
    </div>
  );
}

function Notes({ notes, testId }: { notes: readonly AnnotationBlock[]; testId: string }) {
  const t = useTranslations('dashboard');
  if (notes.length === 0) return null;
  return (
    <ul
      aria-label={t('live_view_notes')}
      className="flex flex-col gap-1 text-xs"
      data-testid={testId}
    >
      {notes.map((note) => (
        <li
          className="flex min-w-0 items-baseline gap-1.5"
          data-annotation-x={note.x}
          key={note.id}
        >
          <span
            aria-hidden="true"
            className="size-1.5 shrink-0 translate-y-[-1px] rounded-full bg-[var(--live-warn)]"
          />
          <span className="shrink-0 font-medium text-[var(--live-ink)]">
            {note.series ? `${note.series} · ${note.x}` : note.x}
          </span>
          <span className="min-w-0 text-muted-foreground">{note.note}</span>
        </li>
      ))}
    </ul>
  );
}

/** The figures of a form with no drawing that fits them (too few points, mixed units). */
function FormList({
  block,
  figures,
  locale,
}: {
  block: FormBlock;
  figures: FiguresById;
  locale: ArchetypeLocale;
}) {
  return (
    <dl className="flex flex-col gap-1 text-sm" data-testid="live-view-form-list">
      {block.series.flatMap((series) =>
        series.points.map((point) => (
          <div
            className="flex min-w-0 items-baseline justify-between gap-3"
            key={`${series.label}:${point.x}`}
          >
            <dt className="truncate text-muted-foreground">
              {block.series.length > 1 ? `${series.label} · ${point.x}` : point.x}
            </dt>
            <dd>
              <Figure figure={figures.get(point.figure)} locale={locale} />
            </dd>
          </div>
        )),
      )}
    </dl>
  );
}

function FormChart({
  drawn,
  block,
  size,
  locale,
}: {
  drawn: DrawnForm;
  block: FormBlock;
  size: ArchetypeSize;
  locale: ArchetypeLocale;
}) {
  const chartRef = useRef<HTMLDivElement>(null);
  const box = useSlotBox(chartRef, true, 'auto');
  const { form, shape } = drawn;
  if (!form || !shape) return null;
  const reading = form.read(shape, locale);
  const Chart = form.Chart;
  return (
    <div className={cn('flex min-w-0 flex-col gap-2', livePaletteClass)} data-live-form={form.id}>
      {reading.hero ? (
        <p className="flex min-w-0 items-baseline gap-1.5">
          <span className="whitespace-nowrap font-mono font-semibold text-2xl tabular-nums leading-none tracking-tight">
            {reading.hero.value}
          </span>
          {reading.hero.caption ? (
            <span className="truncate text-muted-foreground text-xs">{reading.hero.caption}</span>
          ) : null}
        </p>
      ) : null}
      <div className="min-w-0" ref={chartRef}>
        <ChartMotionKey value={`${block.id}:${form.id}`}>
          <ChartBoxProvider value={box}>
            <Chart locale={locale} shape={shape} size={size} />
          </ChartBoxProvider>
        </ChartMotionKey>
      </div>
      <p className="line-clamp-2 text-[13px] leading-snug">{reading.take}</p>
    </div>
  );
}

function FormBlockView({
  block,
  figures,
  notes,
  size,
  locale,
}: {
  block: FormBlock;
  figures: FiguresById;
  notes: readonly AnnotationBlock[];
  size: ArchetypeSize;
  locale: ArchetypeLocale;
}) {
  const drawn = useMemo(() => drawnFormOf(block, figures, notes), [block, figures, notes]);
  return (
    <div
      className="flex min-w-0 flex-col gap-2"
      data-form={block.form}
      data-testid="live-view-form"
    >
      {block.title ? (
        <p className="font-medium text-[var(--live-ink)] text-sm">{block.title}</p>
      ) : null}
      {drawn?.form && drawn.shape ? (
        <FormChart block={block} drawn={drawn} locale={locale} size={size} />
      ) : (
        <FormList block={block} figures={figures} locale={locale} />
      )}
      <Notes notes={notes} testId="live-view-form-notes" />
    </div>
  );
}

function TableBlock({
  block,
  figures,
  locale,
}: {
  block: Extract<LiveComposedBlock, { kind: 'table' }>;
  figures: FiguresById;
  locale: ArchetypeLocale;
}) {
  return (
    <div className="flex min-w-0 flex-col gap-2" data-testid="live-view-table">
      {block.title ? (
        <p className="font-medium text-[var(--live-ink)] text-sm">{block.title}</p>
      ) : null}
      <div className="min-w-0 overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="text-muted-foreground text-xs">
              <td className="py-1 pr-3" />
              {block.columns.map((column) => (
                <th className="py-1 pl-3 text-right font-normal" key={column} scope="col">
                  {column}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {block.rows.map((row) => (
              <tr className="transition-colors hover:bg-[var(--live-surface)]" key={row.label}>
                <th className="max-w-48 truncate py-1 pr-3 text-left font-normal" scope="row">
                  {row.label}
                </th>
                {row.cells.map((ref, index) => (
                  <td className="py-1 pl-3 text-right" key={`${block.columns[index] ?? index}`}>
                    <Figure figure={figures.get(ref)} locale={locale} />
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function CompareBlock({
  block,
  figures,
  locale,
}: {
  block: Extract<LiveComposedBlock, { kind: 'compare' }>;
  figures: FiguresById;
  locale: ArchetypeLocale;
}) {
  const t = useTranslations('dashboard');
  return (
    <div className="flex min-w-0 flex-col gap-2" data-testid="live-view-compare">
      {block.title ? (
        <p className="font-medium text-[var(--live-ink)] text-sm">{block.title}</p>
      ) : null}
      <table className="w-full text-sm">
        <thead>
          <tr className="text-muted-foreground text-xs">
            <th className="py-1 pr-3 text-left font-normal">
              <span className="sr-only">{t('live_view_compare_metric')}</span>
            </th>
            <th className="py-1 pl-3 text-right font-normal" scope="col">
              {t('live_view_compare_current')}
            </th>
            <th className="py-1 pl-3 text-right font-normal" scope="col">
              {t('live_view_compare_previous')}
            </th>
            <th className="py-1 pl-3 text-right font-normal" scope="col">
              {t('live_view_compare_change')}
            </th>
          </tr>
        </thead>
        <tbody>
          {block.rows.map((row) => {
            const current = figures.get(row.current);
            const previous = figures.get(row.previous);
            const delta = current && previous ? deltaBetween(current, previous) : null;
            return (
              <tr className="transition-colors hover:bg-[var(--live-surface)]" key={row.label}>
                <th className="py-1 pr-3 text-left font-normal" scope="row">
                  {row.label}
                </th>
                <td className="py-1 pl-3 text-right">
                  <Figure figure={current} locale={locale} />
                </td>
                <td className="py-1 pl-3 text-right text-muted-foreground">
                  <Figure figure={previous} locale={locale} />
                </td>
                <td
                  className={cn(
                    'py-1 pl-3 text-right font-mono tabular-nums',
                    delta ? TONE_CLASS[deltaTone(delta)] : 'text-muted-foreground',
                  )}
                  data-testid="live-view-compare-delta"
                >
                  {delta && current ? formatDelta(delta, current, locale) : NOT_MEASURED_GLYPH}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function TextBlock({
  body,
  figures,
  locale,
}: {
  body: string;
  figures: FiguresById;
  locale: ArchetypeLocale;
}) {
  const segments = useMemo(() => textSegmentsOf(body), [body]);
  return (
    <p className="text-[15px] text-[var(--live-ink)] leading-relaxed" data-testid="live-view-text">
      {segments.map((segment, index) => {
        const key = `${index}:${segment.kind}`;
        const inner =
          segment.kind === 'words' ? (
            segment.text
          ) : (
            <Figure
              className="font-semibold text-[var(--live-primary)]"
              figure={figures.get(segment.ref)}
              locale={locale}
            />
          );
        if (segment.emphasis === 'strong')
          return (
            <strong className="font-semibold" key={key}>
              {inner}
            </strong>
          );
        if (segment.emphasis === 'em') return <em key={key}>{inner}</em>;
        return <span key={key}>{inner}</span>;
      })}
    </p>
  );
}

function Block({
  block,
  figures,
  notes,
  size,
  locale,
}: {
  block: LiveComposedBlock;
  figures: FiguresById;
  notes: ReadonlyMap<string, AnnotationBlock[]>;
  size: ArchetypeSize;
  locale: ArchetypeLocale;
}) {
  switch (block.kind) {
    case 'kpi':
      return <KpiBlock block={block} figures={figures} locale={locale} />;
    case 'form':
      return (
        <FormBlockView
          block={block}
          figures={figures}
          locale={locale}
          notes={notes.get(block.id) ?? []}
          size={size}
        />
      );
    case 'table':
      return <TableBlock block={block} figures={figures} locale={locale} />;
    case 'compare':
      return <CompareBlock block={block} figures={figures} locale={locale} />;
    case 'text':
      return <TextBlock body={block.body} figures={figures} locale={locale} />;
    case 'annotation':
      // Its target is not in the view: the note still reads, on its own.
      return <Notes notes={[block]} testId="live-view-orphan-note" />;
  }
}

export function ComposedView({ view, size = 'L', showTitle = true, className }: ComposedViewProps) {
  const locale = useArchetypeLocale();
  const reduce = useReducedMotion();
  const figures = useMemo(() => figuresById(view), [view]);
  const notes = useMemo(() => annotationsByTarget(view), [view]);
  const cells = useMemo(() => cellBlocks(view), [view]);
  const columns = Math.max(1, Math.min(view.columns, 3));
  return (
    <section
      aria-label={view.title[locale]}
      className={cn('@container/view flex min-w-0 flex-col gap-4', className)}
      data-testid="live-composed-view"
    >
      {showTitle ? (
        <header className="flex flex-col gap-0.5">
          <h3 className="font-semibold text-[var(--live-ink)] text-[length:var(--live-text-module-title)]">
            {view.title[locale]}
          </h3>
          <p className="text-muted-foreground text-xs">{view.question}</p>
        </header>
      ) : null}
      <div className={cn('grid gap-x-6 gap-y-4', GRID[columns])} data-columns={columns}>
        {cells.map((block, index) => (
          <motion.div
            animate={{ opacity: 1, y: 0 }}
            className={cn(
              'min-w-0 rounded-lg p-2 transition-colors duration-[var(--live-motion-enter)] hover:bg-[var(--live-surface)]',
              SPAN[spanOf(block, columns)],
            )}
            data-block-id={block.id}
            data-block-kind={block.kind}
            initial={reduce ? false : { opacity: 0, y: LIVE_ENTER_RISE }}
            key={block.id}
            transition={{
              duration: LIVE_DURATION.enter,
              ease: LIVE_EASE.enter,
              delay: enterDelay(index),
            }}
          >
            <Block block={block} figures={figures} locale={locale} notes={notes} size={size} />
          </motion.div>
        ))}
      </div>
    </section>
  );
}
