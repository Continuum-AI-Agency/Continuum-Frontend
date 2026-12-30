'use client';

// The pieces Ahora's own presentations share (approved screens S1, S2, S5, ahora-adaptativo.md):
// a card's head (its title, a count, a quiet line and the slot's menu), the round mark at a row's
// start (a network, an agent, the planner), and the row button in its four looks (a fix, a
// change to apply, a plain one, one to check) plus its paused look. These are Ahora's only: the
// project tabs and the chat keep the module look they have.

import type { ComponentProps, ReactNode } from 'react';
import { Pause, Play, Sparkles, Sprout, Telescope } from '@/components/icons';
import {
  FacebookIcon,
  GoogleIcon,
  InstagramIcon,
  LinkedInIcon,
  MetaIcon,
  TikTokIcon,
  YouTubeIcon,
} from '@/components/shared/icons';
import { cn } from '@/lib/utils';
import { LiveThumbnail } from '../../media/LiveThumbnail';
import type { WaitingMark } from './waitingRows';

/** A card on Ahora's canvas: a hairline, rounded, raised a step from the canvas. */
export const PLACE_CARD =
  'relative min-w-0 rounded-[14px] border border-[var(--live-line)] bg-[var(--live-raised)]';

/** Running text a step smaller than the canvas's (12.5px), muted. */
export const PLACE_QUIET = 'text-[12.5px] leading-[1.4] text-[var(--live-ink-muted)]';

/** A card's title, in px as the approved screens set it (the app's rem is 14.5px). */
export const PLACE_TITLE =
  'font-semibold text-[15px] text-[var(--live-ink)] leading-[22px] tracking-tight';

/** Mono figures, as the approved screens draw them. */
export const PLACE_FIGURE = 'font-mono tabular-nums tracking-tight';

export function PlaceHead({
  title,
  sub,
  dot = true,
  count,
  aside,
  end,
  tools,
  className,
}: {
  title: ReactNode;
  /** What the title is about, quiet beside it («· 7 días»). */
  sub?: ReactNode;
  /** The dot before the sub; a span of hours reads without it («Anoche de 22:00 a 7:00»). */
  dot?: boolean;
  count?: number;
  /** The quiet line at the head's end («un botón por fila · nada cambia sin ti»). */
  aside?: ReactNode;
  /** A chip or a link at the head's end («cierra mañana», «Abrir el planner»). */
  end?: ReactNode;
  /** The slot's menu: shown on hover or focus, always on a touch screen. */
  tools?: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn('flex min-w-0 items-baseline gap-2', className)}>
      <h2 className={cn(PLACE_TITLE, 'min-w-0 truncate')} data-testid="live-canvas-section-label">
        {title}
      </h2>
      {sub ? (
        <span className="min-w-0 truncate text-[12px] text-[var(--live-ink-muted)]">
          {dot ? '· ' : null}
          {sub}
        </span>
      ) : null}
      {count !== undefined ? (
        <span
          className="rounded-md bg-[var(--live-chrome-accent-soft)] px-1.5 py-px font-semibold text-[12px] text-[var(--live-chrome-accent-ink)] tabular-nums"
          data-testid="live-ahora-count"
        >
          {count}
        </span>
      ) : null}
      <span className="flex-1" />
      {aside ? <span className={cn(PLACE_QUIET, 'max-sm:hidden truncate')}>{aside}</span> : null}
      {end}
      {tools ? <PlaceTools>{tools}</PlaceTools> : null}
    </div>
  );
}

/** A short chip at a head's end, amber by default («cierra mañana»). */
export function PlaceChip({
  icon,
  children,
  tone = 'warn',
}: {
  icon?: ReactNode;
  children: ReactNode;
  tone?: 'warn' | 'accent';
}) {
  return (
    <span
      className={cn(
        'inline-flex shrink-0 items-center gap-1 self-center whitespace-nowrap rounded-full px-2 py-px font-semibold text-[11px] [&_svg]:size-[11px]',
        tone === 'warn'
          ? 'bg-[var(--live-chrome-warn-soft)] text-[var(--live-warn-ink)]'
          : 'bg-[var(--live-chrome-accent-soft)] text-[var(--live-chrome-accent-ink)]',
      )}
    >
      {icon}
      {children}
    </span>
  );
}

/** A piece's tile (4:5): its picture, its figure on the corner, a play mark on a video. */
export function PlaceTile({
  src,
  alt,
  badge,
  video,
  className,
  fallback = null,
  children,
}: {
  src: string | null;
  alt: string;
  badge?: string | null;
  video?: boolean;
  className?: string;
  /** What stands in for the picture when there is none or it no longer loads. */
  fallback?: ReactNode;
  /** What the tile says when it has no picture (or over it). */
  children?: ReactNode;
}) {
  return (
    <div
      className={cn(
        'relative aspect-[4/5] w-full overflow-hidden rounded-[10px] bg-[var(--live-sunken)]',
        className,
      )}
    >
      <LiveThumbnail alt={alt} className="size-full object-cover" fallback={fallback} src={src} />
      {children}
      {video ? (
        <span className="absolute top-2 right-2 grid size-[22px] place-items-center rounded-full bg-[rgba(0,0,0,0.45)] text-[white]">
          <Play aria-hidden="true" className="size-2.5 fill-current stroke-none" />
        </span>
      ) : null}
      {badge ? (
        <span className="absolute top-2 left-2 rounded-[5px] bg-[rgba(10,10,25,0.7)] px-1.5 py-px font-bold text-[11px] text-[white] tabular-nums">
          {badge}
        </span>
      ) : null}
    </div>
  );
}

