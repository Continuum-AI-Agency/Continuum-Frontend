'use client';

// The small pieces every archetype draws with: a figure (value + unit, or "not measured"), its
// delta, a tone badge, an entity, an action, a "N more" line, a sparkline, and the root that makes
// a renderer a size container. Text always wears text tokens; tone colours only mark (a dot, a
// bar, a badge border), and every tone ships with words, never colour alone.

import type {
  LiveAction,
  LiveBadge,
  LiveDelta,
  LiveEntity,
  LiveFigure,
  LiveModule,
  LiveTone,
} from '@continuum/contracts';
import Link from 'next/link';
import { useLocale } from 'next-intl';
import type { ReactNode } from 'react';
import { ArrowDown, ArrowRight, ArrowUp, Minus, SquareArrowOutUpRight } from '@/components/icons';
import { Badge } from '@/components/ui/badge';
import { Button, buttonVariants } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { LiveEmpty } from '../states/LiveStates';
import { useArchetypeAction, useHasActionHandler } from './actions';
import { useArchetypeCopy, useArchetypeLocale } from './copy';
import { entityLevelWord, levelLocaleOf } from './entityLevel';
import { deltaTone, figureAttributes, formatDelta, formatFigureValue } from './format';
import { livePaletteClass } from './palette';
import type { ArchetypeSize } from './types';

export const TONE_TEXT: Record<LiveTone, string> = {
  neutral: 'text-muted-foreground',
  good: 'text-success-ink',
  warning: 'text-[var(--live-warn-ink)]',
  bad: 'text-destructive-ink',
  info: 'text-[var(--live-info-ink)]',
};

export const TONE_FILL: Record<LiveTone, string> = {
  neutral: 'bg-muted-foreground/45',
  good: 'bg-success',
  warning: 'bg-warning',
  bad: 'bg-destructive',
  info: 'bg-[var(--live-info)]',
};

export const TONE_STROKE: Record<LiveTone, string> = {
  neutral: 'var(--muted-foreground)',
  good: 'var(--success)',
  warning: 'var(--warning)',
  bad: 'var(--destructive)',
  info: 'var(--live-series-1)',
};

const TONE_BADGE = {
  neutral: 'muted',
  good: 'success',
  warning: 'warning',
  bad: 'destructive',
  info: 'teal',
} as const satisfies Record<LiveTone, string>;

/** The categorical slots, in fixed order (archetypes.module.css validates them). */
export const SERIES_COLORS = [
  'var(--live-series-1)',
  'var(--live-series-2)',
  'var(--live-series-3)',
  'var(--live-series-4)',
  'var(--live-series-5)',
] as const;

export function seriesColor(index: number): string {
  return SERIES_COLORS[index % SERIES_COLORS.length] ?? SERIES_COLORS[0];
}

/** The size container every renderer lays itself out against. */
export function ArchetypeRoot({
  archetype,
  size,
  className,
  children,
}: {
  archetype: string;
  size: ArchetypeSize;
  className?: string;
  children: ReactNode;
}) {
  return (
    <div
      className={cn(
        '@container/archetype flex min-w-0 flex-col gap-3 text-sm',
        livePaletteClass,
        className,
      )}
      data-archetype={archetype}
      data-size={size}
    >
      {children}
    </div>
  );
}

const VALUE_SCALE = {
  hero: { S: 'text-3xl', M: 'text-4xl', L: 'text-5xl', XL: 'text-5xl' },
  strip: { S: 'text-lg', M: 'text-xl', L: 'text-2xl', XL: 'text-2xl' },
} as const;

export function figureValueClass(scale: keyof typeof VALUE_SCALE, size: ArchetypeSize): string {
  return VALUE_SCALE[scale][size];
}

