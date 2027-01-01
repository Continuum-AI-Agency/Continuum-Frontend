'use client';

// A tab's index on a phone (owner pick A, screens p1–p2, 2026-12-28): the tab picker opens a sheet
// from the bottom with every tab as a chip on top and the open tab's parts below, then the "+"
// entries (Nuevo panel, Conversaciones, Archivo…). A chip switches tabs and the list follows while
// the sheet stays open; choosing a part closes the sheet, then the page scrolls to the part, which
// glows once and takes the focus. Every row and chip is at least 44px tall.
//
// A default tab's parts end with its «Herramientas» (owner, 2026-12-31 night): links to the tool
// pages that belong to the tab. A tab a person made has none.

import { type ReactNode, useLayoutEffect, useRef, useState } from 'react';
import { ChevronDown } from '@/components/icons';
import { Sheet, SheetContent, SheetTitle } from '@/components/ui/sheet';
import { cn } from '@/lib/utils';
import { IndexToolsSheetGroup } from '../tools/IndexTools';
import { type IndexCopy, useIndexCopy } from './copy';
import { currentRowOnPage, focusPart, goToGroup, goToRow } from './go';
import {
  allRows,
  shownRows,
  type TabIndexGroup,
  type TabIndexModel,
  type TabIndexRow,
} from './model';
import {
  type IndexTab,
  modelSummary,
  RowIcon,
  RowTrail,
  trailTone,
  useTabIndexModel,
} from './TabIndexParts';

export type SheetTab = IndexTab & { count?: number | null; locked?: ReactNode };

export type SheetAction = {
  key: string;
  icon: ReactNode;
  label: string;
  onSelect: () => void;
  testId?: string;
};

const LABEL =
  'flex items-center gap-[6px] px-[16px] pt-[8px] pb-[4px] text-[10.5px] tracking-[0.06em] text-[var(--live-chrome-ink-faint)] uppercase';

const ROW =
  'relative flex min-h-[46px] w-full cursor-pointer items-center gap-[12px] rounded-[10px] px-[10px] text-left text-[14px] text-[var(--live-chrome-ink)] outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--live-chrome-accent)] [&>svg]:size-[17px] [&>svg]:shrink-0 [&>svg]:stroke-[1.75]';

function SheetRows({
  model,
  here,
  copy,
  onGo,
  onGoGroup,
}: {
  model: TabIndexModel;
  here: string | null;
  copy: IndexCopy;
  onGo: (row: TabIndexRow) => void;
  onGoGroup: (group: TabIndexGroup) => void;
}) {
  const [expanded, setExpanded] = useState<ReadonlySet<string>>(new Set());
  return (
    <>
      {model.groups.map((group) => {
        const rows = shownRows(group, expanded.has(group.key));
        const hidden = group.rows.length - rows.length;
        return (
          <div key={group.key}>
            {group.label ? (
              <button
                type="button"
                className={cn(
                  LABEL,
                  'w-full cursor-pointer px-[10px] pt-[10px] text-left outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--live-chrome-accent)]',
                )}
                aria-label={copy.goToSection(group.label)}
                onClick={() => onGoGroup(group)}
                data-testid="live-tab-index-section"
                data-group={group.key}
              >
                <span className="min-w-0 truncate">{group.label}</span>
                {group.count !== null ? (
                  <span className="text-[11px] tracking-normal text-[var(--live-chrome-ink-muted)] normal-case">
                    · {group.count}
                  </span>
                ) : null}
              </button>
            ) : null}
            {rows.map((row) => {
              const current = row.key === here;
              const quiet = row.state === 'empty' || row.state === 'failed';
              return (
                <button
                  key={row.key}
                  type="button"
                  className={cn(
                    ROW,
                    current &&
                      'bg-[var(--live-chrome-accent-soft)] [&>svg]:text-[var(--live-chrome-accent-ink)]',
                    !current && '[&>svg]:text-[var(--live-chrome-ink-muted)]',
                    !current && quiet && 'text-[var(--live-chrome-ink-muted)] [&>svg]:opacity-55',
                  )}
                  onClick={() => onGo(row)}
                  aria-current={current ? 'location' : undefined}
                  data-testid="live-tab-index-row"
                  data-row={row.key}
                  data-state={row.state}
                  data-current={current ? 'true' : undefined}
                >
                  <RowIcon icon={row.icon} />
                  <span
                    className={cn(
                      'min-w-0 flex-1 truncate',
                      current && 'font-semibold text-[var(--live-chrome-accent-ink)]',
                    )}
                  >
                    {row.title}
                  </span>
                  <span
                    className={cn(
                      'inline-flex shrink-0 items-center gap-[4px] text-[12px] text-[var(--live-chrome-ink-muted)] tabular-nums',
                      trailTone(row, current),
                    )}
                  >
                    <RowTrail row={row} here={current} copy={copy} spinnerClass="size-[11px]" />
                  </span>
                </button>
              );
            })}
            {hidden > 0 ? (
              <button
                type="button"
                className={cn(
                  ROW,
                  'font-medium text-[var(--live-chrome-accent-ink)] [&>svg]:text-[var(--live-chrome-accent-ink)]',
                )}
                onClick={() => setExpanded((now) => new Set([...now, group.key]))}
                data-testid="live-tab-index-more"
              >
                <ChevronDown aria-hidden="true" />
                <span className="min-w-0 flex-1 truncate">{copy.more(group.rows.length)}</span>
              </button>
            ) : null}
          </div>
        );
      })}
    </>
  );
}

