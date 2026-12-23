// Ejecutar's measured geometry (the owner-approved mockup, 2026-12-15), as class strings. Sizes are
// the mockup's px on purpose (the app's root font size follows the viewport height; the tab keeps
// the mockup's pixels at every height). Colours are Live tokens: --live-chrome-* (LiveChromeTokens
// in @continuum/contracts live/tokens.ts) and --live-surface.
//
// The mockup's breakpoints are viewport widths around an 82px frame (page padding and rail); the
// tab reads its own width instead (container `execute`): 1100 → 1020, 980 → 900, 860 → 780,
// 640 → 600.

import { cn } from '@/lib/utils';

const FOCUS =
  'outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--live-chrome-accent)]';

export const EX_ROOT =
  '@container/execute relative min-h-0 min-w-0 flex-1 text-[12.5px] leading-[1.5] text-[var(--live-chrome-ink)] antialiased md:overflow-y-auto';

/** `.canvas`: the sections' grid. `client` swaps the two middle columns' weight. */
export function exCanvas(client: boolean): string {
  return cn(
    'grid min-w-0 content-start gap-[16px] px-[22px] pt-[20px] pb-[28px]',
    client
      ? 'grid-cols-[minmax(0,1fr)_minmax(0,1.45fr)]'
      : 'grid-cols-[minmax(0,1.45fr)_minmax(0,1fr)]',
    '@max-[900px]/execute:grid-cols-[minmax(0,1fr)] @max-[600px]/execute:px-[12px] @max-[600px]/execute:pt-[14px] @max-[600px]/execute:pb-[20px]',
  );
}
export const EX_SPAN = 'col-span-2 @max-[900px]/execute:col-span-1';

// ── Hero ─────────────────────────────────────────────────────────────────────────────────────
export const EX_EYEBROW =
  'text-[10px] leading-[1.5] tracking-[0.07em] text-[var(--live-chrome-ink-muted)] uppercase';
export const EX_BIG =
  'text-[22px] leading-[1.25] font-bold tracking-[-0.02em] @max-[600px]/execute:text-[19px]';
export const EX_BIG_EM = 'not-italic tabular-nums text-[var(--live-chrome-accent)]';
export const EX_HERO_SUB = 'mt-[2px] text-[12.5px] text-[var(--live-chrome-ink-muted)]';
export const EX_KPIS = 'grid grid-cols-4 gap-[8px] @max-[600px]/execute:grid-cols-2';
export const EX_KPI =
  'min-w-0 rounded-[8px] border border-[var(--live-chrome-line)] bg-[var(--live-chrome-app)] px-[10px] py-[8px]';
export const EX_KPI_LABEL = 'block text-[10.5px] text-[var(--live-chrome-ink-muted)]';
export const EX_KPI_VALUE = 'text-[15px] font-bold tabular-nums';
export const EX_KPI_NOTE = 'mt-px block text-[10px] text-[var(--live-chrome-ink-faint)]';
export const EX_JUMP =
  'flex flex-wrap gap-[6px] @max-[600px]/execute:-mx-[12px] @max-[600px]/execute:flex-nowrap @max-[600px]/execute:overflow-x-auto @max-[600px]/execute:px-[12px] @max-[600px]/execute:[scrollbar-width:none]';
export const EX_JUMP_LINK = cn(
  'inline-flex h-[26px] shrink-0 items-center gap-[6px] whitespace-nowrap rounded-[7px] border border-[var(--live-chrome-line)] bg-[var(--live-chrome-app)] px-[9px] font-medium text-[var(--live-chrome-ink)] no-underline [&_svg]:size-[14px] [&_svg]:stroke-[1.75] [&_svg]:text-[var(--live-chrome-ink-muted)] max-sm:h-[44px] pointer-coarse:h-[44px]',
  FOCUS,
);
export const EX_JUMP_COUNT = 'text-[10.5px] tabular-nums text-[var(--live-chrome-ink-muted)]';
export const EX_JUMP_COUNT_HOT =
  'text-[10.5px] tabular-nums font-semibold text-[var(--live-chrome-bad)]';

// ── Client banner ────────────────────────────────────────────────────────────────────────────
export const EX_BANNER =
  'flex items-center gap-[12px] rounded-[10px] border border-[color-mix(in_srgb,var(--live-chrome-accent)_22%,transparent)] bg-[var(--live-chrome-accent-soft)] px-[12px] py-[10px] text-[var(--live-chrome-accent-ink)] @max-[600px]/execute:items-start';
export const EX_BANNER_ICON =
  'grid size-[30px] shrink-0 place-items-center rounded-[8px] bg-[var(--live-chrome-app)] [&_svg]:size-[16px] [&_svg]:stroke-[1.75]';

