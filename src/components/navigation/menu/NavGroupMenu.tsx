'use client';

// A rail section (Canales Pagos, Orgánico, Creativos, Ejecutar — navigation v2, owner 2027-01-01
// night — and Ajustes) and the panel it opens, shaped like a Live tab index: a head with the
// section's name and tool count, the tools as rows with a trailing note, then «Live», the section's
// board, whose chevron folds the board's parts in place (collapsed until the person unfolds it; the
// choice is remembered), and the keys at the foot. The «Live» label opens the board; → on it
// unfolds the parts and ← folds them again. Base UI Menu gives the roles and the keyboard: the group is a
// button with aria-haspopup="menu" and aria-expanded; its panel is role="menu" with ↑ ↓ Enter Esc.
// → on the group opens it and ← inside closes it, back to the group. Hovering the group opens only
// its own panel (the rail never widens on hover). The panel is portalled, so the rail's edge never
// clips it.

import { Menu } from '@base-ui/react/menu';
import { useTranslations } from 'next-intl';
import { type KeyboardEvent, lazy, type MouseEvent, Suspense, useState } from 'react';
import { ChevronDown, LayoutGrid } from '@/components/icons';
import {
  TOPBAR_MENU_ICON,
  TOPBAR_MENU_ITEM,
  TOPBAR_MENU_LABEL,
  TOPBAR_MENU_PANEL,
  TOPBAR_MENU_TRAIL,
} from '@/components/live/header/topbarStyles';
import { Link } from '@/i18n/navigation';
import { intentProps } from '@/lib/intent';
import { cn } from '@/lib/utils';
import type { BoardPart } from './boardPartsData';
import type { MenuBoard, MenuGroup, MenuRow } from './menuModel';
import {
  HOT_TRAIL,
  NAV_BADGE,
  NAV_COUNT,
  NAV_CURRENT_ROW,
  NAV_DOT,
  NAV_FOLD,
  NAV_GLYPH,
  NAV_KBD,
  railItem,
} from './navStyles';
import '@/components/live/tokens.generated.css';

const HOVER_OPEN_MS = 120;
const HOVER_CLOSE_MS = 150;

const BoardPartsMenu = lazy(() =>
  import('./BoardParts').then((loaded) => ({ default: loaded.BoardPartsMenu })),
);
const BoardPartsCount = lazy(() =>
  import('./BoardParts').then((loaded) => ({ default: loaded.BoardPartsCount })),
);

/** Something that can keep a link from navigating: the board opened in place. */
type Preventable = Pick<MouseEvent<HTMLElement>, 'preventDefault'>;

export type RowHandlers = {
  /** A row without a page (Escucha): what it does. */
  onAction: (row: MenuRow) => void;
  /** Any row picked: Forge also opens the render inbox when renders are ready. */
  onPick?: (row: MenuRow) => void;
  /** Navigation intent: warm the destination's shell and first reads. */
  onIntent?: (row: MenuRow) => void;
  /**
   * A section's «Live» row (no part) or one of its parts: Live on screen opens it in place and
   * prevents the link; otherwise the link goes to the board.
   */
  onBoard?: (board: MenuBoard, part: BoardPart | null, event?: Preventable) => void;
};

/** The «Live» row's fold state, held by the menu (remembered per person). */
export type BoardFold = { open: boolean; onToggle: () => void };

function RowBody({ row }: { row: MenuRow }) {
  const Icon = row.icon;
  return (
    <>
      <span className={cn('inline-flex', TOPBAR_MENU_ICON)}>
        <Icon aria-hidden="true" />
      </span>
      <span className="min-w-0 flex-1 truncate">{row.label}</span>
      {row.trail ? (
        <span className={cn(TOPBAR_MENU_TRAIL, row.hot && HOT_TRAIL)}>{row.trail}</span>
      ) : null}
    </>
  );
}

function PanelRow({ row, handlers }: { row: MenuRow; handlers: RowHandlers }) {
  const className = cn(
    TOPBAR_MENU_ITEM,
    'cursor-pointer',
    row.current && NAV_CURRENT_ROW,
    row.soon && 'cursor-default [&>span]:opacity-55',
  );
  if (row.soon) {
    return (
      <Menu.Item disabled className={className} data-testid={`nav-row-${row.id}`}>
        <RowBody row={row} />
      </Menu.Item>
    );
  }
  if (row.href) {
    return (
      <Menu.LinkItem
        closeOnClick
        render={<Link href={row.href} />}
        className={className}
        aria-current={row.current ? 'page' : undefined}
        onClick={() => handlers.onPick?.(row)}
        data-testid={`nav-row-${row.id}`}
        {...(handlers.onIntent ? intentProps(() => handlers.onIntent?.(row)) : {})}
      >
        <RowBody row={row} />
      </Menu.LinkItem>
    );
  }
  return (
    <Menu.Item
      className={className}
      onClick={() => {
        handlers.onPick?.(row);
        handlers.onAction(row);
      }}
      data-testid={`nav-row-${row.id}`}
    >
      <RowBody row={row} />
    </Menu.Item>
  );
}

