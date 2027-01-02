// The left menu as the person reading it sees it, built once for the rail, the open accordion, the
// phone drawer and ⌘K: labels in their language, the tools the brand's plan includes (the rest are
// hidden, M6 a), Automatizaciones grey where it cannot be used (M7 a), the current page, and the
// render inbox's count on Forge («3 listos») with a dot on Creativos.
//
// Navigation v2 (owner, 2027-01-01 night): the groups are Live's sections — Canales Pagos,
// Orgánico, Creativos, Ejecutar — and each ends with «Live», the section's board (its starter
// canvas, or Ejecutar), which the top bar no longer carries. While that board is on screen its
// section is the current entry, not the rail's Live. Ejecutar's open items ride on its entry.

import { House, type IconComponent, MessageCircle, Settings } from '@/components/icons';
import type { StarterKind } from '@/components/live/canvases/starters';
import type { LiveBoard } from '@/components/live/shell/boardEvents';
import { liveBoardHref } from '@/components/live/shell/boardEvents';
import { CHAT_PATH } from '../chatRoute';
import { LiveIcon } from '../navIcons';
import {
  activeSectionOf,
  isSettingsRowActive,
  isToolActive,
  type NavSectionId,
  SETTINGS_ROWS,
  type ShownTool,
  shownSections,
  shownTools,
  TOOLS,
  type ToolAccess,
  type ToolId,
} from '../toolCatalog';

type Translate = (key: string, values?: Record<string, string | number>) => string;
type SearchParamsLike = { get(key: string): string | null };

export type MenuRow = {
  id: string;
  label: string;
  icon: IconComponent;
  /** A page; absent for an action (Escucha opens Live's sheet). */
  href: string | null;
  /** grey with «Próximamente», inert. */
  soon: boolean;
  current: boolean;
  trail: string | null;
  /** The trail is news (renders ready): drawn in the accent. */
  hot: boolean;
  tool: ShownTool | null;
  /** The section the row sits in (a tool two sections list lights the one it was picked from). */
  section: NavSectionId | null;
};

/** A section's «Live» row: the section's board, last in its menu. */
export type MenuBoard = {
  /** «Live», as the owner asked; the accessible name says whose («Live · Canales Pagos»). */
  label: string;
  ariaLabel: string;
  href: string;
  target: LiveBoard;
  /** The board is on screen. */
  current: boolean;
  /** Ejecutar's open items; null for a starter board. */
  count: number | null;
};

export type MenuGroup = {
  id: NavSectionId | 'settings';
  label: string;
  icon: IconComponent;
  /** «5 herramientas»; empty for Ajustes. */
  note: string;
  current: boolean;
  /** What the entry is named by when something waits inside (Forge's renders, Ejecutar's items). */
  news: string | null;
  /** Forge's renders are ready: the 8 px dot. */
  dot: boolean;
  /** Ejecutar's open items on the entry (the count badge); null when none. */
  badge: number | null;
  sections: { label: string | null; rows: MenuRow[] }[];
  board: MenuBoard | null;
};

/** What Live tells the menu: the brand's starter boards, the board on screen, Ejecutar's count. */
export type MenuLive = {
  boards: Partial<Record<StarterKind, string>>;
  /** The section whose board is on screen (Live's page), or null. */
  onBoard: NavSectionId | null;
  executeCount: number | null;
  /** The section the person last picked a tool from: a shared tool lights that one. */
  openedFrom?: NavSectionId | null;
};

export type MenuEntry = { label: string; href: string; icon: IconComponent; current: boolean };

export type MenuModel = {
  home: MenuEntry;
  chat: MenuEntry;
  groups: MenuGroup[];
  settings: MenuGroup;
  /** Every tool the brand sees, once, in the catalog's order (⌘K): Metas, in no section, too. */
  tools: MenuRow[];
};

