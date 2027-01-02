'use client';

// The parts a section's «Live» row folds out, drawn in the rail's panel (menu rows, so ↑ ↓ run on
// through them) and in the open accordion and phone drawer (links). A part opens the board there.
// A chunk of its own: the index and Live's reads load only when a row is first unfolded.

import { Menu } from '@base-ui/react/menu';
import { useTranslations } from 'next-intl';
import type { KeyboardEvent, MouseEvent } from 'react';
import { TOPBAR_MENU_ITEM, TOPBAR_MENU_TRAIL } from '@/components/live/header/topbarStyles';
import { encodePart, liveBoardHref } from '@/components/live/shell/boardEvents';
import { Link } from '@/i18n/navigation';
import { cn } from '@/lib/utils';
import { type BoardPart, useBoardParts } from './boardPartsData';
import type { MenuBoard } from './menuModel';
import { WIDE_TRAIL } from './navStyles';

export type PartPick = (part: BoardPart, event: MouseEvent<HTMLElement>) => void;

const TONE: Record<'hot' | 'accent', string> = {
  hot: 'font-semibold text-[var(--live-chrome-bad)]',
  accent: 'font-semibold text-[var(--live-chrome-accent-ink)]',
};

/** The thin guide the parts hang from, under the «Live» row's glyph. */
const GUIDE =
  'relative ml-[19px] flex flex-col gap-px border-l border-[var(--live-chrome-line)] pl-[8px]';

function Note({ children }: { children: string }) {
  return (
    <div className="px-[10px] py-[6px] text-[11.5px] text-[var(--live-chrome-ink-muted)]">
      {children}
    </div>
  );
}

function useNotes(state: 'ready' | 'loading', empty: boolean): string | null {
  const t = useTranslations('navigation');
  if (state === 'loading') return t('navBoardPartsLoading');
  return empty ? t('navBoardPartsEmpty') : null;
}

/** In the rail's panel: menu rows; ← folds the list and goes back to «Live». */
export function BoardPartsMenu({
  brandId,
  board,
  onPick,
  onFold,
  testId,
}: {
  brandId: string;
  board: MenuBoard;
  onPick: PartPick;
  onFold: () => void;
  testId: string;
}) {
  const { state, parts } = useBoardParts(brandId, board.target, { withCounts: true });
  const note = useNotes(state, parts.length === 0);
  const fold = (event: KeyboardEvent<HTMLElement>) => {
    if (event.key !== 'ArrowLeft') return;
    event.preventDefault();
    event.stopPropagation();
    onFold();
  };
  return (
    <div className={GUIDE} data-testid={testId}>
      {note ? <Note>{note}</Note> : null}
      {parts.map((part) => (
        <Menu.LinkItem
          key={part.key}
          closeOnClick
          render={<Link href={liveBoardHref({ board: board.target, part: part.target })} />}
          className={cn(TOPBAR_MENU_ITEM, 'cursor-pointer py-[5px] text-[12px]')}
          onClick={(event: MouseEvent<HTMLElement>) => onPick(part, event)}
          onKeyDown={fold}
          data-part={encodePart(part.target)}
          data-testid="nav-board-part"
        >
          <span
            className={cn(
              'min-w-0 flex-1 truncate',
              part.quiet && 'text-[var(--live-chrome-ink-muted)]',
            )}
          >
            {part.title}
          </span>
          {part.trail ? (
            <span className={cn(TOPBAR_MENU_TRAIL, part.tone && TONE[part.tone])}>
              {part.trail}
            </span>
          ) : null}
        </Menu.LinkItem>
      ))}
    </div>
  );
}

/**
 * «7 partes» on a «Live» row (screens 01 and 05), folded or not: the same parts its fold lists,
 * read when the section's menu opens. Nothing while they are still unknown.
 */
export function BoardPartsCount({
  brandId,
  board,
  className,
}: {
  brandId: string;
  board: MenuBoard;
  className: string;
}) {
  const t = useTranslations('navigation');
  const { state, parts } = useBoardParts(brandId, board.target);
  if (state !== 'ready' || parts.length === 0) return null;
  return (
    <span className={className} data-testid="nav-board-parts-count">
      {t('navBoardParts', { count: parts.length })}
    </span>
  );
}

/** In the open accordion and the phone drawer: links under the «Live» row. */
export function BoardPartsList({
  brandId,
  board,
  tall,
  onPick,
  testId,
}: {
  brandId: string;
  board: MenuBoard;
  tall: boolean;
  onPick: PartPick;
  testId: string;
}) {
  const { state, parts } = useBoardParts(brandId, board.target, { withCounts: true });
  const note = useNotes(state, parts.length === 0);
  return (
    <div className={cn(GUIDE, 'ml-[50px] pb-[2px]')} data-testid={testId}>
      {note ? <Note>{note}</Note> : null}
      {parts.map((part) => (
        <Link
          key={part.key}
          href={liveBoardHref({ board: board.target, part: part.target })}
          onClick={(event) => onPick(part, event)}
          className={cn(
            'flex w-full items-center gap-[8px] rounded-[8px] px-[10px] text-left text-[var(--live-chrome-ink)] hover:bg-[color-mix(in_srgb,var(--live-chrome-ink)_5%,transparent)]',
            tall ? 'min-h-[44px] text-[14px]' : 'h-[30px] text-[12px]',
            part.quiet && 'text-[var(--live-chrome-ink-muted)]',
          )}
          data-part={encodePart(part.target)}
          data-testid="nav-board-part"
        >
          <span className="min-w-0 flex-1 truncate">{part.title}</span>
          {part.trail ? (
            <span className={cn(WIDE_TRAIL, part.tone && TONE[part.tone])}>{part.trail}</span>
          ) : null}
        </Link>
      ))}
    </div>
  );
}
