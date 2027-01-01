'use client';

// A tab's index on a desktop (owner pick A, "Lista bajo la pestaña", 2026-12-28): pressing a tab
// opens it, as before, and drops a narrow menu under it listing every part of the tab in page
// order, grouped by section. Choosing a part scrolls the canvas to it, makes it glow once and closes
// the menu; focus moves to the part. ↑/↓ move, Enter goes, Esc closes and gives focus back to the
// tab. Pressing the open tab again closes it, without reloading or moving the canvas.
//
// Every tab is a trigger of the one menu (a Base UI handle): the menu anchors under the tab that
// opened it and lists that tab's parts. Long lists scroll inside the menu with their section titles
// pinned; "Tus preguntas" shows its newest few and "Ver las N preguntas" opens the rest in place.
// The parts come from what the page drew (useTabIndexModel), never from a request.
//
// A default tab's index ends with its «Herramientas» (owner, 2026-12-31 night): rows of the same
// menu, so ↑ ↓ run through the parts and the tools as one list, and Enter goes to the part or
// opens the tool's page. A tab a person made has none.

import { Menu as MenuPrimitive } from '@base-ui/react/menu';
import { useLayoutEffect, useRef, useState } from 'react';
import { ChevronDown } from '@/components/icons';
import { cn } from '@/lib/utils';
import { TopbarMenuItem } from '../header/TopbarMenu';
import { TOPBAR_MENU_ICON, TOPBAR_MENU_LABEL, TOPBAR_MENU_PANEL } from '../header/topbarStyles';
import { IndexToolsMenuGroup } from '../tools/IndexTools';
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

export type TabIndexHandle = MenuPrimitive.Handle<string>;

export const createTabIndexHandle = (): TabIndexHandle => MenuPrimitive.createHandle<string>();

/** The trigger id a tab's index anchors to. */
export const tabIndexTriggerId = (tabKey: string) => `live-tab-index-${tabKey}`;

const KBD =
  'inline-block rounded-[4px] border border-[var(--live-chrome-line)] bg-[var(--live-surface)] px-[4px] font-mono text-[10px] leading-[15px] text-[var(--live-chrome-ink-muted)]';

/** The current row's mark: a 2px violet bar at its left edge, and its name in violet. */
const CURRENT_ROW =
  'before:absolute before:top-[8px] before:bottom-[8px] before:left-[2px] before:w-[2px] before:rounded-[2px] before:bg-[var(--live-chrome-accent)] [&>span:nth-child(2)]:font-semibold [&>span:nth-child(2)]:text-[var(--live-chrome-accent-ink)]';

/** A part with nothing to show (empty, or not read): its name and icon in grey. */
const QUIET_ROW =
  '[&>span:nth-child(2)]:text-[var(--live-chrome-ink-muted)] [&>span:first-child]:opacity-55';