// ── Section head ─────────────────────────────────────────────────────────────────────────────
export const EX_SEC = 'grid min-w-0 scroll-mt-[16px] content-start gap-[10px]';
export const EX_SH = 'flex min-w-0 flex-wrap items-center gap-[8px]';
export const EX_SH_TITLE =
  'm-0 flex items-center gap-[7px] whitespace-nowrap text-[14px] font-semibold tracking-[-0.005em]';
export function exSectionIcon(tone: 'accent' | 'bad' = 'accent'): string {
  return cn(
    'grid size-[24px] place-items-center rounded-[7px] [&_svg]:size-[14px] [&_svg]:stroke-[1.75]',
    tone === 'bad'
      ? 'bg-[var(--live-chrome-bad-soft)] text-[var(--live-chrome-bad)]'
      : 'bg-[var(--live-chrome-accent-soft)] text-[var(--live-chrome-accent-ink)]',
  );
}
export const EX_SH_COUNT =
  'rounded-full bg-[var(--live-chrome-neutral-soft)] px-[7px] text-[11px] font-semibold tabular-nums text-[var(--live-chrome-ink-muted)]';
export const EX_SH_SUB = 'min-w-0 flex-[1_1_220px] text-[12px] text-[var(--live-chrome-ink-muted)]';
export const EX_SH_RIGHT = 'ml-auto flex items-center gap-[6px] @max-[600px]/execute:ml-0';

// ── Buttons ──────────────────────────────────────────────────────────────────────────────────
export type ExButtonTone = 'plain' | 'pri' | 'soft' | 'out' | 'quiet';
const BUTTON_TONE: Record<ExButtonTone, string> = {
  plain:
    'border-[var(--live-chrome-line)] bg-[var(--live-chrome-app)] text-[var(--live-chrome-ink)] hover:bg-[var(--live-surface)]',
  pri: 'border-[var(--live-chrome-accent)] bg-[var(--live-chrome-accent)] text-[var(--live-chrome-on-accent)] hover:bg-[var(--live-chrome-accent-ink)]',
  soft: 'border-transparent bg-[var(--live-chrome-accent-soft)] text-[var(--live-chrome-accent-ink)]',
  out: 'border-[var(--live-chrome-accent)] bg-[var(--live-chrome-app)] text-[var(--live-chrome-accent-ink)] hover:bg-[var(--live-chrome-accent-soft)]',
  quiet:
    'border-transparent bg-transparent px-[6px] text-[var(--live-chrome-ink-muted)] hover:text-[var(--live-chrome-ink)]',
};
export function exButton(tone: ExButtonTone = 'plain', className?: string): string {
  return cn(
    'inline-flex h-[26px] shrink-0 cursor-pointer items-center justify-center gap-[6px] whitespace-nowrap rounded-[7px] border px-[10px] text-[11.5px] font-semibold transition-colors [&_svg]:size-[14px] [&_svg]:stroke-[1.75] max-sm:min-h-[44px] pointer-coarse:min-h-[44px]',
    BUTTON_TONE[tone],
    'disabled:cursor-not-allowed disabled:border-[var(--live-chrome-line)] disabled:bg-[var(--live-chrome-neutral-soft)] disabled:text-[var(--live-chrome-ink-faint)]',
    FOCUS,
    className,
  );
}
export const EX_LINK = cn(
  'inline-flex cursor-pointer items-center gap-[4px] whitespace-nowrap border-0 bg-transparent p-0 text-[11.5px] font-medium text-[var(--live-chrome-accent-ink)] no-underline hover:underline [&_svg]:size-[12px] [&_svg]:stroke-[1.75]',
  FOCUS,
);

// ── Chips ────────────────────────────────────────────────────────────────────────────────────
export const EX_ORIGIN =
  'inline-flex h-[20px] items-center gap-[4px] whitespace-nowrap rounded-full bg-[var(--live-chrome-neutral-soft)] px-[7px] text-[10.5px] font-semibold text-[var(--live-chrome-ink)] [&_svg]:size-[12px] [&_svg]:stroke-[1.75]';
export const EX_INTERNAL =
  'inline-flex h-[20px] items-center gap-[3px] whitespace-nowrap rounded-full border border-dashed border-[var(--live-chrome-ink-faint)] px-[6px] text-[10px] font-semibold text-[var(--live-chrome-ink-muted)] [&_svg]:size-[11px] [&_svg]:stroke-[1.75]';

