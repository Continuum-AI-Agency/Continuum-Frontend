'use client';

import { Slider as SliderPrimitive } from '@base-ui/react/slider';
import { useLocale, useTranslations } from 'next-intl';
import type { UiLocale } from '@/i18n/config';
import { formatCurrency } from '@/lib/money/display';
import { cn } from '@/lib/utils';
import {
  type BudgetChannel,
  budgetTotals,
  FULL_SEGMENTS,
  NEAR_SEGMENT,
  rebalance,
  SEGMENTS,
} from './budget-mixer-model';

export type { BudgetChannel } from './budget-mixer-model';
export { rebalance } from './budget-mixer-model';

type BudgetMixerProps = {
  channels: BudgetChannel[];
  /** The fixed sum the channels share; their allocations should add up to it. */
  total: number;
  /** ISO code of the account's currency; an unknown one prints bare figures. */
  currency?: string | null;
  onChange: (channels: BudgetChannel[]) => void;
  /** Fader resolution, in currency units. */
  step?: number;
  disabled?: boolean;
  className?: string;
};

const QUARTERS = [0, 25, 50, 75, 100];

/**
 * A budget as a mixing desk: one fader per channel over one fixed total, so raising one lowers
 * the others in proportion. With `spent` on a channel, an LED meter shows spend against its
 * allocation (warning from 80%, red past it) and the desk totals Spent / Left / Over.
 */
export function BudgetMixer({
  channels,
  total,
  currency,
  onChange,
  step = 1,
  disabled,
  className,
}: BudgetMixerProps) {
  const uiText = useTranslations('common');
  const locale = useLocale() as UiLocale;
  const money = (v: number) => formatCurrency(v, currency, locale);
  const totals = budgetTotals(channels, total);
  const lockedTotal = channels.reduce((s, c) => (c.locked ? s + c.allocation : s), 0);
  // One scale for every fader so the caps compare: the most any unlocked channel can hold.
  const scaleMax = Math.max(total - lockedTotal, ...channels.map((c) => c.allocation), step);
  const colorOf = (i: number) => channels[i].color ?? `var(--chart-${(i % 5) + 1})`;

  return (
    <div
      data-slot="budget-mixer"
      className={cn(
        'rounded-3xl border bg-card p-5 text-card-foreground shadow-sm sm:p-6',
        className,
      )}
    >
      <div className="flex items-end justify-between gap-4">
        <div className="flex h-2.5 flex-1 gap-[3px]" aria-hidden="true">
          {channels.map((c, i) => (
            <i
              key={c.id}
              className="block h-full basis-0 rounded-[3px] transition-[flex-grow] duration-150"
              style={{ flexGrow: c.allocation, background: colorOf(i) }}
            />
          ))}
        </div>
        <div className="text-right">
          <div className={CAPTION}>{uiText('fixed_total_6f591fd')}</div>
          <div className="mt-1 font-mono text-2xl tracking-tight tabular-nums">{money(total)}</div>
        </div>
      </div>

      <div className="mt-6 flex overflow-x-auto pb-1">
        {channels.map((c, i) => (
          <Strip
            key={c.id}
            channel={c}
            color={colorOf(i)}
            scaleMax={scaleMax}
            step={step}
            disabled={disabled || c.locked}
            share={uiText('percent_of_total_5892fce', {
              percent: total > 0 ? Math.round((c.allocation / total) * 100) : 0,
            })}
            fixedLabel={uiText('fixed_1246fc9')}
            spentLabel={uiText('spent_679652f')}
            money={money}
            onValueChange={(v) => onChange(rebalance(channels, c.id, v, step))}
          />
        ))}
      </div>

      {totals.tracksSpend && (
        <dl className="mt-5 grid grid-cols-3 border-t">
          {(
            [
              ['spent_679652f', money(totals.spent), false],
              ['left_58eb903', money(totals.left), false],
              ['over_357222b', totals.over > 0 ? money(totals.over) : '—', totals.over > 0],
            ] as const
          ).map(([key, value, isOver]) => (
            <div key={key} className="px-4 pt-4 not-first:border-l">
              <dt className={CAPTION}>{uiText(key)}</dt>
              <dd
                className={cn(
                  'mt-1 font-mono text-base tabular-nums',
                  isOver && 'text-destructive',
                )}
              >
                {value}
              </dd>
            </div>
          ))}
        </dl>
      )}
    </div>
  );
}

const CAPTION = 'font-mono text-[11px] tracking-[0.16em] uppercase text-muted-foreground';

type StripProps = {
  channel: BudgetChannel;
  color: string;
  scaleMax: number;
  step: number;
  disabled?: boolean;
  share: string;
  fixedLabel: string;
  spentLabel: string;
  money: (v: number) => string;
  onValueChange: (value: number) => void;
};

