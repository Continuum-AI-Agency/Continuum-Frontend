// The one list of tool pages (owner-approved left menu, 2026-12-31). The menu's sections, its
// Ajustes panel, the ⌘K palette and the «Herramientas» group that ends Ahora's index all read it,
// so a tool is named, gated and linked the same way everywhere. Which tools each section lists is
// `TAB_TOOLS`, here too: moving them is one edit.
//
// Navigation v2 (owner, 2027-01-01 night): the menu's verb groups (Crear, Medir, Automatizar) gave
// way to Live's own sections — Canales Pagos, Orgánico, Creativos, Ejecutar — with the same names
// and icons their tabs had. Each section lists its tab's tools and then «Live», the section's
// board. A tool that fits no section (Metas) stays in ⌘K and first in Ahora's index.
//
// Gating (owner rule M6 a): a tool whose product the brand's plan lacks is hidden — no padlock, no
// plan name, no billing link — decided by `isEntryLocked`, the rule the old sidebar drew locks
// with. Automatizaciones keeps today's access rule (M7 a): grey with «Próximamente» where it cannot
// be used. Escucha is a Live sheet, so a brand without Live does not see it.
//
// Labels are keys into the `navigation` message namespace; the catalog itself carries no copy.

import type { ProductCode } from '@continuum/contracts';
import {
  Activity,
  BookBookmark,
  Box,
  Calendar,
  ChartBar,
  CirclePlay,
  Clapperboard,
  CreditCard,
  Ear,
  Eye,
  FileText,
  Flag,
  GitBranch,
  type IconComponent,
  Images,
  Layers2,
  Link as LinkIcon,
  Megaphone,
  MessageSquareText,
  Settings,
  Shield,
  SlidersHorizontal,
  Sprout,
  Users,
} from '@/components/icons';
import { isEntryLocked, JAINA_PRODUCTS } from '@/lib/billing/productAccess';
import { CAD_PROMPT, CHAT_PATH } from './chatRoute';

export type ToolId =
  | 'calendar'
  | 'library'
  | 'canvas'
  | 'forge'
  | 'models3d'
  | 'organicAnalytics'
  | 'reports'
  | 'goals'
  | 'competition'
  | 'listening'
  | 'optimizer'
  | 'adWatches'
  | 'commentRules'
  | 'automations';

/** A page, or something Live opens in place (Escucha is a Live sheet, not a page). */
export type ToolDestination =
  | { kind: 'href'; href: string }
  | { kind: 'action'; action: 'listening' };

/** The note a row carries on its right: the render inbox's count, or where the tool opens. */
export type ToolTrail = 'forgeReady' | 'inChat' | 'inLive';

export type Tool = {
  id: ToolId;
  labelKey: string;
  icon: IconComponent;
  to: ToolDestination;
  product?: ProductCode;
  anyOfProducts?: readonly ProductCode[];
  /** Automatizaciones: shown to everyone, usable only where `canAccessAutomations` says so. */
  access?: 'automations';
  /** Lives inside Live: hidden for a brand without it. */
  needsLive?: boolean;
  trail?: ToolTrail;
};

export const TOOLS: Record<ToolId, Tool> = {
  calendar: {
    id: 'calendar',
    labelKey: 'navToolCalendar',
    icon: Calendar,
    to: { kind: 'href', href: '/organic?tab=planner' },
    product: 'organic_agent',
  },
  library: {
    id: 'library',
    labelKey: 'navToolLibrary',
    icon: Images,
    to: { kind: 'href', href: '/library' },
  },
  canvas: {
    id: 'canvas',
    labelKey: 'navToolCanvas',
    icon: Layers2,
    to: { kind: 'href', href: '/ai-studio' },
    product: 'studio',
  },
  forge: {
    id: 'forge',
    labelKey: 'navToolForge',
    icon: Clapperboard,
    to: { kind: 'href', href: '/forge' },
    product: 'paid_media',
    trail: 'forgeReady',
  },
  // CAD has no page: the chat already runs it. It opens where the chat opens.
  models3d: {
    id: 'models3d',
    labelKey: 'navToolModels3d',
    icon: Box,
    to: { kind: 'href', href: `${CHAT_PATH}?new=1&prompt=${CAD_PROMPT}` },
    anyOfProducts: JAINA_PRODUCTS,
    trail: 'inChat',
  },
  organicAnalytics: {
    id: 'organicAnalytics',
    labelKey: 'navToolOrganicAnalytics',
    icon: ChartBar,
    to: { kind: 'href', href: '/organic?tab=metrics' },
    product: 'organic_agent',
  },
  reports: {
    id: 'reports',
    labelKey: 'navToolReports',
    icon: FileText,
    to: { kind: 'href', href: '/scale?tab=reports' },
    product: 'paid_media',
  },
  goals: {
    id: 'goals',
    labelKey: 'navToolGoals',
    icon: Flag,
    to: { kind: 'href', href: '/goals' },
  },
  competition: {
    id: 'competition',
    labelKey: 'navToolCompetition',
    icon: Eye,
    to: { kind: 'href', href: '/competitor-spy' },
  },
  listening: {
    id: 'listening',
    labelKey: 'navToolListening',
    icon: Ear,
    to: { kind: 'action', action: 'listening' },
    needsLive: true,
    trail: 'inLive',
  },
  optimizer: {
    id: 'optimizer',
    labelKey: 'navToolOptimizer',
    icon: SlidersHorizontal,
    to: { kind: 'href', href: '/scale?tab=performance' },
    product: 'paid_media',
  },
  adWatches: {
    id: 'adWatches',
    labelKey: 'navToolAdWatches',
    icon: Activity,
    to: { kind: 'href', href: '/watches' },
  },
  commentRules: {
    id: 'commentRules',
    labelKey: 'navToolCommentRules',
    icon: MessageSquareText,
    to: { kind: 'href', href: '/organic?tab=rules' },
  },
  automations: {
    id: 'automations',
    labelKey: 'navToolAutomations',
    icon: GitBranch,
    to: { kind: 'href', href: '/automations' },
    access: 'automations',
  },
};

