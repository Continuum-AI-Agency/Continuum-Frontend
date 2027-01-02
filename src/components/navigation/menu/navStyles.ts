// The left menu's measured geometry (owner-approved screens, 2026-12-31): the rail with names
// (80 px), the open accordion (248 px) and the phone drawer (312 px, 46 px rows). Px on purpose,
// like the Live top bars it lines up with: the app's root font size follows the viewport height.
// One icon set (Rune) at 20 px, stroke 1.75, and one active colour, Live's tab accent.

import { cn } from '@/lib/utils';
import { TOPBAR_FOCUS } from '../../live/header/topbarStyles';

export const RAIL_WIDTH = '80px';
export const OPEN_WIDTH = '248px';
export const PHONE_WIDTH = '312px';

/** Where the open/closed choice is remembered, per browser. */
export const MENU_STORAGE_KEY = 'continuum:menu-open';

export const NAV_GLYPH = 'size-[20px] shrink-0 stroke-[1.75]';
export const NAV_SURFACE = 'bg-[var(--live-surface)] text-[var(--live-chrome-ink)]';
export const NAV_HOVER = 'hover:bg-[color-mix(in_srgb,var(--live-chrome-ink)_5%,transparent)]';
export const NAV_ACTIVE =
  'bg-[var(--live-chrome-accent-soft)] font-semibold text-[var(--live-chrome-accent-ink)]';

/** A rail entry: the glyph, its name under it (the accessible name), a 68×50 target. */
export function railItem(active: boolean, className?: string): string {
  return cn(
    'relative flex w-[68px] cursor-pointer flex-col items-center gap-[3px] rounded-[10px] pt-[7px] pb-[6px] text-[10.5px] leading-[13px] font-medium tracking-[0.005em] transition-colors',
    TOPBAR_FOCUS,
    active
      ? NAV_ACTIVE
      : cn(
          'text-[var(--live-chrome-ink-muted)] hover:text-[var(--live-chrome-ink)] data-[popup-open]:bg-[color-mix(in_srgb,var(--live-chrome-ink)_7%,transparent)] data-[popup-open]:text-[var(--live-chrome-ink)]',
          NAV_HOVER,
        ),
    className,
  );
}

/** The 8 px "something is ready" dot, outside the glyph box (top right of it). */
export const NAV_DOT =
  'pointer-events-none absolute top-[5px] right-[12px] size-[8px] rounded-full bg-[var(--live-chrome-accent)] ring-2 ring-[var(--live-surface)]';

/** A count on a rail entry (Ejecutar's open items), top right of its glyph. */
export const NAV_BADGE =
  'pointer-events-none absolute top-[3px] right-[9px] min-w-[16px] rounded-full bg-[var(--live-chrome-accent)] px-[4px] text-center text-[9.5px] leading-[16px] font-semibold tabular-nums text-white ring-2 ring-[var(--live-surface)]';

/** A count beside a row's name (the «Live» row of Ejecutar): violet on soft violet. */
export const NAV_COUNT =
  'shrink-0 rounded-full bg-[var(--live-chrome-accent-soft)] px-[6px] text-[10.5px] leading-[1.5] font-semibold tabular-nums text-[var(--live-chrome-accent-ink)]';

/** The «Live» row's chevron: it only folds the board's parts (boxed while open, as the mockups). */
export const NAV_FOLD =
  'absolute top-1/2 right-[4px] grid size-[26px] -translate-y-1/2 cursor-pointer place-items-center rounded-[7px] border border-[var(--live-chrome-line)] bg-[var(--live-surface)] text-[var(--live-chrome-ink-muted)] hover:text-[var(--live-chrome-ink)] aria-[expanded=false]:not-hover:border-transparent aria-[expanded=false]:not-hover:bg-transparent [&_svg]:size-[14px]';

export const NAV_KBD =
  'inline-block rounded-[4px] border border-[var(--live-chrome-line)] bg-[var(--live-surface)] px-[4px] font-mono text-[10px] leading-[15px] text-[var(--live-chrome-ink-muted)]';

/** The current page's row inside a panel: the accent bar on its left and its name in accent ink. */
export const NAV_CURRENT_ROW =
  'relative before:absolute before:top-[8px] before:bottom-[8px] before:left-[2px] before:w-[2px] before:rounded-[2px] before:bg-[var(--live-chrome-accent)] [&>span:nth-child(2)]:font-semibold [&>span:nth-child(2)]:text-[var(--live-chrome-accent-ink)]';

/** A top row of the accordion (Live, Chat, a group): 36 px, 46 px in the phone drawer. */
export function wideRow(tall: boolean, active = false): string {
  return cn(
    'relative flex w-full cursor-pointer items-center gap-[10px] rounded-[9px] px-[10px] text-left font-medium transition-colors',
    TOPBAR_FOCUS,
    tall ? 'min-h-[46px] text-[15px]' : 'h-[36px] text-[13px]',
    active ? NAV_ACTIVE : cn('text-[var(--live-chrome-ink)]', NAV_HOVER),
  );
}

/** A tool row under an open group: 32 px, 44 px in the phone drawer. */
export function wideSubRow(tall: boolean, current: boolean): string {
  return cn(
    'relative flex w-full cursor-pointer items-center gap-[10px] rounded-[8px] pr-[10px] pl-[40px] text-left transition-colors [&>svg]:size-[16px] [&>svg]:shrink-0 [&>svg]:stroke-[1.75]',
    TOPBAR_FOCUS,
    tall ? 'min-h-[44px] text-[14.5px]' : 'h-[32px] text-[12.5px]',
    current
      ? cn(NAV_ACTIVE, '[&>svg]:text-[var(--live-chrome-accent-ink)]')
      : cn('text-[var(--live-chrome-ink)] [&>svg]:text-[var(--live-chrome-ink-muted)]', NAV_HOVER),
  );
}

export const WIDE_SECTION_LABEL =
  'pt-[6px] pb-[2px] pl-[40px] text-[10px] leading-[1.5] tracking-[0.06em] text-[var(--live-chrome-ink-faint)] uppercase';

export const WIDE_TRAIL = 'shrink-0 text-[11px] font-normal text-[var(--live-chrome-ink-muted)]';
export const HOT_TRAIL = 'font-semibold text-[var(--live-chrome-accent-ink)]';
