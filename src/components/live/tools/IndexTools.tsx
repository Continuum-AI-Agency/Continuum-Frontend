'use client';

// The «Herramientas» group at the end of a default Live tab's index (owner, 2026-12-31 night): on
// a desktop, rows of the tab's index menu, so ↑ ↓ move through the tab's parts and its tools as one
// list and Enter opens the tool; on a phone, rows of the picker sheet under the open tab's parts.
// Each row is the tool's icon, its name over one line of what it does (Forge's «· 3 listos» stays
// whole while that line truncates), and an ↗. It is a link to the tool's page, except Escucha,
// which opens Live's own sheet. The list itself is `tabTools`.

import { Menu as MenuPrimitive } from '@base-ui/react/menu';
import { useTranslations } from 'next-intl';
import { useCallback, useMemo } from 'react';
import { ArrowUpRight } from '@/components/icons';
import { useToolAccess } from '@/components/navigation/toolAccess';
import type { LiveToolTab } from '@/components/navigation/toolCatalog';
import { Link, useRouter } from '@/i18n/navigation';
import { useClientRenderQueueIfMounted } from '@/lib/client-render/ClientRenderProvider';
import { cn } from '@/lib/utils';
import { liveSheetHref, requestLiveSheet } from './events';
import { buildIndexTools, type IndexTool } from './tabTools';

/** The group's frame, as the approved picture draws it: the tab's accent around the tools. */
const FRAME =
  'mt-[6px] flex flex-col gap-px rounded-[10px] border border-[var(--live-chrome-accent)] bg-[var(--live-raised)] p-[4px]';

const LABEL =
  'px-[8px] pt-[6px] pb-[3px] text-[10px] leading-[1.5] font-medium tracking-[0.06em] text-[var(--live-chrome-accent-ink)] uppercase';

const MENU_ROW =
  'flex w-full cursor-pointer items-center gap-[10px] rounded-[7px] px-[8px] py-[5px] text-left text-[var(--live-chrome-ink)] no-underline outline-none select-none data-[highlighted]:bg-[var(--live-chrome-accent-soft)] focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--live-chrome-accent)] pointer-coarse:min-h-[44px]';

const SHEET_ROW =
  'flex min-h-[52px] w-full cursor-pointer items-center gap-[12px] rounded-[10px] px-[8px] py-[6px] text-left text-[var(--live-chrome-ink)] no-underline outline-none active:bg-[var(--live-chrome-accent-soft)] focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--live-chrome-accent)]';

const GLYPH =
  'grid size-[26px] shrink-0 place-items-center rounded-[7px] border border-[var(--live-chrome-line)] bg-[var(--live-surface)] text-[var(--live-chrome-accent-ink)] [&_svg]:size-[15px] [&_svg]:stroke-[1.75]';

const ARROW = 'size-[14px] shrink-0 stroke-[1.75] text-[var(--live-chrome-ink-faint)]';

/** The open tab's tools as the brand sees them; empty for a custom tab. */
export function useIndexTools(tab: LiveToolTab | null | undefined): {
  label: string;
  tools: IndexTool[];
} {
  const t = useTranslations('navigation');
  const access = useToolAccess();
  const rendersReady = useClientRenderQueueIfMounted()?.readyCount ?? 0;
  return useMemo(
    () => ({
      label: t('navToolsTitle'),
      tools: tab
        ? buildIndexTools({
            tab,
            // The catalog names its keys as plain strings; every one is a `navigation` key.
            t: (key, values) => t(key as Parameters<typeof t>[0], values),
            access,
            rendersReady,
          })
        : [],
    }),
    [tab, t, access, rendersReady],
  );
}

/** What a tool without a page does: Escucha opens Live's sheet, or Live with it open. */
function useToolAction(): (tool: IndexTool) => void {
  const router = useRouter();
  return useCallback(
    (tool: IndexTool) => {
      if (tool.id !== 'listening') return;
      if (!requestLiveSheet('listening')) router.push(liveSheetHref('listening'));
    },
    [router],
  );
}