export function buildMenuModel({
  t,
  access,
  pathname,
  params,
  rendersReady,
  isAdmin,
  live,
  studioResume = null,
}: {
  t: Translate;
  access: ToolAccess;
  pathname: string;
  params: SearchParamsLike;
  rendersReady: number;
  isAdmin: boolean;
  /** Live's side; absent outside Live's knowledge (no boards, no counts). */
  live?: MenuLive;
  /**
   * The AI Studio room the person left (`studioHref` of its bookmark): Lienzo reopens it, the job
   * the Live | Canvas switch had (NV3 a). Null opens the room list.
   */
  studioResume?: string | null;
}): MenuModel {
  const sections = shownSections(access);
  const onBoard = access.hasLive && pathname === '/dashboard' ? (live?.onBoard ?? null) : null;
  const activeSection =
    onBoard ?? activeSectionOf(sections, pathname, params, live?.openedFrom ?? null);
  const trailOf = (tool: ShownTool): { trail: string | null; hot: boolean } => {
    if (tool.state === 'soon') return { trail: t('comingSoon'), hot: false };
    if (tool.trail === 'forgeReady')
      return rendersReady > 0
        ? { trail: t('navTrailReady', { count: rendersReady }), hot: true }
        : { trail: null, hot: false };
    if (tool.trail === 'inChat') return { trail: t('navTrailInChat'), hot: false };
    if (tool.trail === 'inLive') return { trail: t('navTrailInLive'), hot: false };
    return { trail: null, hot: false };
  };

  const rowOf = (tool: ShownTool, section: NavSectionId | null = null): MenuRow => {
    const { trail, hot } = trailOf(tool);
    return {
      id: tool.id,
      label: t(tool.labelKey),
      icon: tool.icon,
      href:
        tool.id === 'canvas' && studioResume
          ? studioResume
          : tool.to.kind === 'href'
            ? tool.to.href
            : null,
      soon: tool.state === 'soon',
      current: isToolActive(tool, pathname, params),
      trail,
      hot,
      tool,
      section,
    };
  };

  const boardOf = (id: NavSectionId, label: string): MenuBoard | null => {
    if (!access.hasLive) return null;
    let target: LiveBoard;
    if (id === 'execute') target = { kind: 'execute' };
    else {
      const canvasId = live?.boards[id];
      if (!canvasId) return null;
      target = { kind: 'canvas', canvasId };
    }
    const count = id === 'execute' ? (live?.executeCount ?? null) : null;
    return {
      label: t('navTabLive'),
      ariaLabel: t('navTabLiveAria', { section: label }),
      href: liveBoardHref({ board: target }),
      target,
      current: onBoard === id,
      count: count && count > 0 ? count : null,
    };
  };

  const menuGroups: MenuGroup[] = [];
  for (const section of sections) {
    const label = t(section.labelKey);
    const rows = section.tools.map((tool) => rowOf(tool, section.id));
    const board = boardOf(section.id, label);
    // A section with nothing to open (no tool the plan includes, no board) is not drawn.
    if (rows.length === 0 && !board) continue;
    const ready = rows.find((row) => row.hot && row.trail);
    const badge = board?.count ?? null;
    const news = ready
      ? t('navGroupNews', { group: label, tool: ready.label, trail: ready.trail ?? '' })
      : badge
        ? t('navExecuteCount', { section: label, count: badge })
        : null;
    menuGroups.push({
      id: section.id,
      label,
      icon: section.icon,
      note: t('navToolCount', { count: section.count }),
      current: activeSection === section.id,
      news,
      dot: Boolean(ready),
      badge,
      sections: [{ label: null, rows }],
      board,
    });
  }

  const settingsRows: MenuRow[] = SETTINGS_ROWS.filter((row) => !row.adminOnly || isAdmin).map(
    (row) => ({
      id: row.id,
      label: t(row.labelKey),
      icon: row.icon,
      href: row.href,
      soon: false,
      current: isSettingsRowActive(row, pathname),
      trail: null,
      hot: false,
      tool: null,
      section: null,
    }),
  );

  return {
    home: access.hasLive
      ? {
          label: t('navLive'),
          href: '/dashboard',
          icon: LiveIcon,
          current: pathname === '/dashboard' && onBoard === null,
        }
      : {
          label: t('navHome'),
          href: '/dashboard',
          icon: House,
          current: pathname === '/dashboard',
        },
    chat: {
      label: t('navChat'),
      href: CHAT_PATH,
      icon: MessageCircle,
      current: pathname === CHAT_PATH || pathname.startsWith(`${CHAT_PATH}/`),
    },
    groups: menuGroups,
    settings: {
      id: 'settings',
      label: t('navGroupSettings'),
      icon: Settings,
      note: '',
      current:
        pathname === '/settings' ||
        pathname.startsWith('/settings/') ||
        settingsRows.some((row) => row.current),
      news: null,
      dot: false,
      badge: null,
      sections: [{ label: null, rows: settingsRows }],
      board: null,
    },
    tools: shownTools(Object.keys(TOOLS) as ToolId[], access).map((tool) => rowOf(tool)),
  };
}
