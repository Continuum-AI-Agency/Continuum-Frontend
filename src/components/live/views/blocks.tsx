'use client';

// The pieces a composed view had from the start: a KPI, a chart form the canvas already draws
// (picked the way a module's is), a table, a period comparison, a short text whose {{ref}} citations
// print in their figure's unit, and notes drawn on the series they annotate. The rest are in
// pieces.tsx. Every number comes from the view's figures table through the shared formatter.

import type { LiveComposedBlock } from '@continuum/contracts';
import { useTranslations } from 'next-intl';
import { useMemo, useRef } from 'react';
import { cn } from '@/lib/utils';
import {
  deltaTone,
  formatDelta,
  formatFigureValue,
  NOT_MEASURED_GLYPH,
} from '../archetypes/format';
import { livePaletteClass } from '../archetypes/palette';
import { ChartMotionKey } from '../forms/motion';
import { useSlotBox } from '../forms/slot';
import { ChartBoxProvider } from '../forms/svg';
import {
  type AnnotationBlock,
  type DrawnForm,
  deltaBetween,
  drawnFormOf,
  type FormBlock,
  textSegmentsOf,
  windowLabel,
} from './build';
import { BlockTitle, Figure, figureTitle, useViewDesk } from './desk';

const NO_NOTES: readonly AnnotationBlock[] = [];

export const TONE_CLASS = {
  good: 'text-success-ink',
  bad: 'text-destructive-ink',
  warning: 'text-[var(--live-warn-ink)]',
  info: 'text-[var(--live-info-ink)]',
  neutral: 'text-muted-foreground',
} as const;

export function KpiBlock({ block }: { block: Extract<LiveComposedBlock, { kind: 'kpi' }> }) {
  const { figures, locale } = useViewDesk();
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
          {t('live_view_versus', { label: figureTitle(other, locale) })} <Figure figure={other} />
        </p>
      ) : window ? (
        <p className="truncate text-muted-foreground text-xs">{window}</p>
      ) : null}
    </div>
  );
}

export function Notes({ notes, testId }: { notes: readonly AnnotationBlock[]; testId: string }) {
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
function FormList({ block }: { block: FormBlock }) {
  const { figures, locale } = useViewDesk();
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
              <Figure figure={figures.get(point.figure)} />
            </dd>
          </div>
        )),
      )}
    </dl>
  );
}

export function FormChart({ drawn, id }: { drawn: Pick<DrawnForm, 'form' | 'shape'>; id: string }) {
  const { locale, size } = useViewDesk();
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
        <ChartMotionKey value={`${id}:${form.id}`}>
          <ChartBoxProvider value={box}>
            <Chart locale={locale} shape={shape} size={size} />
          </ChartBoxProvider>
        </ChartMotionKey>
      </div>
      <p className="line-clamp-2 text-[13px] leading-snug">{reading.take}</p>
    </div>
  );
}

export function FormBlockView({ block }: { block: FormBlock }) {
  const { figures, notes: byTarget } = useViewDesk();
  const notes = byTarget.get(block.id) ?? NO_NOTES;
  const drawn = useMemo(() => drawnFormOf(block, figures, notes), [block, figures, notes]);
  return (
    <div
      className="flex min-w-0 flex-col gap-2"
      data-form={block.form}
      data-testid="live-view-form"
    >
      <BlockTitle>{block.title}</BlockTitle>
      {drawn?.form && drawn.shape ? (
        <FormChart drawn={drawn} id={block.id} />
      ) : (
        <FormList block={block} />
      )}
      <Notes notes={notes} testId="live-view-form-notes" />
    </div>
  );
}

export function TableBlock({ block }: { block: Extract<LiveComposedBlock, { kind: 'table' }> }) {
  const { figures, locale } = useViewDesk();
  return (
    <div className="flex min-w-0 flex-col gap-2" data-testid="live-view-table">
      <BlockTitle>{block.title}</BlockTitle>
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
                    <Figure figure={figures.get(ref)} />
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

export function CompareBlock({
  block,
}: {
  block: Extract<LiveComposedBlock, { kind: 'compare' }>;
}) {
  const { figures, locale } = useViewDesk();
  const t = useTranslations('dashboard');
  return (
    <div className="flex min-w-0 flex-col gap-2" data-testid="live-view-compare">
      <BlockTitle>{block.title}</BlockTitle>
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
                  <Figure figure={current} />
                </td>
                <td className="py-1 pl-3 text-right text-muted-foreground">
                  <Figure figure={previous} />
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

/** Words with their `{{ref}}` citations printed as figures. */
export function CitedText({ body }: { body: string }) {
  const { figures } = useViewDesk();
  const segments = useMemo(() => textSegmentsOf(body), [body]);
  return (
    <>
      {segments.map((segment, index) => {
        const key = `${index}:${segment.kind}`;
        const inner =
          segment.kind === 'words' ? (
            segment.text
          ) : (
            <Figure
              className="font-semibold text-[var(--live-primary)]"
              figure={figures.get(segment.ref)}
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
    </>
  );
}

export function TextBlock({ body }: { body: string }) {
  return (
    <p className="text-[15px] text-[var(--live-ink)] leading-relaxed" data-testid="live-view-text">
      <CitedText body={body} />
    </p>
  );
}
