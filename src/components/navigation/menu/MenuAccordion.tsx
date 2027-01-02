'use client';

// The open menu (248 px) and the phone drawer (312 px, 46 px rows): Live and Chat, then each of
// Live's sections (navigation v2, owner 2027-01-01 night) as an accordion that opens in place to
// its tools and then «Live», the section's board, whose chevron folds its parts under it. Ajustes
// is the same kind of group, at the foot beside the profile.

import { useTranslations } from 'next-intl';
import { lazy, Suspense } from 'react';
import { ChevronDown, ChevronRight, LayoutGrid } from '@/components/icons';
import { Link } from '@/i18n/navigation';
import { intentProps } from '@/lib/intent';
import { cn } from '@/lib/utils';
import type { MenuBoard, MenuEntry, MenuGroup, MenuModel, MenuRow } from './menuModel';
import type { RowHandlers } from './NavGroupMenu';
import {
  HOT_TRAIL,
  NAV_COUNT,
  NAV_FOLD,
  NAV_GLYPH,
  WIDE_SECTION_LABEL,
  WIDE_TRAIL,
  wideRow,
  wideSubRow,
} from './navStyles';

const CHEVRON = 'size-[16px] shrink-0 text-[var(--live-chrome-ink-faint)]';

const BoardPartsList = lazy(() =>
  import('./BoardParts').then((loaded) => ({ default: loaded.BoardPartsList })),
);
const BoardPartsCount = lazy(() =>
  import('./BoardParts').then((loaded) => ({ default: loaded.BoardPartsCount })),
);

function EntryLink({
  entry,
  tall,
  onIntent,
  testId,
}: {
  entry: MenuEntry;
  tall: boolean;
  onIntent?: () => void;
  testId: string;
}) {
  const Icon = entry.icon;
  return (
    <Link
      href={entry.href}
      aria-current={entry.current ? 'page' : undefined}
      className={wideRow(tall, entry.current)}
      data-testid={testId}
      {...(onIntent ? intentProps(onIntent) : {})}
    >
      <Icon
        className={cn(NAV_GLYPH, !entry.current && 'text-[var(--live-chrome-ink-muted)]')}
        aria-hidden="true"
      />
      <span className="min-w-0 flex-1 truncate">{entry.label}</span>
    </Link>
  );
}

function SubRow({ row, tall, handlers }: { row: MenuRow; tall: boolean; handlers: RowHandlers }) {
  const Icon = row.icon;
  const body = (
    <>
      <Icon aria-hidden="true" />
      <span className="min-w-0 flex-1 truncate">{row.label}</span>
      {row.trail ? <span className={cn(WIDE_TRAIL, row.hot && HOT_TRAIL)}>{row.trail}</span> : null}
    </>
  );
  const className = wideSubRow(tall, row.current);
  if (row.soon) {
    return (
      <div
        aria-disabled="true"
        className={cn(
          className,
          'cursor-default text-[var(--live-chrome-ink-muted)] [&>svg]:opacity-55',
        )}
        data-testid={`nav-row-${row.id}`}
      >
        {body}
      </div>
    );
  }
  if (row.href) {
    return (
      <Link
        href={row.href}
        aria-current={row.current ? 'page' : undefined}
        className={className}
        onClick={() => handlers.onPick?.(row)}
        data-testid={`nav-row-${row.id}`}
        {...(handlers.onIntent ? intentProps(() => handlers.onIntent?.(row)) : {})}
      >
        {body}
      </Link>
    );
  }
  return (
    <button
      type="button"
      className={className}
      onClick={() => {
        handlers.onPick?.(row);
        handlers.onAction(row);
      }}
      data-testid={`nav-row-${row.id}`}
    >
      {body}
    </button>
  );
}

/** «Live», last under an open section: the board's glyph and name, and the chevron of its parts. */
function BoardWideRow({
  group,
  board,
  tall,
  handlers,
  brandId,
  boardOpen,
  onToggleBoard,
}: {
  group: MenuGroup;
  board: MenuBoard;
  tall: boolean;
  handlers: RowHandlers;
  brandId: string;
  boardOpen: boolean;
  onToggleBoard: () => void;
}) {
  const t = useTranslations('navigation');
  const partsId = `nav-board-parts-${group.id}`;
  return (
    <>
      <div className="relative">
        <Link
          href={board.href}
          aria-label={board.ariaLabel}
          aria-current={board.current ? 'page' : undefined}
          className={cn(wideSubRow(tall, board.current), 'pr-[44px]')}
          onClick={(event) => handlers.onBoard?.(board, null, event)}
          data-testid={`nav-board-${group.id}`}
        >
          <LayoutGrid aria-hidden="true" />
          <span className="min-w-0 flex-1 truncate font-medium">{board.label}</span>
          {board.count ? (
            <span className={NAV_COUNT}>{board.count > 99 ? '99+' : board.count}</span>
          ) : (
            <Suspense fallback={null}>
              <BoardPartsCount brandId={brandId} board={board} className={WIDE_TRAIL} />
            </Suspense>
          )}
        </Link>
        <button
          type="button"
          aria-expanded={boardOpen}
          aria-controls={partsId}
          aria-label={t(boardOpen ? 'navBoardHideParts' : 'navBoardShowParts', {
            section: group.label,
          })}
          className={cn(NAV_FOLD, tall && 'size-[36px]')}
          onClick={onToggleBoard}
          data-testid={`nav-board-fold-${group.id}`}
        >
          <ChevronDown
            aria-hidden="true"
            className={cn('transition-transform', !boardOpen && '-rotate-90')}
          />
        </button>
      </div>
      {boardOpen ? (
        <div id={partsId}>
          <Suspense fallback={null}>
            <BoardPartsList
              brandId={brandId}
              board={board}
              tall={tall}
              testId={partsId}
              onPick={(part, event) => handlers.onBoard?.(board, part, event)}
            />
          </Suspense>
        </div>
      ) : null}
    </>
  );
}