function IndexRows({
  model,
  here,
  copy,
  expanded,
  onExpand,
  onGo,
  onGoGroup,
}: {
  model: TabIndexModel;
  here: string | null;
  copy: IndexCopy;
  expanded: ReadonlySet<string>;
  onExpand: (group: string) => void;
  onGo: (row: TabIndexRow) => void;
  onGoGroup: (group: TabIndexGroup) => void;
}) {
  return (
    <>
      {model.groups.map((group) => {
        const rows = shownRows(group, expanded.has(group.key));
        const hidden = group.rows.length - rows.length;
        return (
          <MenuPrimitive.Group
            key={group.key}
            className="flex flex-col gap-px"
            data-testid="live-tab-index-group"
            data-group={group.key}
          >
            {group.label ? (
              <MenuPrimitive.GroupLabel
                className={cn(
                  TOPBAR_MENU_LABEL,
                  'sticky top-0 z-[1] flex items-center gap-[6px] bg-[var(--live-raised)] pt-[9px]',
                )}
              >
                <button
                  type="button"
                  tabIndex={-1}
                  className="flex min-w-0 cursor-pointer items-center gap-[6px] uppercase hover:text-[var(--live-chrome-accent-ink)]"
                  title={copy.goToSection(group.label)}
                  onClick={() => onGoGroup(group)}
                  data-testid="live-tab-index-section"
                  data-group={group.key}
                >
                  <span className="min-w-0 truncate">{group.label}</span>
                  {group.count !== null ? (
                    <span className="shrink-0 text-[10.5px] tracking-normal text-[var(--live-chrome-ink-muted)] normal-case">
                      · {group.count}
                    </span>
                  ) : null}
                </button>
              </MenuPrimitive.GroupLabel>
            ) : null}
            {rows.map((row) => {
              const current = row.key === here;
              const empty = row.state === 'empty' || row.state === 'failed';
              return (
                <TopbarMenuItem
                  key={row.key}
                  icon={<RowIcon icon={row.icon} />}
                  trail={
                    <span
                      className={cn('inline-flex items-center gap-[4px]', trailTone(row, current))}
                    >
                      <RowTrail row={row} here={current} copy={copy} spinnerClass="size-[10px]!" />
                    </span>
                  }
                  className={cn(
                    'relative [&>span:first-child]:[&_svg]:size-[15px]',
                    current && CURRENT_ROW,
                    !current && empty && QUIET_ROW,
                  )}
                  title={row.title}
                  onClick={() => onGo(row)}
                  data-testid="live-tab-index-row"
                  data-row={row.key}
                  data-state={row.state}
                  data-current={current ? 'true' : undefined}
                >
                  {row.title}
                </TopbarMenuItem>
              );
            })}
            {hidden > 0 ? (
              <TopbarMenuItem
                icon={<ChevronDown aria-hidden="true" />}
                closeOnClick={false}
                onClick={() => onExpand(group.key)}
                className="font-medium text-[var(--live-chrome-accent-ink)] [&>span:first-child]:text-[var(--live-chrome-accent-ink)]"
                data-testid="live-tab-index-more"
              >
                {copy.more(group.rows.length)}
              </TopbarMenuItem>
            ) : null}
          </MenuPrimitive.Group>
        );
      })}
    </>
  );
}

/** The open menu's body: its header, the list (it scrolls), and the keys it answers to. */
function IndexBody({
  brandId,
  tab,
  onGo,
  onGoGroup,
}: {
  brandId: string;
  tab: IndexTab;
  onGo: (row: TabIndexRow) => void;
  onGoGroup: (group: TabIndexGroup) => void;
}) {
  const copy = useIndexCopy();
  const model = useTabIndexModel(brandId, tab.key);
  // "aquí": measured once, when the parts are first known, on the page as it is now.
  const [here, setHere] = useState<string | null | undefined>(undefined);
  const [expanded, setExpanded] = useState<ReadonlySet<string>>(new Set());
  const list = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (!model || here !== undefined) return;
    const key = currentRowOnPage(allRows(model));
    // In view inside a collapsed group: open it, so the row that says "aquí" is in the list.
    const group = model.groups.find((g) => g.rows.some((row) => row.key === key));
    if (group && key && !shownRows(group, false).some((row) => row.key === key)) {
      setExpanded((now) => new Set([...now, group.key]));
    }
    setHere(key);
  }, [model, here]);
  // A long list opens with the part in view inside it, once "aquí" is known.
  // biome-ignore lint/correctness/useExhaustiveDependencies: runs when `here` is first measured
  useLayoutEffect(() => {
    const box = list.current;
    const row = box?.querySelector<HTMLElement>('[data-current="true"]');
    if (!box || !row) return;
    const top = row.offsetTop - box.offsetTop;
    if (top + row.offsetHeight > box.scrollTop + box.clientHeight) {
      box.scrollTop = Math.max(0, top - box.clientHeight / 2);
    }
  }, [here]);

  return (
    <>
      <div
        className="flex items-center gap-[8px] border-b border-[var(--live-chrome-line)] px-[14px] pt-[10px] pb-[8px] [&_svg]:size-[16px] [&_svg]:shrink-0 [&_svg]:stroke-[1.75]"
        data-testid="live-tab-index-header"
      >
        <span className={cn('inline-flex', TOPBAR_MENU_ICON)}>{tab.icon}</span>
        <b className="min-w-0 truncate font-semibold">{tab.label}</b>
        {model ? (
          <span className="ml-auto shrink-0 text-[11px] text-[var(--live-chrome-ink-muted)]">
            {modelSummary(model, copy)}
          </span>
        ) : null}
      </div>
      <div
        ref={list}
        className="relative flex max-h-[min(34rem,calc(var(--available-height)-5.75rem))] flex-col gap-px overflow-y-auto overscroll-contain px-[6px] pt-[4px] pb-[6px]"
        data-testid="live-tab-index-list"
      >
        {model === null ? (
          <p
            className="m-0 flex items-center gap-[8px] px-[10px] py-[8px] text-[12px] text-[var(--live-chrome-ink-muted)]"
            data-testid="live-tab-index-reading"
          >
            {copy.readingTab}
          </p>
        ) : model.groups.length === 0 ? (
          <p className="m-0 px-[10px] py-[8px] text-[12px] text-[var(--live-chrome-ink-muted)]">
            {copy.emptyTab}
          </p>
        ) : (
          <IndexRows
            model={model}
            here={here ?? null}
            copy={copy}
            expanded={expanded}
            onExpand={(group) => setExpanded((now) => new Set([...now, group]))}
            onGo={onGo}
            onGoGroup={onGoGroup}
          />
        )}
        {tab.tools ? <IndexToolsMenuGroup tab={tab.tools} /> : null}
      </div>
      <div
        className="flex items-center gap-[12px] border-t border-[var(--live-chrome-line)] px-[14px] py-[7px] text-[11px] text-[var(--live-chrome-ink-faint)] pointer-coarse:hidden"
        aria-hidden="true"
        data-testid="live-tab-index-keys"
      >
        <span>
          <kbd className={KBD}>↑</kbd> <kbd className={KBD}>↓</kbd> {copy.move}
        </span>
        <span>
          <kbd className={KBD}>Enter</kbd> {tab.tools ? copy.goOrOpen : copy.go}
        </span>
        <span className="flex-1" />
        <span>
          <kbd className={KBD}>Esc</kbd> {copy.close}
        </span>
      </div>
    </>
  );
}

