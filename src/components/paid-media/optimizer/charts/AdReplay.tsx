'use client';
import { useLocale, useTranslations } from 'next-intl';
import type { UiLocale } from '@/i18n/config';
import { formatDecimal } from '@/lib/format/decimal';

// Ad replay: one creative's last 30 days played back day by day, inline in the Creatives panel.
// Each KPI is a row of day-bars that land as the replay advances, coloured by the day's verdict
// against the ad's own recent past (./adReplayModel); volume KPIs are not judged and land
// neutral. The chart traces the primary KPI (click a row to swap it); red rules mark its
// bad days, and the replay stops on every day the optimizer acted on the ad or its ad set to
// show what changed. The chart is also a slider: drag, click or arrow-key to any day.
//
// Smoothness: the clock lives in a ref and the sweep (trace reveal, playhead, dot) is painted
// straight to the DOM every frame. React re-renders only when a whole day lands, so the bars,
// markers and figures change on day boundaries and nothing re-renders at 60fps.
// Meta only — ad_daily_trends is the source.

import type { AdDailyTrend } from '@continuum/contracts';
import { area, curveMonotoneX, line } from 'd3-shape';
import { Check, CircleAlert, Pause, Play, RotateCcw, Wrench } from 'lucide-react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import {
  type KeyboardEvent,
  type PointerEvent,
  type RefObject,
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { type FigureUnit, figureProps, formatCpa, formatCurrency, formatPercent } from '../format';
import { printChangeValue } from '../sections/actionCardParts';
import { actorLabel, readActionChange } from '../sections/actionRows';
import { useOptimizerActions } from '../useOptimizerData';
import {
  type DayVerdict,
  defaultPrimaryKpi,
  judgeKpiDays,
  kpiAggregate,
  kpiValue,
  placeReplayActions,
  REPLAY_KPIS,
  type ReplayAction,
  type ReplayKpi,
} from './adReplayModel';

const MS_PER_DAY = 360;
const HOLD_MS = 1800;
const compactFormats = new Map<UiLocale, Intl.NumberFormat>();
function compactFormat(locale: UiLocale): Intl.NumberFormat {
  let result = compactFormats.get(locale);
  if (!result) {
    result = new Intl.NumberFormat(locale, { notation: 'compact', maximumFractionDigits: 1 });
    compactFormats.set(locale, result);
  }
  return result;
}
/** DESIGN.md motion tokens: ease-standard (expo-out), ease-entrance, ease-exit. */
const EASE_STANDARD = [0.16, 1, 0.3, 1] as const;
const EASE_ENTRANCE = [0, 0, 0.2, 1] as const;
const EASE_EXIT = [0.4, 0, 1, 1] as const;

const VOLUME_KPIS = new Set<ReplayKpi>(['spend', 'impressions']);

const KPI_UNIT: Partial<Record<ReplayKpi, FigureUnit>> = {
  spend: 'currency',
  cpc: 'currency',
  cpa: 'currency',
  ctr: 'percent',
  impressions: 'count',
  purchases: 'count',
};

function formatKpi(
  kpi: ReplayKpi,
  value: number | null,
  currency: string | null,
  uiLocale: UiLocale = 'en',
): string {
  if (value == null) return '—';
  switch (kpi) {
    case 'spend':
    case 'cpc':
      return formatCurrency(value, currency, uiLocale);
    case 'cpa':
      return formatCpa(value, currency, uiLocale);
    case 'ctr':
      return formatPercent(value, { fractionDigits: 2 }, uiLocale);
    case 'roas':
      return `${formatDecimal(value, 2, uiLocale)}×`;
    case 'impressions':
      return compactFormat(uiLocale).format(value);
    case 'purchases':
      return value.toLocaleString(uiLocale);
  }
}

function formatDay(date: string | undefined, uiLocale: UiLocale = 'en'): string {
  if (!date) return '';
  return new Date(`${date}T00:00:00`).toLocaleDateString(uiLocale, {
    month: 'short',
    day: 'numeric',
  });
}

