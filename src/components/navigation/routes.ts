import type { ProductCode } from '@continuum/contracts';
import {
  Activity,
  BellRing,
  BookOpen,
  CalendarDays,
  ChartColumn,
  Eye,
  FileText,
  Frame,
  Gauge,
  Hammer,
  House,
  type IconComponent,
  Images,
  MessageCircle,
  MessageSquare,
  Plug,
  Radio,
  Settings,
  ShieldCheck,
  Sprout,
  TrendingUp,
  Workflow,
} from '@/components/icons';

export type AppNavigationItem = {
  label: string;
  href: string;
  icon: IconComponent;
  quickTabs?: boolean;
  accentColor?: string;
  badge?: {
    label: string;
    tone?: 'green' | 'red' | 'blue' | 'violet';
  };
  description?: string;
  items?: {
    label: string;
    href: string;
    icon: IconComponent;
  }[];
  adminOnly?: boolean;
  // Greyed-out, non-interactive nav entry (e.g. not yet available).
  disabled?: boolean;
  // Renders a lock affordance on a disabled entry (coming-soon, gated surface).
  locked?: boolean;
  // A short muted word after the label ("until Feb 7"), and the sentence its tooltip says.
  note?: string;
  noteHint?: string;
  // User-facing explanation for why a disabled entry is inert (surfaced as a
  // tooltip + accessible name). Required reading for disabled items so they
  // never read as an unexplained dead affordance.
  disabledReason?: string;
  // The billing product the destination needs. A brand without it sees a lock on
  // the entry, but the link still goes to the page — which sends it to Billing.
  product?: ProductCode;
  // Any one of these opens the destination (Chat: either plan). Locked only without all of them.
  anyOfProducts?: readonly ProductCode[];
};

export type AppNavigationGroup = {
  label: string | null;
  items: AppNavigationItem[];
};

// Sub-routes for the Organic section. Shown as flat nested items under the
// "Organic" section header (Hessian-style), and reused as the parent's items
// for breadcrumb resolution. Labels are area-qualified so "Organic Analytics" never
// collides with a Performance + label when read outside its section header (breadcrumb,
// command palette, tooltip). The Organic agent lives in the chat now (one entry, below).
const ORGANIC_ITEMS: AppNavigationItem[] = [
  {
    label: 'Organic Analytics',
    href: '/organic?tab=metrics',
    icon: ChartColumn,
    accentColor: 'text-emerald-500',
    product: 'organic_agent',
  },
  {
    label: 'Calendar',
    href: '/organic?tab=planner',
    icon: CalendarDays,
    accentColor: 'text-emerald-500',
    product: 'organic_agent',
  },
  {
    label: 'Comment Rules',
    href: '/organic?tab=rules',
    icon: MessageSquare,
    accentColor: 'text-emerald-500',
  },
];

// Sub-routes for Performance +, in the order a person works. The chat has its own entry (below).
// "Dashboards" (/scale?tab=dashboard) is unfinished and stays out of the sidebar until it ships;
// the route still works for a direct link. Under the "Performance +" header the names need no
// area prefix, and none of them collides with an Organic + label.
const SCALE_ITEMS: AppNavigationItem[] = [
  {
    label: 'Optimizer',
    href: '/scale?tab=performance',
    icon: Gauge,
    accentColor: 'text-amber-500',
    product: 'paid_media',
  },
  {
    label: 'Reports',
    href: '/scale?tab=reports',
    icon: FileText,
    accentColor: 'text-amber-500',
    product: 'paid_media',
  },
];

/** Where a page draws its own controls into the app header, right of the module pill. Empty on
 *  every page that does not portal into it. */
export const APP_HEADER_MODULE_SLOT_ID = 'app-header-module-slot';