export type StatusTone = 'pend' | 'prog' | 'curso' | 'hecho' | 'bloq' | 'teal';
const STATUS_TONE: Record<StatusTone, string> = {
  pend: 'bg-[var(--live-chrome-neutral-soft)] text-[var(--live-chrome-ink-muted)]',
  prog: 'bg-[var(--live-chrome-accent-soft)] text-[var(--live-chrome-accent-ink)]',
  curso: 'bg-[var(--live-chrome-warn-soft)] text-[var(--live-chrome-warn)]',
  hecho: 'bg-[var(--live-chrome-good-soft)] text-[var(--live-chrome-good)]',
  bloq: 'bg-[var(--live-chrome-bad-soft)] text-[var(--live-chrome-bad)]',
  teal: 'bg-[var(--live-chrome-teal-soft)] text-[var(--live-chrome-teal)]',
};
export function exStatus(tone: StatusTone, className?: string): string {
  return cn(
    'inline-flex h-[20px] items-center gap-[5px] whitespace-nowrap rounded-full px-[8px] text-[10.5px] font-semibold before:size-[6px] before:rounded-full before:bg-current before:content-[""]',
    STATUS_TONE[tone],
    className,
  );
}

// ── People ───────────────────────────────────────────────────────────────────────────────────
export function exAvatar(side: 'team' | 'client', small = false): string {
  return cn(
    'relative grid shrink-0 place-items-center rounded-full font-bold text-[var(--live-chrome-on-accent)]',
    small ? 'size-[18px] text-[8.5px]' : 'size-[22px] text-[9.5px]',
    side === 'client'
      ? 'bg-[var(--live-chrome-teal)]'
      : 'bg-[var(--live-chrome-ink)] text-[var(--live-chrome-app)]',
  );
}
export function exWho(side: 'team' | 'client'): string {
  return cn(
    'rounded-[4px] px-[4px] text-[9.5px] leading-[15px] font-bold tracking-[0.02em]',
    side === 'client'
      ? 'bg-[var(--live-chrome-teal-soft)] text-[var(--live-chrome-teal)]'
      : 'bg-[var(--live-chrome-accent-soft)] text-[var(--live-chrome-accent-ink)]',
  );
}

// ── Board ────────────────────────────────────────────────────────────────────────────────────
export const EX_BOARD =
  'grid grid-cols-4 gap-[10px] @max-[1020px]/execute:grid-cols-2 @max-[600px]/execute:grid-cols-1';
export const EX_COL =
  'grid min-w-0 content-start gap-[8px] rounded-[10px] border border-[var(--live-chrome-line)] bg-[var(--live-chrome-side)] p-[8px]';
export const EX_COL_HEAD = 'flex items-center gap-[6px] px-[4px] py-[2px] font-semibold';
export const EX_COL_COUNT = 'font-medium tabular-nums text-[var(--live-chrome-ink-muted)]';
export function exCard(need: boolean): string {
  return cn(
    'grid min-w-0 cursor-pointer gap-[8px] rounded-[9px] border bg-[var(--live-chrome-app)] p-[10px] text-left shadow-[0_1px_0_color-mix(in_srgb,var(--live-chrome-ink)_3%,transparent)]',
    need
      ? 'border-[color-mix(in_srgb,var(--live-chrome-accent)_30%,transparent)] shadow-[0_0_0_3px_var(--live-chrome-accent-soft)]'
      : 'border-[var(--live-chrome-line)]',
    FOCUS,
  );
}
export const EX_CARD_TITLE = 'leading-[1.35] font-semibold';
export const EX_CARD_META = 'flex flex-wrap items-center gap-[6px]';
export const EX_CARD_IMPACT =
  'flex items-center justify-between gap-[8px] text-[11.5px] text-[var(--live-chrome-ink-muted)]';
export const EX_IMPACT_GOOD =
  'text-right font-semibold tabular-nums text-[var(--live-chrome-good)]';
export const EX_IMPACT_BAD = 'text-right font-semibold tabular-nums text-[var(--live-chrome-bad)]';
export const EX_IMPACT_NEUTRAL =
  'text-right font-semibold tabular-nums text-[var(--live-chrome-ink)]';
export const EX_CARD_FOOT =
  'flex min-w-0 items-center gap-[6px] border-t border-[var(--live-chrome-line)] pt-[8px] text-[11px] text-[var(--live-chrome-ink-muted)]';
export const EX_PEOPLE = 'inline-flex min-w-0 items-center gap-[6px] whitespace-nowrap';
export const EX_WHEN =
  'inline-flex items-center gap-[4px] whitespace-nowrap text-[11px] text-[var(--live-chrome-ink-muted)] [&_svg]:size-[12px] [&_svg]:stroke-[1.75]';
export const EX_PBAR = 'h-[4px] overflow-hidden rounded-[2px] bg-[var(--live-chrome-line)]';
export const EX_PBAR_FILL = 'block h-full rounded-[2px] bg-[var(--live-chrome-warn)]';

// ── Modules (plan, blockers, verdicts) ───────────────────────────────────────────────────────
export const EX_MOD =
  'grid min-w-0 content-start overflow-hidden rounded-[10px] border border-[var(--live-chrome-line)] bg-[var(--live-chrome-app)]';
