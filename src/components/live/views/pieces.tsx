'use client';

// The pieces beyond charts and tables, redrawn from our own block library (continuum-interfaces) in
// the Live language: progress to a goal, a shaded grid, a flow, steps, findings and what to ask
// next. They move once, as they arrive, and never at rest; under reduced motion they are simply
// there. Nothing here states a number its figure does not carry, and a gap says it is a gap.

import type { LiveComposedBlock } from '@continuum/contracts';
import { motion, useReducedMotion } from 'motion/react';
import { useTranslations } from 'next-intl';
import { type ReactNode, useMemo } from 'react';
import { Ban, Check, Eye, TrendingDown, TrendingUp } from '@/components/icons';
import { cn } from '@/lib/utils';
import { NOT_MEASURED_GLYPH } from '../archetypes/format';
import { enterDelay, LIVE_DURATION, LIVE_EASE } from '../motion/tokens';
import { CitedText, FormChart, TONE_CLASS } from './blocks';
import { drawnFlowOf, type FlowBlock } from './build';
import { BlockTitle, Figure, useViewAsk, useViewDesk } from './desk';

type Of<K extends LiveComposedBlock['kind']> = Extract<LiveComposedBlock, { kind: K }>;

/** How a mark draws in, once: the shared draw curve, staggered in reading order. */
function useDrawIn(): (index: number) => {
  duration: number;
  ease: typeof LIVE_EASE.draw;
  delay: number;
} {
  const reduce = useReducedMotion();
  return (index) => ({
    duration: reduce ? 0 : LIVE_DURATION.draw,
    ease: LIVE_EASE.draw,
    delay: reduce ? 0 : enterDelay(index),
  });
}