const HOME: AppNavigationItem = { label: 'Home', href: '/dashboard', icon: House };
// The chat, for paid and organic: its own page, opened by either plan. Jaina is only the engine's
// internal name; users see «Chat» (owner, 2026-12-31), and /jaina redirects here. It sits outside
// the product sections because it belongs to both.
const CHAT: AppNavigationItem = {
  label: 'Chat',
  href: '/chat',
  icon: MessageCircle,
  accentColor: 'text-violet-500',
  anyOfProducts: ['paid_media', 'organic_agent'],
};
// The same /dashboard, named for what it renders: a brand in the Live beta lands on Live there,
// every other brand on the classic Home. The Backend's allowlist decides which; the post-auth layout
// reads its answer and the nav swaps this entry in only when it says Live is on (`withLanding`).
const LIVE: AppNavigationItem = { label: 'Live', href: '/dashboard', icon: Radio };
// The old Inicio once Live is the home (owner, 2026-12-30): beside Live, for 30 days after the
// rollout switch, then gone (lib/live/rollout.ts). useNavigation adds the date it leaves.
export const CLASSIC_HOME_HREF = '/dashboard/classic';
const CLASSIC_HOME: AppNavigationItem = {
  label: 'Previous Home',
  href: CLASSIC_HOME_HREF,
  icon: House,
};
const CANVAS: AppNavigationItem = {
  label: 'Canvas',
  href: '/ai-studio',
  icon: Frame,
  accentColor: 'text-violet-500',
  product: 'studio',
};
const AUTOMATIONS: AppNavigationItem = {
  label: 'Automations',
  href: '/automations',
  icon: Workflow,
  accentColor: 'text-violet-500',
  description: 'Build and operate agent workflows.',
};
// A brand admin's own watches (plan 079). Outside the production app-admin gate Automations
// carries: the Backend's owner check is the gate.
const WATCHES: AppNavigationItem = {
  label: 'Ad watches',
  href: '/watches',
  icon: BellRing,
  accentColor: 'text-violet-500',
  description: 'Check ad performance on a schedule and review suggested changes.',
};
const LIBRARY: AppNavigationItem = {
  label: 'Library',
  href: '/library',
  icon: Images,
  accentColor: 'text-rose-500',
  description: 'Media library + competitor inspiration for your brand.',
};
const BRAND_SPY: AppNavigationItem = {
  label: 'Brand Spy',
  href: '/competitor-spy',
  icon: Eye,
  accentColor: 'text-cyan-500',
  description: 'Track competitor activity and creative signals.',
};

// Parent area entries — used by the flat list (breadcrumb + command palette).
// In the sidebar these render as section headers; the flat entries keep their
// canonical /organic and /scale hrefs so the breadcrumb resolves by pathname.
const ORGANIC: AppNavigationItem = {
  label: 'Organic +',
  href: '/organic',
  icon: Sprout,
  accentColor: 'text-emerald-500',
  items: ORGANIC_ITEMS,
};
const SCALE: AppNavigationItem = {
  label: 'Performance +',
  href: '/scale',
  icon: TrendingUp,
  accentColor: 'text-amber-500',
  items: SCALE_ITEMS,
};

// Forge — bring your own After Effects project.
//
// This slot was the locked `Developers` placeholder: an entry with no route behind it, greyed out
// for everyone. It now leads somewhere.
//
// Like every product destination it stays a live link: `product` only adds a lock for a brand
// without Performance Plus, and the page's ProductGate sends that brand to Billing. The gate that
// actually matters is on the server — a page-level redirect has never been a boundary.
const FORGE: AppNavigationItem = {
  label: 'Forge',
  href: '/forge',
  icon: Hammer,
  accentColor: 'text-orange-500',
  description: 'Turn an After Effects project into a template you can render.',
  product: 'paid_media',
};

// The canonical sidebar IA: the three PRODUCTS, each named the way it is sold.
//
// The sidebar used to be organised by internal area — "Scale", "Intelligence", "Storage" —
// which are words that exist inside the company and nowhere in a customer's head. The three
// products are Organic +, Performance + and Creative +, so those are the three sections, and
// every destination belongs to exactly one of them.
//
// Home and Automations stay unlabeled above: they are not a product, they are where you land
// and where cross-product workflows live.
//
// Brand Spy sits in Creative + because what it actually returns is competitor CREATIVE —
// the ads themselves, which feed briefs and angles. It informs paid decisions too, so if it
// reads better under Performance + it is a one-line move.
export const APP_NAVIGATION_GROUPS: AppNavigationGroup[] = [
  { label: null, items: [HOME, CHAT, AUTOMATIONS, WATCHES] },
  { label: 'Organic +', items: ORGANIC_ITEMS },
  { label: 'Performance +', items: SCALE_ITEMS },
  { label: 'Creative +', items: [CANVAS, LIBRARY, BRAND_SPY, FORGE] },
];

// Flat list of navigable areas for non-grouped consumers (breadcrumb, command
// palette). Parent areas only — sub-routes are reached from the sidebar.
export const APP_NAVIGATION: AppNavigationItem[] = [
  HOME,
  CHAT,
  CANVAS,
  AUTOMATIONS,
  WATCHES,
  ORGANIC,
  SCALE,
  LIBRARY,
  BRAND_SPY,
  FORGE,
];

export const APP_NAVIGATION_FOOTER: AppNavigationItem[] = [
  {
    label: 'Settings',
    href: '/settings',
    icon: Settings,
  },
  {
    label: 'Admin',
    href: '/admin',
    icon: ShieldCheck,
    adminOnly: true,
  },
];

/**
 * `items` with the landing entry named Live when the active brand has Live, untouched otherwise.
 * While the old Inicio is still offered (`classicHome`), it follows Live as its own entry.
 */
export function withLanding(
  items: readonly AppNavigationItem[],
  hasLive: boolean,
  classicHome = false,
): AppNavigationItem[] {
  return items.flatMap((item) => {
    if (!hasLive || item !== HOME) return [item];
    return classicHome ? [LIVE, CLASSIC_HOME] : [LIVE];
  });
}

type SearchParamsLike = { get(key: string): string | null };