/** The panel's head: the group's glyph and name, and how many tools it holds. */
function PanelHead({ group }: { group: MenuGroup }) {
  const Icon = group.icon;
  return (
    <div className="flex items-center gap-[8px] border-b border-[var(--live-chrome-line)] px-[14px] pt-[10px] pb-[8px] text-[12.5px] [&_svg]:size-[16px] [&_svg]:shrink-0 [&_svg]:stroke-[1.75]">
      <span className={cn('inline-flex', TOPBAR_MENU_ICON)}>
        <Icon aria-hidden="true" />
      </span>
      <b className="min-w-0 truncate font-semibold">{group.label}</b>
      {group.note ? (
        <span className="ml-auto shrink-0 text-[11px] text-[var(--live-chrome-ink-muted)]">
          {group.note}
        </span>
      ) : null}
    </div>
  );
}

function KeysFoot({ parts }: { parts: boolean }) {
  const t = useTranslations('navigation');
  return (
    <div
      className="flex items-center gap-[10px] border-t border-[var(--live-chrome-line)] px-[14px] py-[7px] text-[11px] whitespace-nowrap text-[var(--live-chrome-ink-faint)]"
      aria-hidden="true"
    >
      <span>
        <kbd className={NAV_KBD}>↑</kbd> <kbd className={NAV_KBD}>↓</kbd> {t('navKeysMove')}
      </span>
      {parts ? (
        <span>
          <kbd className={NAV_KBD}>→</kbd> {t('navKeysParts')}
        </span>
      ) : null}
      <span>
        <kbd className={NAV_KBD}>Enter</kbd> {t('navKeysGo')}
      </span>
      <span className="flex-1" />
      <span>
        <kbd className={NAV_KBD}>Esc</kbd> {t('navKeysClose')}
      </span>
    </div>
  );
}

/** The panel's sections and rows, also drawn alone by tests and the screens harness. */
export function NavGroupRows({ group, handlers }: { group: MenuGroup; handlers: RowHandlers }) {
  return (
    <div className="flex flex-col gap-px px-[6px] pt-[2px] pb-[6px]">
      {group.sections.map((section, index) => (
        <Menu.Group key={section.label ?? `section-${index}`} className="flex flex-col gap-px">
          {section.label ? (
            <Menu.GroupLabel className={cn(TOPBAR_MENU_LABEL, 'pt-[9px]')}>
              {section.label}
            </Menu.GroupLabel>
          ) : null}
          {section.rows.map((row) => (
            <PanelRow key={row.id} row={row} handlers={handlers} />
          ))}
        </Menu.Group>
      ))}
    </div>
  );
}

/**
 * «Live», last in a section's panel: LayoutGrid (the board glyph the top bar's tabs wear), never the
 * rail's own Live glyph, and named «Live · <section>», so it never reads as the rail's Live. The
 * chevron beside it only folds the parts.
 */
function BoardRow({
  group,
  board,
  fold,
  handlers,
  brandId,
}: {
  group: MenuGroup;
  board: MenuBoard;
  fold: BoardFold;
  handlers: RowHandlers;
  brandId: string;
}) {
  const t = useTranslations('navigation');
  const rowId = `nav-board-row-${group.id}`;
  const toggleFromKeyboard = (event: KeyboardEvent<HTMLElement>) => {
    const unfold = event.key === 'ArrowRight' && !fold.open;
    const refold = event.key === 'ArrowLeft' && fold.open;
    if (!unfold && !refold) return;
    event.preventDefault();
    event.stopPropagation();
    fold.onToggle();
  };
  return (
    <>
      <div className="relative">
        <Menu.LinkItem
          id={rowId}
          closeOnClick
          render={<Link href={board.href} />}
          className={cn(
            TOPBAR_MENU_ITEM,
            'cursor-pointer pr-[40px]',
            board.current && NAV_CURRENT_ROW,
          )}
          aria-label={board.ariaLabel}
          aria-current={board.current ? 'page' : undefined}
          onClick={(event: MouseEvent<HTMLElement>) => handlers.onBoard?.(board, null, event)}
          onKeyDown={toggleFromKeyboard}
          data-testid={`nav-board-${group.id}`}
        >
          <span className={cn('inline-flex', TOPBAR_MENU_ICON)}>
            <LayoutGrid aria-hidden="true" />
          </span>
          <span className="min-w-0 flex-1 truncate font-medium">{board.label}</span>
          {board.count ? (
            <span className={NAV_COUNT}>{board.count > 99 ? '99+' : board.count}</span>
          ) : (
            <Suspense fallback={null}>
              <BoardPartsCount brandId={brandId} board={board} className={TOPBAR_MENU_TRAIL} />
            </Suspense>
          )}
        </Menu.LinkItem>
        <button
          type="button"
          tabIndex={-1}
          aria-expanded={fold.open}
          aria-controls={`nav-board-parts-${group.id}`}
          aria-label={t(fold.open ? 'navBoardHideParts' : 'navBoardShowParts', {
            section: group.label,
          })}
          className={NAV_FOLD}
          onClick={(event) => {
            event.preventDefault();
            event.stopPropagation();
            fold.onToggle();
          }}
          data-testid={`nav-board-fold-${group.id}`}
        >
          <ChevronDown
            aria-hidden="true"
            className={cn('transition-transform', !fold.open && '-rotate-90')}
          />
        </button>
      </div>
      {fold.open ? (
        <div id={`nav-board-parts-${group.id}`}>
          <Suspense fallback={null}>
            <BoardPartsMenu
              brandId={brandId}
              board={board}
              testId={`nav-board-parts-${group.id}`}
              onPick={(part, event) => handlers.onBoard?.(board, part, event)}
              onFold={() => {
                fold.onToggle();
                document.getElementById(rowId)?.focus();
              }}
            />
          </Suspense>
        </div>
      ) : null}
    </>
  );
}