function ToolBody({ tool, sheet = false }: { tool: IndexTool; sheet?: boolean }) {
  const Icon = tool.icon;
  return (
    <>
      <span className={GLYPH}>
        <Icon aria-hidden />
      </span>
      <span className="grid min-w-0 flex-1">
        <span
          className={cn(
            'truncate font-medium',
            sheet ? 'text-[14px] leading-[1.35]' : 'text-[12.5px] leading-[1.4]',
          )}
        >
          {tool.label}
        </span>
        <span
          className={cn(
            'flex min-w-0 items-baseline gap-[4px] text-[var(--live-chrome-ink-muted)]',
            sheet ? 'text-[12px] leading-[1.35]' : 'text-[11px] leading-[1.35]',
          )}
        >
          <span className="truncate">{tool.line}</span>
          {tool.trail ? (
            <span className="shrink-0 font-medium text-[var(--live-chrome-accent-ink)]">
              · {tool.trail}
            </span>
          ) : null}
        </span>
      </span>
      <ArrowUpRight aria-hidden className={ARROW} />
    </>
  );
}

/** The group as rows of the tab's index menu: one keyboard list with the tab's parts. */
export function IndexToolsMenuGroup({ tab }: { tab: LiveToolTab }) {
  const { label, tools } = useIndexTools(tab);
  const act = useToolAction();
  if (tools.length === 0) return null;
  return (
    <MenuPrimitive.Group className={FRAME} data-testid="live-tab-index-tools" data-tools-tab={tab}>
      <MenuPrimitive.GroupLabel className={LABEL}>{label}</MenuPrimitive.GroupLabel>
      {tools.map((tool) =>
        tool.href ? (
          <MenuPrimitive.LinkItem
            key={tool.id}
            closeOnClick
            render={<Link href={tool.href} />}
            className={MENU_ROW}
            data-testid="live-tab-index-tool"
            data-tool={tool.id}
          >
            <ToolBody tool={tool} />
          </MenuPrimitive.LinkItem>
        ) : (
          <MenuPrimitive.Item
            key={tool.id}
            className={MENU_ROW}
            onClick={() => act(tool)}
            data-testid="live-tab-index-tool"
            data-tool={tool.id}
          >
            <ToolBody tool={tool} />
          </MenuPrimitive.Item>
        ),
      )}
    </MenuPrimitive.Group>
  );
}

/**
 * The group as rows of the phone's picker sheet. `onLeave` closes the sheet; an action (Escucha)
 * runs once it has closed, so its own sheet opens over the page and not under this one.
 */
export function IndexToolsSheetGroup({
  tab,
  onLeave,
  onAfterClose,
}: {
  tab: LiveToolTab;
  onLeave: () => void;
  onAfterClose: (run: () => void) => void;
}) {
  const { label, tools } = useIndexTools(tab);
  const act = useToolAction();
  if (tools.length === 0) return null;
  return (
    <section
      aria-label={label}
      className={cn(FRAME, 'mx-[2px] mt-[10px]')}
      data-testid="live-tab-index-tools"
      data-tools-tab={tab}
    >
      <h3 className={cn(LABEL, 'm-0')}>{label}</h3>
      {tools.map((tool) =>
        tool.href ? (
          <Link
            key={tool.id}
            href={tool.href}
            className={SHEET_ROW}
            onClick={onLeave}
            data-testid="live-tab-index-tool"
            data-tool={tool.id}
          >
            <ToolBody tool={tool} sheet />
          </Link>
        ) : (
          <button
            key={tool.id}
            type="button"
            className={SHEET_ROW}
            onClick={() => onAfterClose(() => act(tool))}
            data-testid="live-tab-index-tool"
            data-tool={tool.id}
          >
            <ToolBody tool={tool} sheet />
          </button>
        ),
      )}
    </section>
  );
}