export type SettingsRow = {
  id: string;
  labelKey: string;
  icon: IconComponent;
  href: string;
  adminOnly?: boolean;
};

export const SETTINGS_ROWS: readonly SettingsRow[] = [
  {
    id: 'brand',
    labelKey: 'navSettingsBrand',
    icon: BookBookmark,
    href: '/settings/brand-intelligence',
  },
  {
    id: 'connections',
    labelKey: 'navSettingsConnections',
    icon: LinkIcon,
    href: '/settings/connections',
  },
  { id: 'team', labelKey: 'navSettingsTeam', icon: Users, href: '/settings/members' },
  { id: 'billing', labelKey: 'navSettingsBilling', icon: CreditCard, href: '/settings/billing' },
  { id: 'all', labelKey: 'navSettingsAll', icon: Settings, href: '/settings' },
  { id: 'admin', labelKey: 'navAdmin', icon: Shield, href: '/admin', adminOnly: true },
];

/** The default Live tabs whose index ends with a «Herramientas» group. Custom tabs have none. */
export type LiveToolTab = 'now' | 'paid' | 'organic' | 'creative' | 'execute';

export type TabTool = { id: ToolId; hintKey: string };

/** Each default tab's tools, in order, with the one line each says in that tab. */
export const TAB_TOOLS: Record<LiveToolTab, readonly TabTool[]> = {
  now: [
    { id: 'goals', hintKey: 'navHintGoals' },
    { id: 'reports', hintKey: 'navHintReportsReady' },
    { id: 'competition', hintKey: 'navHintCompetition' },
    { id: 'listening', hintKey: 'navHintListening' },
  ],
  paid: [
    { id: 'optimizer', hintKey: 'navHintOptimizer' },
    { id: 'reports', hintKey: 'navHintReportsPaid' },
    { id: 'adWatches', hintKey: 'navHintAdWatches' },
  ],
  organic: [
    { id: 'calendar', hintKey: 'navHintCalendar' },
    { id: 'organicAnalytics', hintKey: 'navHintOrganicAnalytics' },
    { id: 'commentRules', hintKey: 'navHintCommentRules' },
    { id: 'listening', hintKey: 'navHintListening' },
  ],
  creative: [
    { id: 'canvas', hintKey: 'navHintCanvas' },
    { id: 'forge', hintKey: 'navHintForge' },
    { id: 'library', hintKey: 'navHintLibrary' },
    { id: 'competition', hintKey: 'navHintCompetitionAds' },
    { id: 'models3d', hintKey: 'navHintModels3d' },
  ],
  execute: [
    { id: 'optimizer', hintKey: 'navHintOptimizer' },
    { id: 'adWatches', hintKey: 'navHintAdWatches' },
    { id: 'commentRules', hintKey: 'navHintCommentRules' },
    { id: 'automations', hintKey: 'navHintAutomations' },
  ],
};

/** A left-menu section: one of Live's section tabs, moved to the rail (owner, 2027-01-01 night). */
export type NavSectionId = Exclude<LiveToolTab, 'now'>;

export type NavSection = { id: NavSectionId; labelKey: string; icon: IconComponent };