export function ProgressPiece({ block }: { block: Of<'progress'> }) {
  const t = useTranslations('dashboard');
  const { figures } = useViewDesk();
  const drawIn = useDrawIn();
  return (
    <div className="flex min-w-0 flex-col gap-3" data-testid="live-view-progress">
      <BlockTitle>{block.title}</BlockTitle>
      <ul className="flex flex-col gap-3">
        {block.items.map((item, index) => {
          const figure = figures.get(item.figure);
          const goal = figures.get(item.goal);
          const done = figure && goal && goal.value > 0 ? figure.value / goal.value : null;
          // Past the goal the track is the figure's length and the tick marks where the goal was.
          const scale = done === null ? 1 : Math.max(1, done);
          const percent = done === null ? null : Math.round(done * 100);
          return (
            <li className="flex min-w-0 flex-col gap-1.5" key={`${index}:${item.label}`}>
              <div className="flex min-w-0 items-baseline justify-between gap-3 text-sm">
                <span className="min-w-0 truncate text-[var(--live-ink)]">{item.label}</span>
                <span className="shrink-0 font-mono text-[var(--live-ink)] tabular-nums">
                  {percent === null ? NOT_MEASURED_GLYPH : `${percent}%`}
                </span>
              </div>
              {/* biome-ignore lint/a11y/useSemanticElements: <meter> cannot draw past its goal */}
              <div
                aria-label={item.label}
                aria-valuemax={100}
                aria-valuemin={0}
                aria-valuenow={Math.min(100, Math.max(0, percent ?? 0))}
                aria-valuetext={percent === null ? t('live_view_unmeasured') : `${percent}%`}
                className="relative h-1.5 rounded-full bg-[var(--live-sunken)]"
                role="meter"
              >
                <motion.span
                  animate={{ scaleX: Math.max(0, done ?? 0) / scale }}
                  className="absolute inset-0 origin-left rounded-full bg-[var(--live-series-1)]"
                  initial={{ scaleX: 0 }}
                  transition={drawIn(index)}
                />
                {scale > 1 ? (
                  <span
                    aria-hidden="true"
                    className="absolute inset-y-[-3px] w-0.5 rounded-full bg-[var(--live-ink)]"
                    data-goal-tick
                    style={{ left: `${100 / scale}%` }}
                  />
                ) : null}
              </div>
              <p className="flex min-w-0 flex-wrap gap-x-1 text-muted-foreground text-xs">
                <Figure figure={figure} />
                <span>{t('live_view_of_goal')}</span>
                <Figure figure={goal} />
              </p>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/** The most a cell is tinted: past this the figure on it stops being easy to read. */
const HEAT_MAX_TINT = 46;

export function HeatPiece({ block }: { block: Of<'heat'> }) {
  const t = useTranslations('dashboard');
  const { figures } = useViewDesk();
  const drawIn = useDrawIn();
  const top = Math.max(
    0,
    ...block.rows.flatMap((row) =>
      row.cells.map((ref) => (ref ? (figures.get(ref)?.value ?? 0) : 0)),
    ),
  );
  return (
    <div className="flex min-w-0 flex-col gap-2" data-testid="live-view-heat">
      <BlockTitle>{block.title}</BlockTitle>
      {/* biome-ignore lint/a11y/noNoninteractiveTabindex: a region that scrolls needs the keyboard */}
      <section aria-label={block.title} className="min-w-0 overflow-x-auto" tabIndex={0}>
        <table className="w-full min-w-max border-separate border-spacing-1 text-xs">
          <thead>
            <tr className="text-muted-foreground">
              <td />
              {block.columns.map((column, at) => (
                <th
                  className="max-w-28 truncate px-1 pb-1 text-center font-normal"
                  key={`${at}:${column}`}
                  scope="col"
                  title={column}
                >
                  {column}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {block.rows.map((row, line) => (
              <tr key={`${line}:${row.label}`}>
                <th
                  className="max-w-36 truncate pr-2 text-left font-normal text-[var(--live-ink)]"
                  scope="row"
                  title={row.label}
                >
                  {row.label}
                </th>
                {row.cells.map((ref, at) => {
                  const figure = ref ? figures.get(ref) : undefined;
                  const share = figure && top > 0 ? Math.max(0, figure.value) / top : 0;
                  return (
                    <td
                      className="relative h-8 min-w-12 px-1.5 text-center"
                      data-heat={figure ? share.toFixed(2) : 'gap'}
                      key={`${at}:${block.columns[at] ?? ''}`}
                    >
                      {figure ? (
                        <motion.span
                          animate={{ opacity: 1 }}
                          aria-hidden="true"
                          className="absolute inset-0 rounded-[var(--live-radius-sm)]"
                          initial={{ opacity: 0 }}
                          style={{
                            background: `color-mix(in oklab, var(--live-series-1) ${Math.round(share * HEAT_MAX_TINT)}%, var(--live-sunken))`,
                          }}
                          transition={drawIn(line + at)}
                        />
                      ) : null}
                      <span className="relative text-[var(--live-ink)]">
                        {figure ? (
                          <Figure figure={figure} />
                        ) : (
                          <span className="text-muted-foreground" title={t('live_view_unmeasured')}>
                            <span aria-hidden="true">{NOT_MEASURED_GLYPH}</span>
                            <span className="sr-only">{t('live_view_unmeasured')}</span>
                          </span>
                        )}
                      </span>
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </section>
    </div>
  );
}

export function FlowPiece({ block }: { block: FlowBlock }) {
  const { figures } = useViewDesk();
  const drawn = useMemo(() => drawnFlowOf(block, figures), [block, figures]);
  return (
    <div className="flex min-w-0 flex-col gap-2" data-testid="live-view-flow">
      <BlockTitle>{block.title}</BlockTitle>
      {drawn ? (
        <FormChart drawn={drawn} id={block.id} />
      ) : (
        <ul className="flex flex-col gap-1 text-sm">
          {block.links.map((link, index) => (
            <li
              className="flex min-w-0 items-baseline justify-between gap-3"
              key={`${index}:${link.from}`}
            >
              <span className="truncate text-muted-foreground">
                {link.from} → {link.to}
              </span>
              <Figure figure={figures.get(link.figure)} />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

const STEP_MARK: Record<Of<'steps'>['items'][number]['state'], string> = {
  done: 'bg-[var(--live-sunken)] text-[var(--live-ink)]',
  current: 'bg-[var(--live-primary)] text-[var(--live-on-primary)]',
  next: 'bg-[var(--live-sunken)] text-[var(--live-ink-muted)]',
  blocked: 'bg-[var(--live-sunken)] text-[var(--live-warn-ink)]',
};

export function StepsPiece({ block }: { block: Of<'steps'> }) {
  const t = useTranslations('dashboard');
  const drawIn = useDrawIn();
  const marks: Record<Of<'steps'>['items'][number]['state'], ReactNode> = {
    done: <Check aria-hidden="true" className="size-3" />,
    current: <span aria-hidden="true" className="size-1.5 rounded-full bg-current" />,
    next: <span aria-hidden="true" className="size-1 rounded-full bg-current" />,
    blocked: <Ban aria-hidden="true" className="size-3" />,
  };
  const words = {
    done: t('live_view_step_done'),
    current: t('live_view_step_current'),
    next: t('live_view_step_next'),
    blocked: t('live_view_step_blocked'),
  };
  return (
    <div className="flex min-w-0 flex-col gap-3" data-testid="live-view-steps">
      <BlockTitle>{block.title}</BlockTitle>
      <ol className="flex flex-col">
        {block.items.map((item, index) => (
          <li
            aria-current={item.state === 'current' ? 'step' : undefined}
            className="relative flex min-w-0 gap-3 pb-4 last:pb-0"
            data-step={item.state}
            key={`${index}:${item.label}`}
          >
            {index < block.items.length - 1 ? (
              <motion.span
                animate={{ scaleY: 1 }}
                aria-hidden="true"
                className="absolute top-6 bottom-1 left-[9.5px] w-px origin-top bg-[var(--live-line)]"
                initial={{ scaleY: 0 }}
                transition={drawIn(index)}
              />
            ) : null}
            <span
              className={cn(
                'mt-px grid size-5 shrink-0 place-items-center rounded-full',
                STEP_MARK[item.state],
              )}
            >
              {marks[item.state]}
            </span>
            <div className="min-w-0 flex-1 text-sm">
              <p
                className={cn(
                  item.state === 'current' ? 'font-medium' : 'font-normal',
                  item.state === 'done' ? 'text-muted-foreground' : 'text-[var(--live-ink)]',
                )}
              >
                {item.label}
                <span className="sr-only"> ({words[item.state]})</span>
                {item.state === 'blocked' ? (
                  <span aria-hidden="true" className="ml-2 text-[var(--live-warn-ink)] text-xs">
                    {words.blocked}
                  </span>
                ) : null}
              </p>
              {item.text ? (
                <p className="text-[13px] text-muted-foreground leading-snug">
                  <CitedText body={item.text} />
                </p>
              ) : null}
            </div>
          </li>
        ))}
      </ol>
    </div>
  );
}

const FINDING = {
  good: { Icon: TrendingUp, tone: TONE_CLASS.good, word: 'live_view_finding_good' },
  bad: { Icon: TrendingDown, tone: TONE_CLASS.bad, word: 'live_view_finding_bad' },
  watch: { Icon: Eye, tone: TONE_CLASS.warning, word: 'live_view_finding_watch' },
} as const;

export function FindingsPiece({ block }: { block: Of<'findings'> }) {
  const t = useTranslations('dashboard');
  const { figures } = useViewDesk();
  return (
    <div className="flex min-w-0 flex-col gap-3" data-testid="live-view-findings">
      <BlockTitle>{block.title}</BlockTitle>
      <ul className="flex flex-col gap-3">
        {block.items.map((item, index) => {
          const { Icon, tone, word } = FINDING[item.tone];
          return (
            <li
              className="flex min-w-0 items-start gap-2.5"
              data-tone={item.tone}
              key={`${index}:${item.label}`}
            >
              <Icon aria-hidden="true" className={cn('mt-0.5 size-4 shrink-0', tone)} />
              <div className="min-w-0 flex-1 text-sm">
                <p className="font-medium text-[var(--live-ink)]">
                  <span className="sr-only">{t(word)}: </span>
                  {item.label}
                </p>
                {item.text ? (
                  <p className="text-[13px] text-muted-foreground leading-snug">
                    <CitedText body={item.text} />
                  </p>
                ) : null}
              </div>
              {item.figure ? (
                <Figure
                  className="shrink-0 font-semibold text-[var(--live-ink)] text-sm"
                  figure={figures.get(item.figure)}
                />
              ) : null}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/** The frame of what to ask next; each choice is its own element, with its own action. */
export function ChoicesPiece({ block, children }: { block: Of<'choices'>; children?: ReactNode }) {
  const t = useTranslations('dashboard');
  return (
    <div className="flex min-w-0 flex-col gap-2" data-testid="live-view-choices">
      <BlockTitle>{block.title}</BlockTitle>
      <ul aria-label={block.title ?? t('live_view_choices')} className="flex flex-wrap gap-2">
        {children}
      </ul>
    </div>
  );
}

export function ChoicePiece({ label, onPress }: { label: string; onPress: () => void }) {
  const ask = useViewAsk();
  return (
    <li className="min-w-0 max-w-full">
      {ask ? (
        <button
          className="min-h-8 max-w-full rounded-full bg-[var(--live-sunken)] px-3 py-1.5 text-left text-[var(--live-ink)] text-sm transition-colors duration-[var(--live-motion-enter)] hover:bg-[var(--live-surface)] focus-visible:outline-2 focus-visible:outline-[var(--live-primary)] focus-visible:outline-offset-2"
          onClick={onPress}
          type="button"
        >
          {label}
        </button>
      ) : (
        <span className="text-muted-foreground text-sm">{label}</span>
      )}
    </li>
  );
}