function SheetBody({
  brandId,
  tab,
  onGo,
  onGoGroup,
  onLeave,
  onAfterClose,
}: {
  brandId: string;
  tab: IndexTab | null;
  onGo: (row: TabIndexRow) => void;
  onGoGroup: (group: TabIndexGroup) => void;
  /** A tool's link was followed: the sheet closes. */
  onLeave: () => void;
  /** Runs once the sheet has closed (a tool that opens Live's own sheet). */
  onAfterClose: (run: () => void) => void;
}) {
  const copy = useIndexCopy();
  const model = useTabIndexModel(brandId, tab?.key ?? null);
  const [here, setHere] = useState<string | null | undefined>(undefined);
  useLayoutEffect(() => {
    if (!model || here !== undefined) return;
    setHere(currentRowOnPage(allRows(model)));
  }, [model, here]);
  if (!tab) return null;
  return (
    <>
      <div className={cn(LABEL, 'pt-[10px]')} data-testid="live-tab-index-header">
        <span className="min-w-0 truncate">{copy.inTab(tab.label)}</span>
        {model ? (
          <span className="shrink-0 text-[11px] tracking-normal text-[var(--live-chrome-ink-muted)] normal-case">
            · {modelSummary(model, copy)}
          </span>
        ) : null}
      </div>
      <div
        className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-[8px] pt-[2px] pb-[10px]"
        data-testid="live-tab-index-list"
      >
        {model === null ? (
          <p
            className="m-0 px-[10px] py-[12px] text-[13px] text-[var(--live-chrome-ink-muted)]"
            data-testid="live-tab-index-reading"
          >
            {copy.readingTab}
          </p>
        ) : model.groups.length === 0 ? (
          <p className="m-0 px-[10px] py-[12px] text-[13px] text-[var(--live-chrome-ink-muted)]">
            {copy.emptyTab}
          </p>
        ) : (
          <SheetRows
            model={model}
            here={here ?? null}
            copy={copy}
            onGo={onGo}
            onGoGroup={onGoGroup}
          />
        )}
        {tab.tools ? (
          <IndexToolsSheetGroup tab={tab.tools} onLeave={onLeave} onAfterClose={onAfterClose} />
        ) : null}
      </div>
    </>
  );
}

/**
 * The phone's tab picker as a sheet: the tabs as chips, the open tab's parts, then `actions`.
 * The caller draws the picker button and holds `open`.
 */