/**
 * The area the header names for `pathname`: the navigation entry whose href is the path or a
 * parent of it, the same prefix rule `isRouteActive` applies (Home only on itself). Null when no
 * area owns the path. Matching exactly sent every sub-route of a module — /scale/approvals,
 * /scale/campaign-canvas — to the "Home" fallback (PP-DT-C-header-pill-says-home-on-scale-subroutes).
 * `hasLive` names /dashboard Live for a brand in the Live beta.
 */
export function headerRouteFor(pathname: string, hasLive = false): AppNavigationItem | null {
  const areas = withLanding([...APP_NAVIGATION, ...APP_NAVIGATION_FOOTER], hasLive);
  const noParams = { get: () => null };
  return (
    areas.find((area) => isRouteActive(pathname, noParams, area)) ??
    areas.flatMap((area) => area.items ?? []).find((item) => item.href === pathname) ??
    null
  );
}

// Active when the current location matches the item href. Dashboard matches
// only on exact equality; query-bearing hrefs require every param to match;
// otherwise the path matches exactly or as a parent prefix.
export function isRouteActive(
  currentPath: string,
  currentSearchParams: SearchParamsLike,
  item: { href: string },
): boolean {
  if (item.href === '/dashboard') {
    return currentPath === item.href;
  }

  if (item.href.includes('?')) {
    const [path, query] = item.href.split('?');
    const itemParams = new URLSearchParams(query);

    if (currentPath !== path) return false;

    for (const [key, value] of itemParams.entries()) {
      if (currentSearchParams.get(key) !== value) {
        return false;
      }
    }
    return true;
  }

  return currentPath === item.href || currentPath.startsWith(`${item.href}/`);
}

// A single page-specific action offered by the command palette. Each is a deep
// link into a real surface — the palette uses these to teach what is available
// from the page the user is currently on.
export type CommandSuggestion = {
  label: string;
  href: string;
  icon: IconComponent;
};

// Static route -> suggestions map keyed by top-level route. Intentionally
// backend-free: these are curated deep links, not search results. A
// backend-ranked universal command search (FEAT-023) is out of scope here;
// keep this map static and add routes as new surfaces ship.
const CONTEXTUAL_SUGGESTIONS: Record<string, CommandSuggestion[]> = {
  '/dashboard': [
    { label: 'Generate Brand Book', href: '/settings/brand-intelligence', icon: BookOpen },
    { label: 'Connect Meta', href: '/settings/integrations', icon: Plug },
    { label: 'Create reel plan', href: '/organic?tab=planner', icon: CalendarDays },
    { label: 'Analyze ROAS drop', href: '/scale?tab=dashboard', icon: Activity },
  ],
  '/goals': [
    { label: 'Ask in Chat', href: '/chat', icon: MessageCircle },
    { label: 'Open media Library', href: '/library', icon: Images },
  ],
  '/organic': [
    { label: 'Create reel plan', href: '/organic?tab=planner', icon: CalendarDays },
    { label: 'Ask in Chat', href: '/chat', icon: MessageCircle },
    { label: 'Review Organic Analytics', href: '/organic?tab=metrics', icon: ChartColumn },
  ],
  '/scale': [
    { label: 'Ask in Chat', href: '/chat', icon: MessageCircle },
    { label: 'Analyze ROAS drop', href: '/scale?tab=dashboard', icon: Activity },
    { label: 'Optimize campaigns', href: '/scale?tab=performance', icon: Gauge },
  ],
  '/ai-studio': [
    { label: 'Open media Library', href: '/library', icon: Images },
    { label: 'Create reel plan', href: '/organic?tab=planner', icon: CalendarDays },
  ],
  '/library': [
    { label: 'Open Canvas', href: '/ai-studio', icon: Frame },
    { label: 'Open content Calendar', href: '/organic?tab=planner', icon: CalendarDays },
  ],
  '/settings': [
    { label: 'Generate Brand Book', href: '/settings/brand-intelligence', icon: BookOpen },
    { label: 'Connect Meta', href: '/settings/integrations', icon: Plug },
    {
      label: 'Manage knowledge base',
      href: '/settings/brand-intelligence#knowledge',
      icon: BookOpen,
    },
  ],
  '/competitor-spy': [
    { label: 'Analyze ROAS drop', href: '/scale?tab=dashboard', icon: Activity },
    { label: 'Create reel plan', href: '/organic?tab=planner', icon: CalendarDays },
  ],
};

// Resolve the suggestions for the current pathname by longest-matching route
// prefix (so nested paths like /scale/approvals inherit the Scale set). Returns
// an empty list for routes with no curated suggestions.
export function getContextualSuggestions(currentPath: string): CommandSuggestion[] {
  const matchedPrefix = Object.keys(CONTEXTUAL_SUGGESTIONS)
    .filter((prefix) => currentPath === prefix || currentPath.startsWith(`${prefix}/`))
    .sort((a, b) => b.length - a.length)[0];

  return matchedPrefix ? CONTEXTUAL_SUGGESTIONS[matchedPrefix] : [];
}