/**
 * The one index menu every tab opens. Mount it once beside the tabs; each tab is a
 * `TopbarMenuTrigger handle={handle} payload={tabKey}`.
 */
export function TabIndexMenu({
  handle,
  brandId,
  tabOf,
}: {
  handle: TabIndexHandle;
  brandId: string;
  /** The tab a trigger's payload names; null when it is gone. */
  tabOf: (key: string) => IndexTab | null;
}) {
  const copy = useIndexCopy();
  // The part a choice just scrolled to: it takes the focus once the menu has closed.
  const arrived = useRef<HTMLElement | null>(null);
  const go = (row: TabIndexRow) => {
    arrived.current = goToRow(row);
  };
  // A section's title goes to its section; the menu closes as it does after a part.
  const goGroup = (group: TabIndexGroup) => {
    arrived.current = goToGroup(group);
    handle.close();
  };
  return (
    <MenuPrimitive.Root handle={handle} modal={false}>
      {({ payload }) => {
        const tab = payload ? tabOf(payload) : null;
        if (!tab) return null;
        return (
          <MenuPrimitive.Portal>
            <MenuPrimitive.Positioner
              className="isolate z-50 outline-none"
              side="bottom"
              align="start"
              sideOffset={4}
              collisionPadding={8}
            >
              <MenuPrimitive.Popup
                aria-label={copy.menuLabel(tab.label)}
                className={cn(
                  TOPBAR_MENU_PANEL,
                  'w-[316px] max-w-[calc(100vw-16px)] origin-(--transform-origin) gap-0 overflow-hidden p-0',
                )}
                finalFocus={() => {
                  const node = arrived.current;
                  arrived.current = null;
                  if (!node) return true;
                  requestAnimationFrame(() => focusPart(node));
                  return false;
                }}
                data-testid="live-tab-index"
                data-tab={tab.key}
              >
                <IndexBody
                  key={tab.key}
                  brandId={brandId}
                  tab={tab}
                  onGo={go}
                  onGoGroup={goGroup}
                />
              </MenuPrimitive.Popup>
            </MenuPrimitive.Positioner>
          </MenuPrimitive.Portal>
        );
      }}
    </MenuPrimitive.Root>
  );
}