export const EX_TABLE_HEAD =
  'border-b border-[var(--live-chrome-line)] bg-[var(--live-chrome-side)] text-[10px] font-semibold tracking-[0.05em] text-[var(--live-chrome-ink-muted)] uppercase';
export const EX_TASK_GRID = 'grid grid-cols-[auto_minmax(0,1fr)_auto_auto] items-center gap-[10px]';
export const EX_EMPTY = 'px-[12px] py-[14px] text-[12px] text-[var(--live-chrome-ink-muted)]';

// ── Launches ─────────────────────────────────────────────────────────────────────────────────
export const EX_LAUNCHES = 'grid grid-cols-3 gap-[10px] @max-[900px]/execute:grid-cols-1';
export const EX_LC =
  'grid min-w-0 grid-rows-[auto_1fr_auto] overflow-hidden rounded-[10px] border border-[var(--live-chrome-line)] bg-[var(--live-chrome-app)]';
export type CheckTone = 'ok' | 'warn' | 'bad' | 'na';
export function exCheckIcon(tone: CheckTone): string {
  return cn(
    'mt-px grid size-[18px] place-items-center rounded-full [&_svg]:size-[12px] [&_svg]:stroke-[2.5]',
    tone === 'ok' && 'bg-[var(--live-chrome-good-soft)] text-[var(--live-chrome-good)]',
    tone === 'warn' && 'bg-[var(--live-chrome-warn-soft)] text-[var(--live-chrome-warn)]',
    tone === 'bad' && 'bg-[var(--live-chrome-bad-soft)] text-[var(--live-chrome-bad)]',
    tone === 'na' && 'bg-[var(--live-chrome-neutral-soft)] text-[var(--live-chrome-ink-faint)]',
  );
}

// ── Verdicts ─────────────────────────────────────────────────────────────────────────────────
export const EX_FUNC_GRID =
  'grid grid-cols-[minmax(0,1.7fr)_minmax(0,1fr)_76px_minmax(0,1fr)_minmax(0,1fr)_120px_150px] items-center gap-[12px] @max-[1020px]/execute:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)_70px_minmax(0,1fr)_minmax(0,1fr)_130px]';
export type VerdictTone = 'ok' | 'flat' | 'bad';
export function exVerdict(tone: VerdictTone): string {
  return cn(
    'inline-flex h-[24px] items-center gap-[5px] whitespace-nowrap rounded-[7px] px-[9px] text-[11.5px] font-semibold [&_svg]:size-[14px] [&_svg]:stroke-[1.75]',
    tone === 'ok' && 'bg-[var(--live-chrome-good-soft)] text-[var(--live-chrome-good)]',
    tone === 'flat' && 'bg-[var(--live-chrome-neutral-soft)] text-[var(--live-chrome-ink-muted)]',
    tone === 'bad' && 'bg-[var(--live-chrome-bad-soft)] text-[var(--live-chrome-bad)]',
  );
}
export type DeltaTone = 'up' | 'down' | 'flat';
export function exDelta(tone: DeltaTone): string {
  return cn(
    'inline-flex items-center whitespace-nowrap rounded-full px-[6px] text-[10.5px] font-semibold tabular-nums',
    tone === 'up' && 'bg-[var(--live-chrome-good-soft)] text-[var(--live-chrome-good)]',
    tone === 'down' && 'bg-[var(--live-chrome-bad-soft)] text-[var(--live-chrome-bad)]',
    tone === 'flat' && 'bg-[var(--live-chrome-neutral-soft)] text-[var(--live-chrome-ink-muted)]',
  );
}

// ── Bar 2's view switch (`.seg`) ─────────────────────────────────────────────────────────────
export const EX_SEG =
  'inline-flex gap-[2px] rounded-[8px] border border-[var(--live-chrome-line)] bg-[var(--live-surface)] p-[2px] max-sm:flex-1';
export function exSegButton(pressed: boolean): string {
  return cn(
    'inline-flex h-[24px] cursor-pointer items-center gap-[6px] whitespace-nowrap rounded-[6px] border-0 px-[10px] text-[12px] [&_svg]:size-[14px] [&_svg]:stroke-[1.75] max-sm:h-[44px] max-sm:flex-1 max-sm:justify-center max-sm:px-[6px] pointer-coarse:h-[44px]',
    pressed
      ? 'bg-[var(--live-chrome-app)] font-semibold text-[var(--live-chrome-ink)] shadow-[0_1px_2px_color-mix(in_srgb,var(--live-chrome-ink)_12%,transparent),0_0_0_1px_var(--live-chrome-line)]'
      : 'bg-transparent font-medium text-[var(--live-chrome-ink-muted)] hover:text-[var(--live-chrome-ink)]',
    FOCUS,
  );
}
