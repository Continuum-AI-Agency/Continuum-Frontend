// The left menu as the person reading it sees it, built once for the rail, the open accordion and
// the phone drawer: labels in their language, the tools the brand's plan includes (the rest are
// hidden, M6 a), Automatizaciones grey where it cannot be used (M7 a), the current page, and the
// render inbox's count on Forge («3 listos») with a dot on Crear.

import { House, type IconComponent, MessageCircle, Settings } from '@/components/icons';
import { CHAT_PATH } from '../chatRoute';
import { LiveIcon } from '../navIcons';
import {
  activeGroupOf,
  isSettingsRowActive,
  isToolActive,
  type NavGroupId,
  SETTINGS_ROWS,
  type ShownTool,
  shownGroups,
  type ToolAccess,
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
};

export type MenuGroup = {
  id: NavGroupId | 'settings';
  label: string;
  icon: IconComponent;
  /** «5 herramientas»; empty for Ajustes. */
  note: string;
  current: boolean;
  /** Something inside is ready (the 8 px dot); its row says what. */
  news: string | null;
  sections: { label: string | null; rows: MenuRow[] }[];
};

export type MenuEntry = { label: string; href: string; icon: IconComponent; current: boolean };

export type MenuModel = {
  home: MenuEntry;
  chat: MenuEntry;
  groups: MenuGroup[];
  settings: MenuGroup;
};

export function buildMenuModel({
  t,
  access,
  pathname,
  params,
  rendersReady,
  isAdmin,
}: {
  t: Translate;
  access: ToolAccess;
  pathname: string;
  params: SearchParamsLike;
  rendersReady: number;
  isAdmin: boolean;
}): MenuModel {
  const groups = shownGroups(access);
  const activeGroup = activeGroupOf(groups, pathname, params);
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

  const menuGroups: MenuGroup[] = groups.map((group) => {
    const label = t(group.labelKey);
    let news: string | null = null;
    const sections = group.sections.map((section) => ({
      label: section.labelKey ? t(section.labelKey) : null,
      rows: section.tools.map((tool): MenuRow => {
        const { trail, hot } = trailOf(tool);
        const rowLabel = t(tool.labelKey);
        if (hot && trail) news = t('navGroupNews', { group: label, tool: rowLabel, trail });
        return {
          id: tool.id,
          label: rowLabel,
          icon: tool.icon,
          href: tool.to.kind === 'href' ? tool.to.href : null,
          soon: tool.state === 'soon',
          current: isToolActive(tool, pathname, params),
          trail,
          hot,
          tool,
        };
      }),
    }));
    return {
      id: group.id,
      label,
      icon: group.icon,
      note: t('navToolCount', { count: group.count }),
      current: activeGroup === group.id,
      news,
      sections,
    };
  });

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
    }),
  );

  return {
    home: access.hasLive
      ? {
          label: t('navLive'),
          href: '/dashboard',
          icon: LiveIcon,
          current: pathname === '/dashboard',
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
      sections: [{ label: null, rows: settingsRows }],
    },
  };
}
