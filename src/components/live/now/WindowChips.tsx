'use client';

// The window a module reads, switchable in place: 7, 14 or 30 days, and 3 where the read really
// covers any span of days (N complete days ending yesterday; the entry says which, liveEntryWindows). The same question with another window is the same module, never a second one: a chip
// re-reads this module for its window (`liveWindowSwitchOp`, the person's own op, so it never
// counts as the latest question). Only modules whose catalog entry takes `range` draw the chips.

import {
  LIVE_CATALOG,
  LIVE_MONTH_WINDOWS,
  LIVE_SWITCHABLE_RANGES,
  type LiveModule,
  type LiveMonthWindow,
  type LiveSwitchableRange,
  liveEntryReadsMonths,
  liveEntryWindows,
  liveMonthDates,
  liveMonthSwitchOp,
  liveWindowSwitchOp,
} from '@continuum/contracts';
import { useLocale } from 'next-intl';
import { useToastContext } from '@/components/ui/ToastProvider';
import { useLiveOp } from '@/lib/live/api';
import { cn } from '@/lib/utils';
import { useLiveContext } from '../shell/LiveContext';

const DAYS: Record<LiveSwitchableRange, number> = {
  last_3d: 3,
  last_7d: 7,
  last_14d: 14,
  last_30d: 30,
};

const COPY = {
  es: {
    group: 'Ventana de días',
    chip: (days: number) => `Últimos ${days} días`,
    month: { this_month: 'Este mes', last_month: 'Mes pasado' },
    monthShort: { this_month: 'Mes', last_month: 'Mes ant.' },
    failed: 'No pude cambiar la ventana. Intenta de nuevo.',
  },
  en: {
    group: 'Window of days',
    chip: (days: number) => `Last ${days} days`,
    month: { this_month: 'This month', last_month: 'Last month' },
    monthShort: { this_month: 'Month', last_month: 'Last mo.' },
    failed: 'Could not switch the window. Try again.',
  },
} as const;

const MONTHS = new Set(
  LIVE_CATALOG.filter((entry) => liveEntryReadsMonths(entry)).map((entry) => entry.type),
);

/** The reader's calendar day, as an ISO date. */
function todayIso(now = new Date()): string {
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

/** The month windows this module offers today, with their days; none when it reads no dates. */
export function monthsOf(
  module: Pick<LiveModule, 'type'>,
  today = todayIso(),
): Array<{ window: LiveMonthWindow; since: string; until: string }> {
  if (!MONTHS.has(module.type)) return [];
  return LIVE_MONTH_WINDOWS.flatMap((window) => {
    const dates = liveMonthDates(window, today);
    return dates ? [{ window, ...dates }] : [];
  });
}

const WINDOWS = new Map(
  LIVE_CATALOG.map((entry) => [entry.type, liveEntryWindows(entry)] as const).filter(
    ([, windows]) => windows.length > 0,
  ),
);

/** The windows a person can switch this module to; empty when it is not read over a window. */
export function windowsOf(module: Pick<LiveModule, 'type'>): readonly LiveSwitchableRange[] {
  return WINDOWS.get(module.type) ?? [];
}

/** True when a person can switch this module's window. */
export function switchesWindow(module: Pick<LiveModule, 'type'>): boolean {
  return windowsOf(module).length > 0;
}

/** The switchable window the module reads now, if it is one of the chips. */
export function currentWindow(
  module: Pick<LiveModule, 'params' | 'spec'>,
): LiveSwitchableRange | null {
  const range = module.params.range ?? module.spec.range;
  return (LIVE_SWITCHABLE_RANGES as readonly string[]).includes(range ?? '')
    ? (range as LiveSwitchableRange)
    : null;
}

export function WindowChips({
  module,
  disabled = false,
  className,
}: {
  module: LiveModule;
  disabled?: boolean;
  className?: string;
}) {
  const { brandId, canvasId } = useLiveContext();
  const copy = COPY[useLocale().startsWith('es') ? 'es' : 'en'];
  const toast = useToastContext();
  const op = useLiveOp(brandId);
  if (!switchesWindow(module)) return null;
  const current = currentWindow(module);
  const busy = op.isPending || module.envelope.status === 'pending';
  return (
    // biome-ignore lint/a11y/useSemanticElements: a segmented control of toggle buttons; a fieldset would draw a legend and a border the card has no room for
    <div
      aria-label={copy.group}
      className={cn(
        'inline-flex shrink-0 items-center rounded-full border border-border/70 bg-muted/40 p-0.5',
        className,
      )}
      data-testid="live-window-chips"
      role="group"
    >
      {windowsOf(module).map((range) => {
        const on = range === current;
        return (
          <button
            aria-label={copy.chip(DAYS[range])}
            aria-pressed={on}
            className={cn(
              // On a touch screen a chip is a finger's size (32px tall), not a mouse's.
              'rounded-full px-1.5 py-px font-mono text-[10.5px] tabular-nums leading-4 transition-colors focus-visible:outline-2 focus-visible:outline-primary disabled:opacity-50 [@media(pointer:coarse)]:min-h-8 [@media(pointer:coarse)]:min-w-9 [@media(pointer:coarse)]:px-2.5 [@media(pointer:coarse)]:text-xs',
              on
                ? 'bg-primary text-primary-foreground'
                : 'text-muted-foreground hover:bg-background hover:text-foreground',
            )}
            data-range={range}
            data-testid="live-window-chip"
            disabled={disabled || busy || on}
            key={range}
            onClick={() =>
              op.mutate(
                { canvasId, op: liveWindowSwitchOp(module.id, range) },
                { onError: () => toast?.show({ title: copy.failed, variant: 'error' }) },
              )
            }
            title={copy.chip(DAYS[range])}
            type="button"
          >
            {`${DAYS[range]}d`}
          </button>
        );
      })}
      {monthsOf(module).map((month) => {
        const on = module.params.since === month.since && module.params.until === month.until;
        return (
          <button
            aria-label={copy.month[month.window]}
            aria-pressed={on}
            className={cn(
              'rounded-full px-1.5 py-px text-[10.5px] leading-4 transition-colors focus-visible:outline-2 focus-visible:outline-primary disabled:opacity-50 [@media(pointer:coarse)]:min-h-8 [@media(pointer:coarse)]:px-2.5 [@media(pointer:coarse)]:text-xs',
              on
                ? 'bg-primary text-primary-foreground'
                : 'text-muted-foreground hover:bg-background hover:text-foreground',
            )}
            data-month={month.window}
            data-testid="live-window-chip"
            disabled={disabled || busy || on}
            key={month.window}
            onClick={() =>
              op.mutate(
                { canvasId, op: liveMonthSwitchOp(module.id, month) },
                { onError: () => toast?.show({ title: copy.failed, variant: 'error' }) },
              )
            }
            title={`${copy.month[month.window]} · ${month.since} – ${month.until}`}
            type="button"
          >
            {copy.monthShort[month.window]}
          </button>
        );
      })}
    </div>
  );
}