export function NavGroupMenu({
  group,
  handlers,
  defaultOpen,
  brandId,
  boardOpen = false,
  onToggleBoard,
}: {
  group: MenuGroup;
  handlers: RowHandlers;
  /** Screens and tests open a panel from the start. */
  defaultOpen?: boolean;
  /** The brand whose boards the «Live» row lists the parts of. */
  brandId?: string;
  /** The «Live» row's parts are unfolded. */
  boardOpen?: boolean;
  onToggleBoard?: () => void;
}) {
  const [open, setOpen] = useState(Boolean(defaultOpen));
  const Icon = group.icon;
  // → on the group opens its panel with the first row focused, as ↓ does.
  const openFromKeyboard = (event: KeyboardEvent<HTMLButtonElement>) => {
    if (event.key !== 'ArrowRight' || open) return;
    event.preventDefault();
    event.currentTarget.dispatchEvent(
      new window.KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, cancelable: true }),
    );
  };
  // ← inside the panel closes it; focus goes back to the group.
  const closeFromKeyboard = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key !== 'ArrowLeft') return;
    event.preventDefault();
    setOpen(false);
  };
  return (
    <Menu.Root modal={false} open={open} onOpenChange={setOpen}>
      <Menu.Trigger
        openOnHover
        delay={HOVER_OPEN_MS}
        closeDelay={HOVER_CLOSE_MS}
        className={railItem(group.current)}
        onKeyDown={openFromKeyboard}
        aria-label={group.news ?? group.label}
        data-current={group.current ? 'true' : undefined}
        data-testid={`nav-group-${group.id}`}
      >
        <Icon className={NAV_GLYPH} aria-hidden="true" />
        <span className="max-w-[70px] text-center leading-[12px] break-words">{group.label}</span>
        {group.badge ? (
          <span aria-hidden="true" className={NAV_BADGE} data-testid={`nav-badge-${group.id}`}>
            {group.badge > 99 ? '99+' : group.badge}
          </span>
        ) : group.dot ? (
          <span aria-hidden="true" className={NAV_DOT} />
        ) : null}
      </Menu.Trigger>
      <Menu.Portal>
        <Menu.Positioner
          className="isolate z-50 outline-none"
          side="right"
          align="start"
          sideOffset={6}
          alignOffset={-8}
          collisionPadding={8}
        >
          <Menu.Popup
            aria-label={group.label}
            onKeyDown={closeFromKeyboard}
            className={cn(
              TOPBAR_MENU_PANEL,
              'max-h-(--available-height) w-[300px] gap-0 overflow-y-auto p-0',
            )}
            data-testid={`nav-panel-${group.id}`}
          >
            <PanelHead group={group} />
            <NavGroupRows group={group} handlers={handlers} />
            {group.board ? (
              <div className="flex flex-col gap-px px-[6px] pb-[6px]">
                <div className="mx-[4px] mb-[4px] h-px bg-[var(--live-chrome-line)]" />
                <BoardRow
                  group={group}
                  board={group.board}
                  handlers={handlers}
                  brandId={brandId ?? ''}
                  fold={{ open: boardOpen, onToggle: () => onToggleBoard?.() }}
                />
              </div>
            ) : null}
            <KeysFoot parts={group.board !== null} />
          </Menu.Popup>
        </Menu.Positioner>
      </Menu.Portal>
    </Menu.Root>
  );
}