export function TabIndexSheet({
  open,
  onOpenChange,
  brandId,
  tabs,
  activeKey,
  onOpenTab,
  actions,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  brandId: string;
  tabs: readonly SheetTab[];
  /** The tab on screen; null on Conversaciones (no tab is open). */
  activeKey: string | null;
  onOpenTab: (key: string) => void;
  actions: readonly SheetAction[];
}) {
  const copy = useIndexCopy();
  // What to do once the sheet has closed: go to a part (the page can scroll again), or an action.
  const after = useRef<{ row: TabIndexRow } | { action: () => void } | null>(null);
  const active = tabs.find((tab) => tab.key === activeKey) ?? null;
  const chips = useRef<HTMLDivElement>(null);
  // The open tab's chip in view, also when it sits past the screen's edge.
  // biome-ignore lint/correctness/useExhaustiveDependencies: a switched tab moves its chip into view
  useLayoutEffect(() => {
    if (!open) return;
    const row = chips.current;
    const chip = row?.querySelector<HTMLElement>('[aria-current="page"]');
    if (row && chip && chip.offsetLeft + chip.offsetWidth > row.scrollLeft + row.clientWidth) {
      row.scrollLeft = chip.offsetLeft - 16;
    }
  }, [open, activeKey]);

  return (
    <Sheet
      open={open}
      onOpenChange={onOpenChange}
      onOpenChangeComplete={(isOpen) => {
        if (isOpen) return;
        const next = after.current;
        after.current = null;
        if (!next) return;
        if ('action' in next) {
          next.action();
          return;
        }
        const node = goToRow(next.row);
        if (node) focusPart(node);
      }}
    >
      <SheetContent
        side="bottom"
        showCloseButton={false}
        showOverlay
        // A live-ink scrim: the app's light theme repaints any `bg-black*` class as an opaque
        // muted fill (globals.css), which would hide the page behind the sheet.
        overlayClassName="bg-[color-mix(in_oklab,var(--live-ink)_36%,transparent)] supports-backdrop-filter:backdrop-blur-none"
        finalFocus={() => after.current === null}
        className="max-h-[88dvh] gap-0 rounded-t-[18px] border-t-0 bg-[var(--live-raised)] p-0 pb-[env(safe-area-inset-bottom)] text-[var(--live-chrome-ink)] shadow-[0_-18px_40px_-18px_var(--live-chrome-shadow)]"
        data-testid="live-tabs-picker-menu"
      >
        <div
          aria-hidden="true"
          className="mx-auto mt-[8px] mb-[4px] h-[4px] w-[38px] shrink-0 rounded-[3px] bg-[color-mix(in_srgb,var(--live-chrome-ink)_22%,transparent)]"
        />
        <SheetTitle className={cn(LABEL, 'font-normal')}>{copy.tabs}</SheetTitle>
        <div
          ref={chips}
          className="flex shrink-0 gap-[6px] overflow-x-auto border-b border-[var(--live-chrome-line)] px-[16px] pt-[4px] pb-[10px] [scrollbar-width:none]"
          data-testid="live-tabs-picker-chips"
        >
          {tabs.map((tab) => {
            const on = tab.key === activeKey;
            return (
              <button
                key={tab.key}
                type="button"
                className={cn(
                  'inline-flex h-[44px] shrink-0 cursor-pointer items-center gap-[6px] rounded-[10px] border px-[12px] text-[13px] whitespace-nowrap outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--live-chrome-accent)] [&_svg]:size-[16px] [&_svg]:shrink-0 [&_svg]:stroke-[1.75]',
                  on
                    ? 'border-transparent bg-[var(--live-chrome-accent-soft)] font-semibold text-[var(--live-chrome-accent-ink)]'
                    : 'border-[var(--live-chrome-line)] bg-[var(--live-chrome-app)] text-[var(--live-chrome-ink-muted)]',
                )}
                aria-current={on ? 'page' : undefined}
                onClick={() => {
                  if (!on) onOpenTab(tab.key);
                }}
                data-testid="live-tabs-picker-item"
              >
                {tab.icon}
                <span className="max-w-[180px] truncate">{tab.label}</span>
                {tab.count ? (
                  <span className="rounded-full bg-[var(--live-chrome-accent-soft)] px-[6px] text-[10.5px] font-semibold text-[var(--live-chrome-accent-ink)] tabular-nums">
                    {tab.count > 99 ? '99+' : tab.count}
                  </span>
                ) : null}
                {tab.locked ?? null}
              </button>
            );
          })}
        </div>
        <SheetBody
          key={activeKey ?? 'none'}
          brandId={brandId}
          tab={active}
          onGo={(row) => {
            after.current = { row };
            onOpenChange(false);
          }}
          onGoGroup={(group) => {
            after.current = {
              action: () => {
                const node = goToGroup(group);
                if (node) focusPart(node);
              },
            };
            onOpenChange(false);
          }}
          onLeave={() => onOpenChange(false)}
          onAfterClose={(run) => {
            after.current = { action: run };
            onOpenChange(false);
          }}
        />
        <div
          className="flex shrink-0 gap-[8px] overflow-x-auto border-t border-[var(--live-chrome-line)] px-[16px] pt-[10px] pb-[22px] [scrollbar-width:none]"
          data-testid="live-tabs-picker-actions"
        >
          {actions.map((action) => (
            <button
              key={action.key}
              type="button"
              className="inline-flex h-[44px] flex-1 shrink-0 cursor-pointer items-center justify-center gap-[6px] rounded-[10px] border border-[var(--live-chrome-line)] px-[10px] text-[12.5px] whitespace-nowrap text-[var(--live-chrome-ink-muted)] outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--live-chrome-accent)] [&_svg]:size-[15px] [&_svg]:shrink-0 [&_svg]:stroke-[1.75]"
              onClick={() => {
                after.current = { action: action.onSelect };
                onOpenChange(false);
              }}
              data-testid={action.testId}
            >
              {action.icon}
              {action.label}
            </button>
          ))}
        </div>
      </SheetContent>
    </Sheet>
  );
}