/** A figure's value in its unit; "not measured" in words when the value is null. */
export function FigureValue({
  figure,
  compact = false,
  className,
}: {
  figure: LiveFigure;
  compact?: boolean;
  className?: string;
}) {
  const locale = useArchetypeLocale();
  const copy = useArchetypeCopy();
  const measured = figure.value != null;
  return (
    <span
      {...figureAttributes(figure)}
      className={cn(
        'font-semibold tabular-nums tracking-tight',
        !measured && 'text-muted-foreground',
        className,
      )}
      title={measured ? undefined : (figure.note ?? copy.notMeasured)}
    >
      {formatFigureValue(figure, locale, { compact })}
      {measured ? null : <span className="sr-only">{copy.notMeasured}</span>}
    </span>
  );
}

/** "Not measured yet", with the figure's own note when it says why. */
export function NotMeasuredNote({ figure, className }: { figure: LiveFigure; className?: string }) {
  const copy = useArchetypeCopy();
  if (figure.value != null) return null;
  return (
    <LiveEmpty
      className={className}
      data-not-measured=""
      inline
      message={figure.note ?? copy.notMeasured}
    />
  );
}

export function DeltaChip({
  delta,
  figure,
  className,
}: {
  delta: LiveDelta;
  figure: LiveFigure;
  className?: string;
}) {
  const locale = useArchetypeLocale();
  const tone = deltaTone(delta);
  const Icon = delta.direction === 'up' ? ArrowUp : delta.direction === 'down' ? ArrowDown : Minus;
  return (
    <span
      className={cn(
        'inline-flex items-center gap-0.5 font-medium text-xs tabular-nums',
        TONE_TEXT[tone],
        className,
      )}
      data-delta-tone={tone}
      data-testid="live-delta"
    >
      <Icon aria-hidden="true" className="size-3" />
      {formatDelta(delta, figure, locale)}
      {delta.versus ? (
        <span className="ml-1 font-normal text-muted-foreground">{delta.versus}</span>
      ) : null}
    </span>
  );
}

export function ToneBadge({ badge, className }: { badge: LiveBadge; className?: string }) {
  return (
    <Badge className={className} data-tone={badge.tone} variant={TONE_BADGE[badge.tone]}>
      {badge.label}
    </Badge>
  );
}

export function ToneDot({ tone, className }: { tone: LiveTone; className?: string }) {
  return (
    <span
      aria-hidden="true"
      className={cn('inline-block size-2 shrink-0 rounded-full', TONE_FILL[tone], className)}
    />
  );
}

const PLATFORM_LABEL: Record<string, string> = {
  meta: 'Meta',
  facebook: 'Facebook',
  instagram: 'Instagram',
  google: 'Google',
  google_ads: 'Google Ads',
  tiktok: 'TikTok',
  youtube: 'YouTube',
  linkedin: 'LinkedIn',
};

export function platformLabel(platform: string): string {
  return PLATFORM_LABEL[platform.toLowerCase()] ?? platform;
}

/** The thing a row is about: its name, with its platform and level as quiet context. */
export function EntityLabel({
  entity,
  className,
  stacked = false,
}: {
  entity: LiveEntity;
  className?: string;
  /** The name over its context, each line kept inside its box (a table cell, a narrow card):
   *  a long name with no spaces still breaks instead of running into the next column. */
  stacked?: boolean;
}) {
  const level = entityLevelWord(entity.level, levelLocaleOf(useLocale()));
  const context = [entity.platform ? platformLabel(entity.platform) : null, level]
    .filter(Boolean)
    .join(' · ');
  if (stacked) {
    return (
      <span
        className={cn('flex min-w-0 max-w-full flex-col whitespace-normal', className)}
        data-entity-id={entity.id}
        title={entity.name}
      >
        <span className="line-clamp-2 font-medium [overflow-wrap:anywhere]">{entity.name}</span>
        {context ? (
          <span className="truncate text-[11px] text-muted-foreground">{context}</span>
        ) : null}
      </span>
    );
  }
  return (
    <span
      className={cn('inline-flex min-w-0 items-baseline gap-1.5', className)}
      data-entity-id={entity.id}
    >
      <span className="truncate font-medium">{entity.name}</span>
      {context ? <span className="shrink-0 text-muted-foreground text-xs">{context}</span> : null}
    </span>
  );
}