const BAR_CLASS: Record<DayVerdict | 'pending' | 'running', string> = {
  pending: 'bg-muted',
  running: 'bg-muted-foreground/60',
  good: 'bg-[var(--success)]',
  bad: 'bg-destructive',
  flat: 'bg-muted-foreground/45',
  none: 'bg-muted-foreground/20',
};

/**
 * The replay clock, in days: t runs 0 → days, and day i has landed once t ≥ i + 1. `t` lives in
 * a ref and is handed to `paint` every frame; React state (`landed`) only changes when a whole
 * day lands. The clock stops for HOLD_MS when a day carrying an optimizer action lands;
 * `holdDay` names that day while the stop lasts. Resuming after a pause mid-stop moves on.
 */
function useReplayClock(
  days: number,
  actionDays: number[],
  startAtEnd: boolean,
  paint: RefObject<(t: number) => void>,
) {
  const tRef = useRef(startAtEnd ? days : 0);
  const [landed, setLanded] = useState(Math.floor(tRef.current));
  const [playing, setPlaying] = useState(!startAtEnd);
  const [holdDay, setHoldDay] = useState<number | null>(null);

  const moveTo = useCallback(
    (t: number) => {
      tRef.current = t;
      setLanded(Math.floor(t));
      paint.current(t);
    },
    [paint],
  );

  useEffect(() => {
    if (!playing) return;
    setHoldDay(null);
    let frame = 0;
    let last = performance.now();
    let holdLeft = 0;
    const tick = (now: number) => {
      const dt = now - last;
      last = now;
      if (holdLeft > 0) {
        holdLeft -= dt;
        if (holdLeft <= 0) setHoldDay(null);
      } else {
        const from = tRef.current;
        let next = Math.min(days, from + dt / MS_PER_DAY);
        const crossed = actionDays.find((day) => from < day + 1 && next >= day + 1);
        if (crossed != null) {
          next = crossed + 1;
          holdLeft = HOLD_MS;
          setHoldDay(crossed);
        }
        moveTo(next);
        if (next >= days && holdLeft <= 0) {
          setPlaying(false);
          return;
        }
      }
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [playing, days, actionDays, moveTo]);

  const done = landed >= days && holdDay == null;
  return {
    tRef,
    landed,
    playing,
    holdDay,
    done,
    toggle: () => {
      if (done) moveTo(0);
      setPlaying((value) => !value || done);
    },
    restart: () => {
      setHoldDay(null);
      moveTo(0);
      setPlaying(true);
    },
    /** Jump to a landed-day count (0…days): pauses and closes any open stop. */
    seek: (dayCount: number) => {
      setPlaying(false);
      setHoldDay(null);
      moveTo(Math.max(0, Math.min(days, dayCount)));
    },
  };
}

type AdReplayProps = {
  trend: AdDailyTrend;
  actions: ReplayAction[];
  /** True when the optimizer action feed could not be read: the replay plays without stops. */
  actionsUnavailable?: boolean;
  adName: string;
  adsetName?: string | null;
  currency: string | null;
};

export function AdReplay({
  trend,
  actions,
  actionsUnavailable = false,
  adName,
  adsetName,
  currency,
}: AdReplayProps) {
  const uiLocale = useLocale();
  const uiText = useTranslations('scale');
  const series = trend.series;
  const days = series.length;
  const reduceMotion = useReducedMotion() ?? false;
  const actionDays = useMemo(() => [...new Set(actions.map((a) => a.dayIndex))], [actions]);
  const paintRef = useRef<(t: number) => void>(() => {});
  const clock = useReplayClock(days, actionDays, reduceMotion, paintRef);
  const [primary, setPrimary] = useState<ReplayKpi>(() => defaultPrimaryKpi(series));
  const [hoverDay, setHoverDay] = useState<number | null>(null);
  const dragging = useRef(false);
  const clipId = `ad-replay-clip-${useId().replace(/[^a-zA-Z0-9]/g, '')}`;

  const verdicts = useMemo(
    () => new Map(REPLAY_KPIS.map((kpi) => [kpi.key, judgeKpiDays(series, kpi.key)])),
    [series],
  );

  const landed = clock.landed;
  const currentDay = Math.max(0, landed - 1);
  const replayKpis = REPLAY_KPIS.map((kpi) => ({
    ...kpi,
    label:
      kpi.key === 'spend'
        ? uiText('spend_85f3d55')
        : kpi.key === 'impressions'
          ? uiText('optimizer_metricImpressions')
          : kpi.key === 'purchases'
            ? uiText('optimizer_metricPurchases')
            : kpi.label,
  }));
  const primaryLabel = replayKpis.find((kpi) => kpi.key === primary)?.label ?? primary;
  const primaryValues = useMemo(
    () => series.map((point) => kpiValue(point, primary)),
    [series, primary],
  );
  const primaryPeak = Math.max(0, ...primaryValues.map((v) => v ?? 0));
  const x = useCallback((index: number) => (days > 1 ? (index / (days - 1)) * 100 : 50), [days]);

  // The whole trace is drawn once as a monotone curve with gaps on no-value days; playback
  // only moves a clip rect across it.
  const { linePath, areaPath } = useMemo(() => {
    // The peak sits just under the top edge, so the axis label beside it reads true.
    const yMax = Math.max(0, ...primaryValues.map((v) => v ?? 0)) || 1;
    const points = primaryValues.map((v, i) => [x(i), v == null ? null : 96 - (v / yMax) * 88]);
    const defined = (p: (number | null)[]) => p[1] != null;
    return {
      linePath:
        line<(number | null)[]>()
          .defined(defined)
          .x((p) => p[0] ?? 0)
          .y((p) => p[1] ?? 0)
          .curve(curveMonotoneX)(points) ?? '',
      areaPath:
        area<(number | null)[]>()
          .defined(defined)
          .x((p) => p[0] ?? 0)
          .y0(100)
          .y1((p) => p[1] ?? 0)
          .curve(curveMonotoneX)(points) ?? '',
    };
  }, [primaryValues, x]);

  const clipRef = useRef<SVGRectElement>(null);
  const lineRef = useRef<SVGPathElement>(null);
  const dotRef = useRef<HTMLSpanElement>(null);
  const playheadRef = useRef<HTMLSpanElement>(null);
  const curveLookup = useRef<[number, number][]>([]);

  paintRef.current = (t: number) => {
    const head = Math.max(0, Math.min(days - 1, t - 1));
    const px = t >= days ? 100 : x(head);
    clipRef.current?.setAttribute('width', String(t >= 1 ? px : 0));
    const sweeping = t >= 1 && t < days;
    if (playheadRef.current) {
      playheadRef.current.style.transform = `translateX(${px}%)`;
      playheadRef.current.style.opacity = sweeping ? '1' : '0';
    }
    const dot = dotRef.current;
    if (!dot) return;
    const lookup = curveLookup.current;
    const k = lookup.findIndex(([lx]) => lx >= px);
    const onCurve = sweeping && primaryValues[Math.floor(head)] != null && k >= 0;
    if (onCurve) {
      const [x1, y1] = lookup[k];
      const [x0, y0] = lookup[Math.max(0, k - 1)];
      const py = x1 === x0 ? y1 : y0 + ((y1 - y0) * (px - x0)) / (x1 - x0);
      dot.style.transform = `translate(${px}%, ${py}%)`;
    }
    dot.style.opacity = onCurve ? '1' : '0';
  };

  // Sample the drawn curve once per path so the dot rides the curve, not the chord.
  useLayoutEffect(() => {
    const path = lineRef.current;
    if (!path || !linePath) {
      curveLookup.current = [];
    } else {
      const length = path.getTotalLength();
      curveLookup.current = Array.from({ length: 241 }, (_, i) => {
        const point = path.getPointAtLength((length * i) / 240);
        return [point.x, point.y] as [number, number];
      }).sort((a, b) => a[0] - b[0]);
    }
    paintRef.current(clock.tRef.current);
  }, [linePath, clock.tRef]);

  const primaryVerdicts = verdicts.get(primary) ?? [];
  const badDays = primaryVerdicts.flatMap((v, i) => (v === 'bad' && i < landed ? [i] : []));
  const shownActions = actions.filter((action) => action.dayIndex < landed);
  const held = clock.holdDay == null ? [] : actions.filter((a) => a.dayIndex === clock.holdDay);
  const heldChange = held[0] ? readActionChange(held[0].row, uiText, uiLocale, currency) : null;
  const cardOnLeft = clock.holdDay != null && x(clock.holdDay) > 55;

  const spendSoFar = kpiAggregate(series, 'spend', currentDay);
  const roasSoFar = kpiAggregate(series, 'roas', currentDay);
  const title = uiText('replayState', {
    state: heldChange ? 'acted' : clock.done ? 'done' : clock.playing ? 'playing' : 'paused',
  });

  const dayAtPointer = (event: PointerEvent<HTMLDivElement>) => {
    const box = event.currentTarget.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, (event.clientX - box.left) / box.width));
    return Math.round(ratio * (days - 1));
  };
  const onPointerDown = (event: PointerEvent<HTMLDivElement>) => {
    event.currentTarget.setPointerCapture(event.pointerId);
    dragging.current = true;
    clock.seek(dayAtPointer(event) + 1);
  };
  const onPointerMove = (event: PointerEvent<HTMLDivElement>) => {
    const day = dayAtPointer(event);
    if (dragging.current) clock.seek(day + 1);
    setHoverDay(day);
  };
  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const step: Record<string, number> = {
      ArrowRight: landed + 1,
      ArrowUp: landed + 1,
      ArrowLeft: landed - 1,
      ArrowDown: landed - 1,
      Home: 0,
      End: days,
    };
    if (event.key in step) {
      event.preventDefault();
      clock.seek(step[event.key]);
    } else if (event.key === ' ' || event.key === 'Enter') {
      event.preventDefault();
      clock.toggle();
    }
  };

  const hoverValue = hoverDay == null ? null : primaryValues[hoverDay];
  const valueText =
    landed >= 1
      ? `${formatDay(series[currentDay]?.date, uiLocale)}, ${primaryLabel} ${formatKpi(primary, primaryValues[currentDay], currency, uiLocale)}`
      : uiText('replayBeforeFirstDay');

  return (
    <div className="space-y-5">
      <header className="flex items-center gap-3">
        <div className="grid size-9 shrink-0 place-items-center rounded-lg bg-muted">
          {heldChange ? (
            <Wrench aria-hidden className="size-4 text-muted-foreground" />
          ) : clock.done ? (
            <Check aria-hidden className="size-4 text-[var(--success)]" />
          ) : (
            <span aria-hidden className="flex gap-0.5">
              {[0, 1, 2].map((dot) => (
                <span
                  className={cn(
                    'size-1 rounded-full bg-muted-foreground',
                    clock.playing && 'motion-safe:animate-pulse',
                  )}
                  key={dot}
                  style={{ animationDelay: `${dot * 200}ms` }}
                />
              ))}
            </span>
          )}
        </div>
        <div className="grid min-w-0 flex-1 grid-cols-[minmax(0,1fr)_auto] gap-x-4">
          <p aria-live="polite" className="font-medium">
            {title}
          </p>
          <p className="text-right font-medium tabular-nums">
            {landed >= 1 ? formatDay(series[currentDay]?.date, uiLocale) : '—'}
          </p>
          <p className="truncate text-muted-foreground text-sm">
            {adName}
            {adsetName ? ` · ${adsetName}` : ''}
          </p>
          <p className="text-right text-muted-foreground text-sm tabular-nums">
            {uiText.rich('sentence_b9d86246a1f8', {
              v0: () => (
                <span
                  {...figureProps('replay.spend-so-far', landed >= 1 ? spendSoFar : null, currency)}
                >
                  {formatKpi('spend', landed >= 1 ? spendSoFar : 0, currency, uiLocale)}
                </span>
              ),
              v1: formatKpi('roas', landed >= 1 ? roasSoFar : null, currency, uiLocale),
            })}
          </p>
        </div>
      </header>

      <div className="grid grid-cols-[6.5rem_minmax(0,1fr)_7rem] gap-x-3 gap-y-2">
        <div className="col-span-3 flex justify-between gap-3 text-muted-foreground text-xs">
          <span>{uiText.rich('sentence_a52e366f5703', { v0: primaryLabel })}</span>
          <span className="font-mono tabular-nums">
            {hoverDay != null && !dragging.current
              ? `${formatDay(series[hoverDay]?.date, uiLocale)} · ${formatKpi(primary, hoverValue, currency, uiLocale)}`
              : clock.done
                ? uiText('template_5d5fb10b0a80', {
                    v0: formatKpi(primary, kpiAggregate(series, primary), currency, uiLocale),
                    v1: days,
                  })
                : landed >= 1
                  ? formatKpi(primary, primaryValues[currentDay], currency, uiLocale)
                  : '—'}
          </span>
        </div>
        <div
          aria-hidden
          className="flex h-24 flex-col justify-between py-0.5 font-mono text-[11px] text-muted-foreground tabular-nums"
        >
          <span>{formatKpi(primary, primaryPeak, currency, uiLocale)}</span>
          <span>0</span>
        </div>
        <div
          aria-label={uiText('replay_day_465b208')}
          aria-valuemax={days}
          aria-valuemin={0}
          aria-valuenow={landed}
          aria-valuetext={valueText}
          className="relative h-24 cursor-ew-resize touch-none select-none overflow-hidden rounded-md bg-muted/50 outline-none focus-visible:ring-2 focus-visible:ring-ring"
          onKeyDown={onKeyDown}
          onPointerCancel={() => {
            dragging.current = false;
          }}
          onPointerDown={onPointerDown}
          onPointerLeave={() => setHoverDay(null)}
          onPointerMove={onPointerMove}
          onPointerUp={() => {
            dragging.current = false;
          }}
          role="slider"
          tabIndex={0}
        >
          <svg
            aria-hidden="true"
            className="absolute inset-0 size-full"
            preserveAspectRatio="none"
            viewBox="0 0 100 100"
          >
            <defs>
              <clipPath id={clipId}>
                <rect height={100} ref={clipRef} width={0} x={0} y={0} />
              </clipPath>
            </defs>
            <g clipPath={`url(#${clipId})`}>
              <path d={areaPath} fill="var(--foreground)" fillOpacity={0.07} />
              <path
                d={linePath}
                fill="none"
                ref={lineRef}
                stroke="var(--foreground)"
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={1.75}
                vectorEffect="non-scaling-stroke"
              />
            </g>
          </svg>

          {badDays.map((day) => (
            <motion.span
              animate={{ opacity: 1 }}
              aria-hidden
              className="absolute inset-y-0 w-px bg-destructive/70"
              initial={{ opacity: 0 }}
              key={`bad-${day}`}
              style={{ left: `${x(day)}%` }}
              transition={{ duration: 0.15, ease: EASE_ENTRANCE }}
            >
              <span className="-translate-x-1/2 absolute top-1 left-1/2 size-1 rounded-[1px] bg-destructive" />
            </motion.span>
          ))}
          {shownActions.map((action) => (
            <motion.span
              animate={{ scaleY: 1 }}
              aria-hidden
              className="absolute inset-y-0 origin-top border-foreground/55 border-l border-dashed"
              initial={{ scaleY: reduceMotion ? 1 : 0 }}
              key={`act-${action.row.id}`}
              style={{ left: `${x(action.dayIndex)}%` }}
              title={readActionChange(action.row, uiText).label}
              transition={{ duration: 0.3, ease: EASE_STANDARD }}
            />
          ))}

          {/* Full-size layers: translating a layer by N% of its own size puts its corner at
              N% of the chart, so the sweep is pure transform — no layout per frame. */}
          <span
            aria-hidden
            className="pointer-events-none absolute inset-0 opacity-0"
            ref={playheadRef}
          >
            <span className="absolute inset-y-0 left-0 w-px bg-foreground/15" />
          </span>
          <span aria-hidden className="pointer-events-none absolute inset-0 opacity-0" ref={dotRef}>
            <span className="-mt-[3px] -ml-[3px] absolute top-0 left-0 size-1.5 rounded-full bg-foreground" />
          </span>
          {hoverDay != null ? (
            <span
              aria-hidden
              className="pointer-events-none absolute inset-y-0 w-px bg-foreground/30"
              style={{ left: `${x(hoverDay)}%` }}
            />
          ) : null}

          <AnimatePresence>
            {heldChange && held[0] && clock.holdDay != null ? (
              <motion.div
                animate={{ opacity: 1, y: 0 }}
                className="pointer-events-none absolute top-2 max-w-[60%] rounded-lg bg-popover px-3 py-2 text-popover-foreground text-xs shadow-md"
                exit={{ opacity: 0, transition: { duration: 0.11, ease: EASE_EXIT } }}
                initial={{ opacity: 0, y: reduceMotion ? 0 : 4 }}
                key={held[0].row.id}
                style={
                  cardOnLeft
                    ? { right: `calc(${100 - x(clock.holdDay)}% + 8px)` }
                    : { left: `calc(${x(clock.holdDay)}% + 8px)` }
                }
                transition={{ duration: 0.15, ease: EASE_ENTRANCE }}
              >
                <p className="flex items-center gap-1.5 truncate font-medium">
                  <Wrench aria-hidden className="size-3 shrink-0" />
                  {heldChange.sentence ?? heldChange.label}
                </p>
                {heldChange.sentence ? null : (
                  <p className="mt-1 truncate font-mono text-muted-foreground tabular-nums">
                    {printChangeValue(heldChange, heldChange.before, currency, uiLocale)} →{' '}
                    <span className="text-foreground">
                      {printChangeValue(heldChange, heldChange.after, currency, uiLocale)}
                    </span>
                  </p>
                )}
                <p className="mt-0.5 truncate text-muted-foreground">
                  {actorLabel(held[0].row, uiText)}
                  {held.length > 1 ? uiText('template_091c554e1518', { v0: held.length - 1 }) : ''}
                </p>
              </motion.div>
            ) : null}
          </AnimatePresence>
        </div>
        <div className="col-span-2 col-start-2 flex justify-between gap-3 text-muted-foreground text-xs tabular-nums">
          <span>
            {uiText.rich('sentence_2e80def3300c', {
              v0: landed,
              v1: days,
              v2: formatDay(series[0]?.date, uiLocale),
              v3: formatDay(series.at(-1)?.date, uiLocale),
            })}
          </span>
          {actionsUnavailable ? (
            <span className="flex items-center gap-1 text-right">
              <CircleAlert aria-hidden className="size-3 shrink-0" />
              {uiText('optimizer_changes_could_not_load_showing_perf_6e76505')}
            </span>
          ) : (
            <span>{uiText.rich('sentence_cdd304a7d0d1', { count: actions.length })}</span>
          )}
        </div>
      </div>

      <div className="grid gap-2.5">
        {replayKpis.map((kpi) => {
          const kpiVerdicts = verdicts.get(kpi.key) ?? [];
          const bad = kpiVerdicts.filter((v, i) => v === 'bad' && i < landed).length;
          const good = kpiVerdicts.filter((v, i) => v === 'good' && i < landed).length;
          const value = clock.done
            ? kpiAggregate(series, kpi.key)
            : landed >= 1
              ? kpiValue(series[currentDay], kpi.key)
              : null;
          const badNow = !clock.done && landed >= 1 && kpiVerdicts[currentDay] === 'bad';
          const unit = KPI_UNIT[kpi.key];
          const volume = VOLUME_KPIS.has(kpi.key);
          return (
            <div
              className="grid grid-cols-[6.5rem_minmax(0,1fr)_7rem] items-center gap-3 font-mono text-xs"
              key={kpi.key}
            >
              <button
                aria-pressed={primary === kpi.key}
                className={cn(
                  'truncate rounded-sm text-left outline-none transition-colors duration-150 hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring',
                  primary === kpi.key || badNow ? 'text-foreground' : 'text-muted-foreground',
                )}
                onClick={() => setPrimary(kpi.key)}
                type="button"
              >
                {kpi.label}
              </button>
              <span
                aria-label={
                  volume
                    ? uiText('template_dabba03bd73d', { v0: kpi.label, v1: landed, v2: days })
                    : uiText('template_11d3056e0952', {
                        v0: kpi.label,
                        v1: good,
                        v2: bad,
                        v3: landed,
                      })
                }
                className="flex h-[18px] gap-[3px]"
                data-slot="replay-bars"
                role="img"
              >
                {series.map((point, i) => {
                  const state =
                    i < landed
                      ? (kpiVerdicts[i] ?? 'none')
                      : i === landed && clock.playing
                        ? 'running'
                        : 'pending';
                  return (
                    <span
                      className={cn(
                        'w-[5px] shrink-0 rounded-[1px] motion-safe:transition-colors motion-safe:duration-150',
                        BAR_CLASS[state],
                      )}
                      key={point.date}
                      title={`${formatDay(point.date, uiLocale)} · ${formatKpi(kpi.key, kpiValue(point, kpi.key), currency, uiLocale)}`}
                    />
                  );
                })}
              </span>
              <span className="truncate text-right tabular-nums">
                {clock.done && bad > 0 ? (
                  <span className="mr-1.5 text-destructive">
                    {uiText.rich('sentence_8bed370390d7', { v0: bad })}
                  </span>
                ) : null}
                <span
                  className={badNow ? 'text-destructive' : 'text-muted-foreground'}
                  {...(unit ? figureProps(`replay.${kpi.key}`, value, currency, 'none', unit) : {})}
                >
                  {formatKpi(kpi.key, value, currency, uiLocale)}
                </span>
              </span>
            </div>
          );
        })}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <ul className="flex flex-wrap items-center gap-x-4 gap-y-1 text-muted-foreground text-xs">
          <li className="flex items-center gap-1.5">
            {uiText.rich('sentence_02c5b806af27', {
              v0: () => (
                <span aria-hidden className="h-3 w-1.5 rounded-[1px] bg-[var(--success)]" />
              ),
            })}
          </li>
          <li className="flex items-center gap-1.5">
            {uiText.rich('sentence_3520ce447247', {
              v0: () => <span aria-hidden className="h-3 w-1.5 rounded-[1px] bg-destructive" />,
            })}
          </li>
          <li className="flex items-center gap-1.5">
            {uiText.rich('sentence_1770f6b22fa5', {
              v0: () => (
                <span aria-hidden className="h-3 border-foreground/55 border-l border-dashed" />
              ),
            })}
          </li>
        </ul>
        <div className="flex shrink-0 gap-1">
          <Button
            aria-label={
              clock.playing ? uiText('pause_replay_711930a') : uiText('play_replay_a3894d9')
            }
            onClick={clock.toggle}
            size="icon-sm"
            type="button"
            variant="ghost"
          >
            {clock.playing ? <Pause aria-hidden /> : <Play aria-hidden />}
          </Button>
          <Button
            aria-label={uiText('restart_replay_111b14f')}
            onClick={clock.restart}
            size="icon-sm"
            type="button"
            variant="ghost"
          >
            <RotateCcw aria-hidden />
          </Button>
        </div>
      </div>
    </div>
  );
}