/** The sections, in the order their tabs had; the icons are the tabs' own. */
export const NAV_SECTIONS: readonly NavSection[] = [
  { id: 'paid', labelKey: 'navTabPaid', icon: Megaphone },
  { id: 'organic', labelKey: 'navTabOrganic', icon: Sprout },
  { id: 'creative', labelKey: 'navTabCreative', icon: Images },
  { id: 'execute', labelKey: 'navTabExecute', icon: CirclePlay },
];

/** Tools no section lists (Metas): ⌘K and Ahora's «Herramientas» carry them. */
export const UNSECTIONED_TOOLS: readonly ToolId[] = (Object.keys(TOOLS) as ToolId[]).filter(
  (id) => !NAV_SECTIONS.some((section) => TAB_TOOLS[section.id].some((tool) => tool.id === id)),
);

/** What decides a tool's state for the active brand and the person reading. */
export type ToolAccess = {
  /** Products the brand lacks (`lockedProducts`); empty while billing is not live. */
  locked: readonly ProductCode[];
  /** `canAccessAutomations` for this person and deployment. */
  automations: boolean;
  /** The brand has Live (the Backend's beta answer). */
  hasLive: boolean;
};

/** hidden: not drawn at all · soon: drawn grey with «Próximamente», inert · open: a working entry. */
export type ToolState = 'hidden' | 'soon' | 'open';

export function toolState(tool: Tool, access: ToolAccess): ToolState {
  if (isEntryLocked(tool, access.locked)) return 'hidden';
  if (tool.needsLive && !access.hasLive) return 'hidden';
  if (tool.access === 'automations' && !access.automations) return 'soon';
  return 'open';
}

export type ShownTool = Tool & { state: Exclude<ToolState, 'hidden'> };

/** The tools of `ids` the brand can see, in order, each with its state. */
export function shownTools(ids: readonly ToolId[], access: ToolAccess): ShownTool[] {
  const shown: ShownTool[] = [];
  for (const id of ids) {
    const tool = TOOLS[id];
    const state = toolState(tool, access);
    if (state !== 'hidden') shown.push({ ...tool, state });
  }
  return shown;
}

export type ShownSection = NavSection & {
  tools: ShownTool[];
  /** Tools drawn in the section, grey ones included. */
  count: number;
};

/** The menu's sections as the brand sees them, hidden tools dropped (M6 a). */
export function shownSections(access: ToolAccess): ShownSection[] {
  return NAV_SECTIONS.map((section) => {
    const tools = shownTools(
      TAB_TOOLS[section.id].map((tool) => tool.id),
      access,
    );
    return { ...section, tools, count: tools.length };
  });
}

/** A default tab's tools as the brand sees them; Automatizaciones drops out where it is grey. */
export function shownTabTools(
  tab: LiveToolTab,
  access: ToolAccess,
): (ShownTool & { hintKey: string })[] {
  const tools: (ShownTool & { hintKey: string })[] = [];
  for (const entry of TAB_TOOLS[tab]) {
    const tool = TOOLS[entry.id];
    if (toolState(tool, access) === 'open')
      tools.push({ ...tool, state: 'open', hintKey: entry.hintKey });
  }
  return tools;
}

type SearchParamsLike = { get(key: string): string | null };

/**
 * Whether a tool is the page the person is on: the path, and every query param the tool's link
 * carries. `/organic?tab=planner` is Calendario only on the planner tab.
 */
export function isToolActive(tool: Tool, pathname: string, params: SearchParamsLike): boolean {
  if (tool.to.kind !== 'href') return false;
  const [path = '', query] = tool.to.href.split('?');
  if (query) {
    if (pathname !== path) return false;
    for (const [key, value] of new URLSearchParams(query)) {
      if (params.get(key) !== value) return false;
    }
    return true;
  }
  return pathname === path || pathname.startsWith(`${path}/`);
}

/**
 * The section holding the page the person is on, so its rail entry reads as current. A tool two
 * sections list (Optimizador) lights the one it was opened from, when that is known, else the
 * first that lists it.
 */
export function activeSectionOf(
  sections: readonly ShownSection[],
  pathname: string,
  params: SearchParamsLike,
  openedFrom: NavSectionId | null = null,
): NavSectionId | null {
  const holding = sections.filter((section) =>
    section.tools.some((tool) => isToolActive(tool, pathname, params)),
  );
  if (holding.length === 0) return null;
  return holding.find((section) => section.id === openedFrom)?.id ?? holding[0]?.id ?? null;
}

/** Whether a settings row is the page the person is on; «Todos los ajustes» only on /settings itself. */
export function isSettingsRowActive(row: SettingsRow, pathname: string): boolean {
  if (row.href === '/settings') return pathname === '/settings';
  return pathname === row.href || pathname.startsWith(`${row.href}/`);
}
