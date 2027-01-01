'use client';

// Will this portfolio reach its goal? One status, one sentence, one bar, one line of figures.
// The bar shows what is in (solid), where the total will probably land (the pale band) and the
// goal (the tick). A goal that cannot be told says why instead of showing a figure.

import type { GoalForecast, PaidGoalStatus } from '@continuum/contracts';
import { useLocale, useTranslations } from 'next-intl';
import { Pill } from '@/components/kibo-ui/pill';
import { Button } from '@/components/ui/button';
import { intlNumberLocale } from '@/lib/format/numberLocale';
import { cn } from '@/lib/utils';
import { formatCurrency } from '../../format';
import type { HeroSetting } from '../detail/heroHeaderModel';
import { type GoalPart, type GoalRead, goalBar } from './goalReadModel';

const STATUS_TONE: Record<PaidGoalStatus, { pill: string; bar: string; band: string }> = {
  reached: { pill: 'bg-success/14 text-success', bar: 'bg-success', band: 'bg-success/25' },
  on_track: { pill: 'bg-success/14 text-success', bar: 'bg-success', band: 'bg-success/25' },
  at_risk: { pill: 'bg-warning/14 text-warning', bar: 'bg-warning', band: 'bg-warning/25' },
  off_track: {
    pill: 'bg-destructive/14 text-destructive',
    bar: 'bg-destructive',
    band: 'bg-destructive/25',
  },
};

const PART_SETTING: Record<GoalPart, HeroSetting> = {
  cost: 'target',
  dates: 'budget',
  budget: 'budget',
};

/** The status alone, for a list row. Silent without a goal or a forecast. */
export function GoalPill({ read }: { read: GoalRead | null }) {
  const uiText = useTranslations('scale');
  if (read?.kind !== 'goal' || read.forecast.kind !== 'ready') return null;
  const { status } = read.forecast;
  return (
    <Pill className={STATUS_TONE[status].pill} data-goal={status} data-testid="portfolio-goal-pill">
      {uiText('goalStatus', { status })}
    </Pill>
  );
}

type Ready = Extract<GoalForecast, { kind: 'ready' }>;

export type GoalPanelProps = {
  read: GoalRead;
  /** What the portfolio buys, plural and in the reader's language ("leads"). */
  resultWord: string;
  currency: string | null;
  onEditSetting: (setting: HeroSetting) => void;
};

export function GoalPanel({ read, resultWord, currency, onEditSetting }: GoalPanelProps) {
  const uiText = useTranslations('scale');
  const locale = useLocale();
  if (read.kind === 'unsupported') return null;

  const count = (value: number) =>
    new Intl.NumberFormat(intlNumberLocale(locale), { maximumFractionDigits: 0 }).format(value);
  const perDay = (value: number) =>
    new Intl.NumberFormat(intlNumberLocale(locale), {
      maximumFractionDigits: value < 10 ? 1 : 0,
    }).format(value);
  const money = (value: number) => formatCurrency(value, currency, locale);
  const day = (date: string) =>
    new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'short', timeZone: 'UTC' }).format(
      new Date(`${date}T00:00:00Z`),
    );

  if (read.kind === 'missing') {
    const first = read.parts[0] ?? 'cost';
    return (
      <section
        className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-sm"
        data-goal="missing"
        data-testid="portfolio-goal"
      >
        <p className="text-muted-foreground">
          {uiText('goalMissing', {
            parts: new Intl.ListFormat(locale, { type: 'conjunction' }).format(
              read.parts.map((part) => uiText('goalPart', { part })),
            ),
          })}
        </p>
        <Button
          className="h-7 text-xs"
          onClick={() => onEditSetting(PART_SETTING[first])}
          size="sm"
          type="button"
          variant="outline"
        >
          {uiText('goalSet')}
        </Button>
      </section>
    );
  }

  const { goal, forecast } = read;
  const sentence = uiText('goalSentence', {
    target: count(forecast.target),
    results: resultWord,
    date: day(goal.end),
    cost: money(goal.costCeiling),
  });

  if (forecast.kind !== 'ready') {
    return (
      <section
        className="flex flex-col gap-1 text-sm"
        data-goal={forecast.kind}
        data-testid="portfolio-goal"
      >
        <p className="font-medium">{sentence}</p>
        <p className={forecast.kind === 'stale' ? 'text-warning' : 'text-muted-foreground'}>
          {waitingLine(forecast)}
        </p>
      </section>
    );
  }

  function waitingLine(waiting: Exclude<GoalForecast, Ready>): string {
    switch (waiting.kind) {
      case 'not_started':
        return uiText('goalNotStarted', { date: day(goal.start) });
      case 'too_early':
        return uiText('goalTooEarly', { days: waiting.days, needed: waiting.needed });
      case 'stale':
        return waiting.lastDay
          ? uiText('goalStale', { date: day(waiting.lastDay) })
          : uiText('goalNoData');
      case 'partial_history':
        return uiText('goalPartialHistory', { date: day(waiting.firstDay) });
      case 'ended':
        return uiText('goalEnded', {
          reached: waiting.reached ? 'yes' : 'no',
          count: count(waiting.results),
          results: resultWord,
          cost: waiting.costPerResult === null ? '–' : money(waiting.costPerResult),
        });
    }
  }

  const tone = STATUS_TONE[forecast.status];
  const bar = goalBar(forecast);
  const range = uiText('goalRange', {
    low: count(forecast.projected.low),
    high: count(forecast.projected.high),
    date: day(goal.end),
  });
  const figures = [
    uiText('goalSoFar', { count: count(forecast.results) }),
    forecast.status === 'reached' ? null : range,
    forecast.projectedCost === null
      ? null
      : uiText('goalLikelyCost', { cost: money(forecast.projectedCost) }),
    forecast.status === 'reached'
      ? null
      : uiText('goalPace', {
          needed: perDay(forecast.neededPerDay),
          current: perDay(forecast.currentPerDay),
        }),
  ].filter(Boolean);

  return (
    <section
      className="flex flex-col gap-2"
      data-goal={forecast.status}
      data-testid="portfolio-goal"
    >
      <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-sm">
        <Pill className={tone.pill}>{uiText('goalStatus', { status: forecast.status })}</Pill>
        <p className="font-medium">{sentence}</p>
      </div>
      <div
        aria-label={[uiText('goalSoFar', { count: count(forecast.results) }), range].join('. ')}
        className="relative h-2 w-full max-w-2xl rounded-full bg-muted"
        role="img"
      >
        <div
          className={cn('absolute inset-y-0 rounded-full', tone.band)}
          data-testid="goal-band"
          style={{ left: `${bar.low}%`, width: `${Math.max(0, bar.high - bar.low)}%` }}
        />
        <div
          className={cn('absolute inset-y-0 left-0 rounded-full', tone.bar)}
          style={{ width: `${bar.results}%` }}
        />
        <div
          className="absolute -inset-y-1 w-0.5 rounded-full bg-foreground"
          data-testid="goal-tick"
          style={{ left: `${bar.target}%` }}
        />
      </div>
      <p className="text-muted-foreground text-xs tabular-nums">{figures.join(' · ')}</p>
      {forecast.obstacle ? (
        <p className="text-sm" data-testid="goal-obstacle">
          {forecast.obstacle === 'cost'
            ? uiText('goalObstacleCost', { cost: money(goal.costCeiling) })
            : uiText('goalObstaclePace')}
        </p>
      ) : null}
    </section>
  );
}