function ReplaySkeleton() {
  return (
    <div aria-hidden className="space-y-5">
      <div className="flex items-center gap-3">
        <div className="size-9 rounded-lg bg-muted/70" />
        <div className="flex-1 space-y-1.5">
          <div className="h-3.5 w-40 rounded bg-muted/70" />
          <div className="h-3 w-64 rounded bg-muted/70" />
        </div>
      </div>
      <div className="h-24 rounded-md bg-muted/70" />
      <div className="space-y-2.5">
        {REPLAY_KPIS.map((kpi) => (
          <div className="h-4 rounded bg-muted/70" key={kpi.key} />
        ))}
      </div>
    </div>
  );
}

type AdReplayPanelProps = {
  brandId: string;
  adsetId: string;
  adsetName?: string | null;
  trends: AdDailyTrend[];
  currency: string | null;
  nameFor: (adId: string) => string;
};

/** The replay as the Creatives panel shows it: a creative picker over the replay itself. */
export function AdReplayPanel({
  brandId,
  adsetId,
  adsetName,
  trends,
  currency,
  nameFor,
}: AdReplayPanelProps) {
  const uiText = useTranslations('scale');
  const playable = useMemo(
    () =>
      trends
        .filter((trend) => trend.series.length >= 2)
        .sort(
          (a, b) => (kpiAggregate(b.series, 'spend') ?? 0) - (kpiAggregate(a.series, 'spend') ?? 0),
        ),
    [trends],
  );
  const [adId, setAdId] = useState(() => playable[0]?.ad_id ?? null);
  const trend = playable.find((candidate) => candidate.ad_id === adId) ?? playable[0];
  const actionsQuery = useOptimizerActions(brandId, 30);
  // The feed pages at 50 rows; a replay needs the whole 30-day window or it silently drops stops.
  const { hasNextPage, isFetchingNextPage, isFetchNextPageError, fetchNextPage } = actionsQuery;
  useEffect(() => {
    if (hasNextPage && !isFetchingNextPage && !isFetchNextPageError) void fetchNextPage();
  }, [hasNextPage, isFetchingNextPage, isFetchNextPageError, fetchNextPage]);
  const actions = useMemo(
    () =>
      trend ? placeReplayActions(trend.series, actionsQuery.data, [trend.ad_id, adsetId]) : [],
    [trend, actionsQuery.data, adsetId],
  );
  const waiting = actionsQuery.isLoading || (hasNextPage && !isFetchNextPageError);

  if (!trend) {
    return (
      <p className="text-muted-foreground text-sm">
        {uiText('the_replay_needs_a_creative_with_at_least_two_4e03e32')}
      </p>
    );
  }
  return (
    <section aria-label={uiText('ad_replay_4ca4f0f')} className="space-y-4" data-slot="ad-replay">
      {playable.length > 1 ? (
        <div className="flex flex-wrap gap-1.5">
          {playable.map((candidate) => (
            <button
              aria-pressed={candidate.ad_id === trend.ad_id}
              className={cn(
                'max-w-[160px] truncate rounded-full border px-2 py-1 text-xs outline-none transition-colors duration-150 focus-visible:ring-2 focus-visible:ring-ring',
                candidate.ad_id === trend.ad_id
                  ? 'border-border bg-card text-foreground'
                  : 'border-border/60 border-dashed text-muted-foreground hover:text-foreground',
              )}
              key={candidate.ad_id}
              onClick={() => setAdId(candidate.ad_id)}
              type="button"
            >
              {nameFor(candidate.ad_id)}
            </button>
          ))}
        </div>
      ) : null}
      {/* Wait for the action feed so the replay does not restart when it lands. */}
      {waiting ? (
        <ReplaySkeleton />
      ) : (
        <AdReplay
          actions={actions}
          actionsUnavailable={actionsQuery.isError || isFetchNextPageError}
          adName={nameFor(trend.ad_id)}
          adsetName={adsetName}
          currency={currency}
          key={trend.ad_id}
          trend={trend}
        />
      )}
    </section>
  );
}
