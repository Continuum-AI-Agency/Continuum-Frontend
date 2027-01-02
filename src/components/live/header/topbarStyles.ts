// The Live top bars' measured geometry (the owner-approved mockup, 2026-12-14), as class strings
// the two bars, their menus and the profile menu share.
// Sizes are px on purpose: the app's root font size follows the viewport height, and the bars
// must keep the mockup's pixels at every height. Colours are Live tokens: --live-chrome-* (LiveChromeTokens in
// @continuum/contracts live/tokens.ts) and --live-surface / --live-raised.

import { cn } from '@/lib/utils';
import { COARSE_TAP } from '../now/touchTarget';

/**
 * The phone layout of every top bar (Live's and the pages' that share the app header): 44px
 * targets, and what does not fit goes into «…».
 */
export const TOPBAR_PHONE_QUERY = '(max-width: 639.98px)';

/** A 2px violet focus ring, drawn inside so a neighbour never covers it. */
export const TOPBAR_FOCUS =
  'outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--live-chrome-accent)]';

/** Every icon in the bars: lucide at 16px, stroke 1.75. */
export const TOPBAR_ICONS = '[&_svg]:size-[16px] [&_svg]:shrink-0 [&_svg]:stroke-[1.75]';

/** Bar 1 (brand, panel tabs, bell): 42px plus its 1px line; 48px on a phone or a touch screen. */
export const TOPBAR_BAR1 =
  'flex h-[43px] shrink-0 max-sm:h-[49px] pointer-coarse:h-[49px] items-end gap-[12px] border-b border-[var(--live-chrome-line)] bg-[var(--live-surface)] pr-[10px] pl-[12px] text-[12.5px] leading-[1.5] text-[var(--live-chrome-ink)]';

/**
 * The old bar 2 (the open panel's tools), kept for a host without the app header: Live's tools now
 * sit in bar 1 beside the tabs.
 */
export const TOPBAR_BAR2 =
  'flex h-[41px] shrink-0 max-sm:h-[53px] pointer-coarse:h-[53px] items-center gap-[6px] border-b border-[var(--live-chrome-line)] bg-[var(--live-chrome-app)] px-[12px] text-[12.5px] leading-[1.5] text-[var(--live-chrome-ink)]';

export const TOPBAR_VSEP = 'h-[18px] w-px shrink-0 self-center bg-[var(--live-chrome-line)]';

export type ChipTone = 'ghost' | 'outline' | 'vio' | 'solid';

const CHIP_TONE: Record<ChipTone, string> = {
  ghost:
    'text-[var(--live-chrome-ink-muted)] hover:bg-[var(--live-chrome-accent-soft)] hover:text-[var(--live-chrome-ink)] data-[popup-open]:bg-[var(--live-chrome-accent-soft)]',
  outline:
    'border-[var(--live-chrome-line)] bg-[var(--live-chrome-app)] text-[var(--live-chrome-ink)] hover:bg-[var(--live-surface)] data-[popup-open]:bg-[var(--live-surface)]',
  vio: 'bg-[var(--live-chrome-accent-soft)] text-[var(--live-chrome-accent-ink)] hover:bg-[color-mix(in_srgb,var(--live-chrome-accent)_16%,transparent)]',
  solid:
    'bg-[var(--live-chrome-accent)] text-[var(--live-chrome-on-accent)] hover:bg-[var(--live-chrome-accent-ink)]',
};

/** The mockup's `.chip`: 28px tall, 9px sides, 7px corners, 500 weight. */
export function topbarChip(tone: ChipTone, className?: string): string {
  return cn(
    'inline-flex h-[28px] shrink-0 cursor-pointer items-center gap-[6px] whitespace-nowrap rounded-[7px] border border-transparent px-[9px] text-[12.5px] font-medium leading-[1.5] transition-colors',
    TOPBAR_FOCUS,
    TOPBAR_ICONS,
    'max-sm:h-[44px] pointer-coarse:h-[44px]',
    CHIP_TONE[tone],
    className,
  );
}

/** The count inside a solid chip ("Acciones 4"). */
export const TOPBAR_CHIP_COUNT =
  'rounded-full bg-white/25 px-[6px] text-[11px] leading-[1.5] tabular-nums';