export function AccordionGroup({
  group,
  tall,
  open,
  onToggle,
  handlers,
  brandId = '',
  boardOpen = false,
  onToggleBoard,
}: {
  group: MenuGroup;
  tall: boolean;
  open: boolean;
  onToggle: () => void;
  handlers: RowHandlers;
  brandId?: string;
  boardOpen?: boolean;
  onToggleBoard?: () => void;
}) {
  const Icon = group.icon;
  const listId = `nav-accordion-${group.id}`;
  return (
    <div>
      <button
        type="button"
        aria-expanded={open}
        aria-controls={listId}
        aria-label={group.news ?? undefined}
        onClick={onToggle}
        className={cn(
          wideRow(tall),
          group.current && !open && 'text-[var(--live-chrome-accent-ink)]',
        )}
        data-testid={`nav-accordion-${group.id}`}
      >
        <span className="relative inline-flex">
          <Icon
            className={cn(
              NAV_GLYPH,
              group.current && !open
                ? 'text-[var(--live-chrome-accent-ink)]'
                : 'text-[var(--live-chrome-ink-muted)]',
            )}
            aria-hidden="true"
          />
          {group.dot ? (
            <span
              aria-hidden="true"
              className="pointer-events-none absolute -top-[3px] -right-[5px] size-[8px] rounded-full bg-[var(--live-chrome-accent)] ring-2 ring-[var(--live-surface)]"
            />
          ) : null}
        </span>
        <span className="min-w-0 flex-1 truncate">{group.label}</span>
        {group.badge ? (
          <span className={NAV_COUNT} data-testid={`nav-badge-${group.id}`}>
            {group.badge > 99 ? '99+' : group.badge}
          </span>
        ) : null}
        {open ? (
          <ChevronDown className={CHEVRON} aria-hidden="true" />
        ) : (
          <ChevronRight className={CHEVRON} aria-hidden="true" />
        )}
      </button>
      {open ? (
        <div id={listId} className="flex flex-col gap-px pb-[4px]">
          {group.sections.map((section, index) => (
            <div key={section.label ?? `section-${index}`} className="flex flex-col gap-px">
              {section.label ? <div className={WIDE_SECTION_LABEL}>{section.label}</div> : null}
              {section.rows.map((row) => (
                <SubRow key={row.id} row={row} tall={tall} handlers={handlers} />
              ))}
            </div>
          ))}
          {group.board ? (
            <div
              className="my-[4px] mr-[4px] ml-[40px] h-px bg-[var(--live-chrome-line)]"
              data-testid={`nav-board-divider-${group.id}`}
            />
          ) : null}
          {group.board ? (
            <BoardWideRow
              group={group}
              board={group.board}
              tall={tall}
              handlers={handlers}
              brandId={brandId}
              boardOpen={boardOpen}
              onToggleBoard={() => onToggleBoard?.()}
            />
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

export function MenuAccordion({
  model,
  tall,
  openGroups,
  onToggleGroup,
  handlers,
  onIntent,
  brandId = '',
  boardsOpen = new Set<string>(),
  onToggleBoard,
}: {
  model: MenuModel;
  tall: boolean;
  openGroups: ReadonlySet<string>;
  onToggleGroup: (id: string) => void;
  handlers: RowHandlers;
  onIntent?: (href: string) => void;
  brandId?: string;
  /** Sections whose «Live» row has its parts unfolded. */
  boardsOpen?: ReadonlySet<string>;
  onToggleBoard?: (id: string) => void;
}) {
  const t = useTranslations('navigation');
  return (
    <nav aria-label={t('navMenuLabel')} className="flex flex-col gap-[2px] px-[10px] pt-[10px]">
      <EntryLink
        entry={model.home}
        tall={tall}
        onIntent={onIntent ? () => onIntent(model.home.href) : undefined}
        testId="nav-home"
      />
      <EntryLink
        entry={model.chat}
        tall={tall}
        onIntent={onIntent ? () => onIntent(model.chat.href) : undefined}
        testId="nav-chat"
      />
      <div className="my-[6px] h-px bg-[var(--live-chrome-line)]" />
      {model.groups.map((group) => (
        <AccordionGroup
          key={group.id}
          group={group}
          tall={tall}
          open={openGroups.has(group.id)}
          onToggle={() => onToggleGroup(group.id)}
          handlers={handlers}
          brandId={brandId}
          boardOpen={boardsOpen.has(group.id)}
          onToggleBoard={() => onToggleBoard?.(group.id)}
        />
      ))}
    </nav>
  );
}