/** One action a renderer offers. An `href` navigates (unless the shell handles actions). */
export function ActionButton({
  module,
  action,
  variant = 'outline',
  className,
}: {
  module: LiveModule;
  action: LiveAction;
  variant?: 'outline' | 'ghost' | 'default' | 'link';
  className?: string;
}) {
  const run = useArchetypeAction(module);
  const handled = useHasActionHandler();
  if (action.kind === 'href' && !handled) {
    const external = /^https?:\/\//.test(action.value);
    return (
      <Link
        className={cn(buttonVariants({ variant, size: 'xs' }), className)}
        data-action-kind={action.kind}
        href={action.value}
        {...(external ? { rel: 'noreferrer', target: '_blank' } : {})}
      >
        {action.label}
        {external ? (
          <SquareArrowOutUpRight aria-hidden="true" />
        ) : (
          <ArrowRight aria-hidden="true" />
        )}
      </Link>
    );
  }
  return (
    <Button
      className={className}
      data-action-kind={action.kind}
      onClick={() => run(action)}
      size="xs"
      type="button"
      variant={variant}
    >
      {action.label}
    </Button>
  );
}

/** "12 more" under a list that shows fewer than it holds. */
export function MoreLine({ count, className }: { count: number; className?: string }) {
  const copy = useArchetypeCopy();
  if (count <= 0) return null;
  return (
    <p className={cn('text-muted-foreground text-xs', className)} data-more={count}>
      {copy.moreItems(count)}
    </p>
  );
}

/**
 * What a read is over (its window, ranking, dimension or basis; see ./readContext). Never a visible
 * caption line on a card: the frame shows it in the title's tooltip, and here it stays for screen
 * readers.
 */
export function ReadContext({ children }: { children: ReactNode }) {
  return (
    <p className="sr-only" data-archetype-context="">
      {children}
    </p>
  );
}

/** A quiet line under the body: the attribution, a legend's key. */
export function Caption({ children, className }: { children: ReactNode; className?: string }) {
  return <p className={cn('text-muted-foreground text-xs leading-snug', className)}>{children}</p>;
}

/** A tiny trend with no axes: the figure beside it carries the number. Null points break it. */
export function Sparkline({
  points,
  className,
  color = 'var(--live-series-1)',
}: {
  points: ReadonlyArray<{ t: string; value: number | null }>;
  className?: string;
  color?: string;
}) {
  const measured = points
    .map((point) => point.value)
    .filter((value): value is number => value != null);
  if (measured.length < 2) return null;
  const min = Math.min(...measured);
  const max = Math.max(...measured);
  const span = max - min || 1;
  const step = points.length > 1 ? 100 / (points.length - 1) : 0;
  const segments: string[] = [];
  let open = false;
  points.forEach((point, index) => {
    if (point.value == null) {
      open = false;
      return;
    }
    const x = (index * step).toFixed(2);
    const y = (28 - ((point.value - min) / span) * 24).toFixed(2);
    segments.push(`${open ? 'L' : 'M'}${x} ${y}`);
    open = true;
  });
  return (
    <svg
      aria-hidden="true"
      className={cn('h-8 w-full overflow-visible', className)}
      data-testid="live-sparkline"
      preserveAspectRatio="none"
      viewBox="0 0 100 30"
    >
      <path
        d={segments.join(' ')}
        fill="none"
        stroke={color}
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth={2}
        vectorEffect="non-scaling-stroke"
      />
    </svg>
  );
}

/** A thin bar against the largest value in its set; nothing when the width cannot be said. */
export function ValueBar({
  percent,
  color = 'var(--live-series-1)',
  className,
}: {
  percent: number | null;
  color?: string;
  className?: string;
}) {
  return (
    <span
      aria-hidden="true"
      className={cn('block h-1.5 w-full overflow-hidden rounded-full bg-muted', className)}
    >
      {percent != null ? (
        <span
          className="block h-full rounded-full"
          data-bar-percent={percent.toFixed(1)}
          style={{ width: `${percent}%`, background: color }}
        />
      ) : null}
    </span>
  );
}