function Strip({
  channel,
  color,
  scaleMax,
  step,
  disabled,
  share,
  fixedLabel,
  spentLabel,
  money,
  onValueChange,
}: StripProps) {
  const tracksSpend = channel.spent !== undefined;
  const spent = channel.spent ?? 0;
  const lit =
    channel.allocation > 0
      ? (spent / channel.allocation) * FULL_SEGMENTS
      : spent > 0
        ? SEGMENTS
        : 0;
  const over = spent - channel.allocation;

  return (
    <div className="relative min-w-32 flex-1 px-3 not-first:border-l">
      <div className={cn(CAPTION, 'flex items-center gap-2 tracking-[0.08em]')}>
        <i className="size-1.5 shrink-0 rounded-[2px]" style={{ background: color }} />
        <span className="truncate" title={channel.name}>
          {channel.name}
        </span>
      </div>
      <div className={cn(CAPTION, 'mt-1 h-4 text-[10px]')}>{channel.locked && fixedLabel}</div>

      {/* The track runs 16px in from each end so the cap's centre can reach 0 and the top */}
      <div className="relative mt-3 h-64">
        <div className="absolute inset-y-4 left-0 w-3" aria-hidden="true">
          {QUARTERS.map((q) => (
            <i
              key={q}
              className={cn(
                'absolute right-0 h-px bg-foreground/15',
                q % 50 === 0 ? 'w-3' : 'w-1.5',
              )}
              style={{ bottom: `${q}%` }}
            />
          ))}
        </div>

        <SliderPrimitive.Root
          orientation="vertical"
          value={channel.allocation}
          min={0}
          max={scaleMax}
          step={step}
          disabled={disabled}
          thumbAlignment="center"
          onValueChange={(v) => onValueChange(v as number)}
          className="absolute inset-y-0 left-3 w-14"
        >
          <SliderPrimitive.Control className="relative flex h-full w-full touch-none flex-col items-center py-4 select-none data-disabled:cursor-not-allowed">
            <SliderPrimitive.Track className="relative h-full w-1.5 rounded-full bg-foreground/10 shadow-[inset_0_1px_2px_rgb(0_0_0/0.45)]">
              <SliderPrimitive.Indicator className="w-full rounded-full bg-linear-to-t from-foreground/5 to-foreground/35" />
              <SliderPrimitive.Thumb
                getAriaLabel={() => channel.name}
                getAriaValueText={() => `${money(channel.allocation)}, ${share}`}
                className={cn(
                  'h-8 w-14 rounded-[9px] outline-none select-none',
                  'bg-[linear-gradient(180deg,#f4f4f6_0%,#d3d3d7_48%,#a9a9ae_52%,#c9c9cd_100%)]',
                  'shadow-[0_8px_14px_rgb(0_0_0/0.35),0_2px_4px_rgb(0_0_0/0.3),inset_0_1px_0_#fff,inset_0_-1px_0_rgb(0_0_0/0.25)]',
                  "before:absolute before:inset-x-2 before:top-[15px] before:h-0.5 before:rounded-full before:bg-[#1a1a1c] before:content-['']",
                  'focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-card',
                  'data-dragging:ring-1 data-dragging:ring-foreground/50 data-dragging:ring-offset-4 data-dragging:ring-offset-card',
                  'data-disabled:opacity-70',
                )}
              />
            </SliderPrimitive.Track>
          </SliderPrimitive.Control>
        </SliderPrimitive.Root>

        {tracksSpend && (
          <Meter
            lit={lit}
            warns={!channel.locked}
            overLabel={over > 0 ? `−${money(over)}` : null}
          />
        )}
      </div>

      <div className="mt-3 font-mono text-base tracking-tight tabular-nums">
        {money(channel.allocation)}
      </div>
      <div className={cn(CAPTION, 'mt-1 whitespace-nowrap')}>{share}</div>
      {tracksSpend && (
        <div className="mt-2 font-mono text-[11px] whitespace-nowrap text-muted-foreground">
          {`${spentLabel} `}
          <b className="font-normal text-foreground/85 tabular-nums">{money(spent)}</b>
        </div>
      )}
    </div>
  );
}

/** 30 LEDs, bottom up: 24 lit means exactly the allocation is spent (the mark), the rest is overspend. */
function Meter({
  lit,
  warns,
  overLabel,
}: {
  lit: number;
  warns: boolean;
  overLabel: string | null;
}) {
  return (
    <div className="absolute inset-y-4 right-0 w-2" aria-hidden="true">
      <div className="flex h-full flex-col-reverse gap-[2px]">
        {Array.from({ length: SEGMENTS }, (_, k) => {
          const a = Math.min(Math.max(lit - k, 0), 1);
          const zone = !warns || k < NEAR_SEGMENT ? 'fine' : k < FULL_SEGMENTS ? 'near' : 'over';
          return (
            // biome-ignore lint/suspicious/noArrayIndexKey: fixed-length LED column; a segment is its position
            <i key={k} className="relative flex-1 rounded-[2px] bg-foreground/[0.06]">
              {a > 0.001 && (
                <i
                  className={cn(
                    'absolute inset-0 rounded-[2px]',
                    LED[zone],
                    a > 0.5 && zone !== 'fine' && GLOW[zone],
                  )}
                  style={{ opacity: 0.07 + 0.93 * a }}
                />
              )}
            </i>
          );
        })}
      </div>
      <i
        className="absolute -left-1.5 h-px w-5 bg-foreground/35"
        style={{ bottom: `${(FULL_SEGMENTS / SEGMENTS) * 100}%` }}
      />
      {overLabel && (
        <span
          className="absolute right-0 translate-x-1/4 rounded-md bg-destructive/15 px-1.5 py-0.5 font-mono text-[10px] whitespace-nowrap text-foreground ring-1 ring-destructive/55 ring-inset"
          style={{ bottom: `calc(${(Math.min(lit, SEGMENTS) / SEGMENTS) * 100}% + 10px)` }}
        >
          {overLabel}
        </span>
      )}
    </div>
  );
}

const LED = { fine: 'bg-foreground/80', near: 'bg-warning', over: 'bg-destructive' } as const;
const GLOW = {
  near: 'shadow-[0_0_8px_var(--warning)]',
  over: 'shadow-[0_0_8px_var(--destructive)]',
} as const;