/** The mockup's `.ib`: a 28px icon button; `box` adds the 1px line (30px). */
export function topbarIconButton(box = false, className?: string): string {
  return cn(
    'relative grid size-[28px] shrink-0 cursor-pointer place-items-center rounded-[7px] text-[var(--live-chrome-ink-muted)] transition-colors hover:bg-[color-mix(in_srgb,var(--live-chrome-ink)_5%,transparent)] hover:text-[var(--live-chrome-ink)]',
    box &&
      'size-[30px] border border-[var(--live-chrome-line)] hover:bg-[var(--live-surface)] data-[popup-open]:border-transparent data-[popup-open]:bg-[var(--live-chrome-accent-soft)] data-[popup-open]:text-[var(--live-chrome-accent-ink)]',
    TOPBAR_FOCUS,
    TOPBAR_ICONS,
    'max-sm:size-[44px]',
    COARSE_TAP,
    className,
  );
}

/** The mockup's `.dot`: a count on an icon (the bell, the Forge rail icon). */
export const TOPBAR_COUNT_DOT =
  'pointer-events-none absolute top-[1px] right-[1px] max-sm:top-[7px] max-sm:right-[5px] grid h-[14px] min-w-[20px] place-items-center rounded-[7px] bg-[var(--live-chrome-accent)] px-[3px] text-[9px] leading-none font-bold text-[var(--live-chrome-on-accent)] tabular-nums';

/** The mockup's `.dot.sm`: an 8px "something new" dot. */
export const TOPBAR_NEWS_DOT =
  'pointer-events-none absolute top-[3px] right-[3px] max-sm:top-[9px] max-sm:right-[9px] size-[8px] rounded-full bg-[var(--live-chrome-accent)]';

/**
 * A panel tab (`.tab`): 30px, rounded; the open one is a soft violet pill. Live's tools share the
 * app header with the tabs (one bar, owner decision 2026-12-17), so the open tab no longer joins a
 * second bar under it.
 */
export function topbarTab(active: boolean, className?: string): string {
  return cn(
    'relative flex h-[30px] shrink-0 cursor-pointer items-center gap-[6px] whitespace-nowrap rounded-[8px] px-[11px] text-[12.5px] leading-[1.5] text-[var(--live-chrome-ink-muted)] transition-colors',
    'max-sm:h-[44px] max-sm:min-w-[44px] pointer-coarse:h-[44px] pointer-coarse:min-w-[44px]',
    active
      ? 'bg-[var(--live-chrome-accent-soft)] font-semibold text-[var(--live-chrome-accent-ink)]'
      : 'hover:bg-[color-mix(in_srgb,var(--live-chrome-ink)_4%,transparent)] hover:text-[var(--live-chrome-ink)]',
    TOPBAR_FOCUS,
    TOPBAR_ICONS,
    className,
  );
}

/** A menu panel (`.menu` / `.pmenu`): 12px corners, 6px padding, 1px rows apart. */
export const TOPBAR_MENU_PANEL =
  'flex flex-col gap-px rounded-[12px] border border-[var(--live-chrome-line)] bg-[var(--live-raised)] p-[6px] text-[12.5px] leading-[1.5] text-[var(--live-chrome-ink)] shadow-[0_22px_50px_-18px_var(--live-chrome-shadow)] outline-none';

/** A menu row (`.mi`): 30.75px, 9px between icon and label. */
export const TOPBAR_MENU_ITEM = cn(
  'flex w-full cursor-default items-center gap-[9px] rounded-[7px] px-[10px] py-[6px] text-left text-[12.5px] leading-[1.5] text-[var(--live-chrome-ink)] outline-none select-none max-sm:min-h-[44px] pointer-coarse:min-h-[44px] data-[highlighted]:bg-[var(--live-chrome-accent-soft)] data-[disabled]:opacity-50 data-[popup-open]:bg-[var(--live-chrome-accent-soft)]',
  TOPBAR_ICONS,
);

/** A row's leading icon colour (`.m`). */
export const TOPBAR_MENU_ICON = 'text-[var(--live-chrome-ink-muted)]';

/** A row's trailing note (`.r`): "Biblioteca", "3 hallazgos", "Español ›". */
export const TOPBAR_MENU_TRAIL =
  'ml-auto flex shrink-0 items-center gap-[4px] text-[11px] leading-[1.5] text-[var(--live-chrome-ink-muted)]';

/** A section label (`.lbl`). */
export const TOPBAR_MENU_LABEL =
  'px-[10px] pt-[8px] pb-[3px] text-[10px] leading-[1.5] tracking-[0.06em] text-[var(--live-chrome-ink-faint)] uppercase';

export const TOPBAR_MENU_SEP = 'mx-[6px] my-[4px] h-px shrink-0 bg-[var(--live-chrome-line)]';