/** A quiet line at a module's foot, its one link at the end («Revisar»). */
export function PlaceFoot({ children, action }: { children: ReactNode; action?: ReactNode }) {
  return (
    <div className="mt-2.5 flex min-w-0 items-center gap-1.5 text-[12.5px] text-[var(--live-ink-muted)]">
      <span className="min-w-0">{children}</span>
      {action ? <span className="ml-auto shrink-0">{action}</span> : null}
    </div>
  );
}

/** The foot's link: primary, bold, a button. */
export function PlaceLink(props: ComponentProps<'button'>) {
  return (
    <button
      className="whitespace-nowrap font-semibold text-[12.5px] text-[var(--live-primary)] hover:underline focus-visible:outline-2 focus-visible:outline-ring"
      type="button"
      {...props}
    />
  );
}

/** The slot's «…»: it floats on the card's corner, seen when the card is hovered or focused. */
export function PlaceTools({ children }: { children: ReactNode }) {
  return (
    <span
      className="-top-3 absolute right-2 z-10 rounded-full bg-[var(--live-raised)] opacity-0 shadow-sm transition-opacity focus-within:opacity-100 group-hover/place:opacity-100 [@media(hover:none)]:opacity-100"
      data-testid="live-ahora-place-tools"
    >
      {children}
    </span>
  );
}

const NETWORK_ICON: Partial<Record<WaitingMark, typeof MetaIcon>> = {
  tiktok: TikTokIcon,
  linkedin: LinkedInIcon,
  facebook: FacebookIcon,
  instagram: InstagramIcon,
  youtube: YouTubeIcon,
  meta: MetaIcon,
  google: GoogleIcon,
};

/** The round mark at a row's start: the network's own tile cut round, its glyph drawn at the
 *  approved screens' size (about half the mark), or the agent's on its colour. */
export function PlaceMark({ mark, className }: { mark: WaitingMark; className?: string }) {
  const Network = NETWORK_ICON[mark];
  const round = cn(
    'inline-grid size-[22px] shrink-0 place-items-center overflow-hidden rounded-full',
    className,
  );
  if (Network)
    return (
      <span aria-hidden="true" className={round} data-mark={mark}>
        <Network className="size-[22px] [&_svg>path]:origin-center [&_svg>path]:scale-[.74] [&_svg>path]:[transform-box:fill-box]" />
      </span>
    );
  const Agent = mark === 'scout' ? Telescope : mark === 'organic' ? Sprout : Sparkles;
  return (
    <span
      aria-hidden="true"
      className={cn(
        round,
        mark === 'scout'
          ? 'bg-[var(--live-chrome-teal)] text-[white]'
          : mark === 'claude'
            ? 'bg-[var(--live-chrome-warn-soft)] text-[var(--live-warn-ink)]'
            : 'bg-[var(--live-primary)] text-[white]',
      )}
      data-mark={mark}
    >
      <Agent className="size-3 [stroke-width:2.2]" />
    </span>
  );
}

export type PlaceButtonLook = 'fix' | 'apply' | 'plain' | 'check';

const LOOK: Record<PlaceButtonLook, string> = {
  fix: 'border-[color-mix(in_srgb,var(--live-bad)_45%,transparent)] bg-[var(--live-chrome-bad-soft)] text-[var(--live-bad-ink)]',
  apply: 'border-primary bg-primary text-primary-foreground hover:bg-primary/90',
  plain:
    'border-[var(--live-line)] bg-[var(--live-raised)] text-[var(--live-ink)] hover:bg-[var(--live-sunken)]',
  check:
    'border-[color-mix(in_srgb,var(--live-warn)_40%,transparent)] bg-[var(--live-chrome-warn-soft)] text-[var(--live-warn-ink)]',
};

/** A row button's box: 30px tall, 12.5px, its icon at 14px. */
export function placeButtonClass(look: PlaceButtonLook, className?: string): string {
  return cn(
    'inline-flex h-[30px] shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border px-[11px] font-medium text-[12.5px] outline-none transition-colors focus-visible:ring-3 focus-visible:ring-ring/50 disabled:pointer-events-none disabled:opacity-60 [&_svg]:size-3.5 [&_svg]:shrink-0',
    LOOK[look],
    className,
  );
}

export function PlaceButton({
  look,
  className,
  ...props
}: ComponentProps<'button'> & { look: PlaceButtonLook }) {
  return <button className={placeButtonClass(look, className)} type="button" {...props} />;
}

/** A paid button while the brand waits to pay (S5): dashed, its label and «En pausa», unpressable. */
export function PlacePausedButton({ label, tag }: { label: string; tag: string }) {
  return (
    <span
      aria-disabled="true"
      className="inline-flex h-[30px] shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border border-warning/50 border-dashed bg-warning/5 px-[11px] font-medium text-[12.5px] text-warning [&_svg]:size-3.5"
      data-testid="live-ahora-paused-button"
    >
      <Pause aria-hidden="true" />
      {label}
      <span className="ml-0.5 border-warning/30 border-l pl-1.5 font-semibold text-[11px]">
        {tag}
      </span>
    </span>
  );
}
