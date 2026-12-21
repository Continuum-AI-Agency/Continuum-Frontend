// The Organic Studio pane model: which of chat, canvas and planner are open, which one
// is expanded, and how that state round-trips through the URL and a remembered layout.
//
// The URL is a deep-link record of what the client already shows (history.replaceState,
// never a Next transition), so every function here is pure and the one writer at the
// bottom only touches the params this module owns. Legacy links keep working: the old
// `tab=planner` / `tab=agent` tabs and the planner and agent deep-link params all map
// onto panes.

export const STUDIO_PANES = ['chat', 'canvas', 'planner'] as const;
export type StudioPane = (typeof STUDIO_PANES)[number];

export type StudioLayout = {
  /** Open panes, always non-empty, always in canonical order (chat, canvas, planner). */
  panes: StudioPane[];
  /** A pane filling the whole studio while the others stay mounted and hidden. */
  expanded: StudioPane | null;
  /** Canvas and Planner share the space beside chat. Omit to show both side by side. */
  stage?: 'canvas' | 'planner';
};

export const DEFAULT_STUDIO_LAYOUT: StudioLayout = { panes: ['chat', 'canvas'], expanded: null };

export const ORGANIC_SECONDARY_TABS = ['metrics', 'explore', 'review', 'styles', 'rules'] as const;
export type OrganicSecondaryTab = (typeof ORGANIC_SECONDARY_TABS)[number];
export type OrganicView = 'studio' | OrganicSecondaryTab;

const PLANNER_DEEP_LINK_PARAMS = [
  'draftId',
  'edit',
  'view',
  'weekStart',
  'weekStartId',
  'composeTrendId',
] as const;

export function isStudioPane(value: unknown): value is StudioPane {
  return typeof value === 'string' && (STUDIO_PANES as readonly string[]).includes(value);
}

function canonical(panes: Iterable<StudioPane>): StudioPane[] {
  const set = new Set(panes);
  return STUDIO_PANES.filter((pane) => set.has(pane));
}

function normalize(layout: StudioLayout): StudioLayout {
  const panes = canonical(layout.panes);
  if (panes.length === 0) return DEFAULT_STUDIO_LAYOUT;
  const expanded = layout.expanded && panes.includes(layout.expanded) ? layout.expanded : null;
  const stage = layout.stage;
  return stage && panes.includes('canvas') && panes.includes('planner')
    ? { panes, expanded, stage }
    : { panes, expanded };
}

export function parseOrganicView(params: URLSearchParams): OrganicView {
  const tab = params.get('tab');
  return (ORGANIC_SECONDARY_TABS as readonly string[]).includes(tab ?? '')
    ? (tab as OrganicSecondaryTab)
    : 'studio';
}

/** Reads a remembered layout; anything malformed is treated as no memory. */
export function parseStoredLayout(raw: string | null): StudioLayout | null {
  if (!raw) return null;
  try {
    const value: unknown = JSON.parse(raw);
    if (!value || typeof value !== 'object') return null;
    const { panes, expanded, stage } = value as {
      panes?: unknown;
      expanded?: unknown;
      stage?: unknown;
    };
    if (!Array.isArray(panes)) return null;
    const valid = panes.filter(isStudioPane);
    if (valid.length === 0) return null;
    return normalize({
      panes: valid,
      expanded: isStudioPane(expanded) ? expanded : null,
      stage: stage === 'canvas' || stage === 'planner' ? stage : undefined,
    });
  } catch {
    return null;
  }
}

/** Panes a legacy deep link asks for, in the order of precedence. */
function legacyPanes(params: URLSearchParams): StudioPane[] {
  const wanted: StudioPane[] = [];
  const tab = params.get('tab');
  if (tab === 'agent' || params.has('sessionId')) wanted.push('chat');
  if (params.has('roomId')) wanted.push('canvas');
  if (tab === 'planner' || PLANNER_DEEP_LINK_PARAMS.some((key) => params.has(key))) {
    wanted.push('planner');
  }
  return wanted;
}

/**
 * Resolves the layout for a page load. Precedence: an explicit `panes` param, then a
 * legacy deep link merged into the remembered layout, then the remembered layout, then
 * the default.
 */
export function resolveStudioLayout(
  params: URLSearchParams,
  stored: StudioLayout | null,
): StudioLayout {
  const explicit = (params.get('panes') ?? '').split(',').filter(isStudioPane);
  const expandedParam = params.get('expanded');
  const expanded = isStudioPane(expandedParam) ? expandedParam : null;
  const stage = params.get('stage');
  if (explicit.length > 0)
    return normalize({
      panes: explicit,
      expanded,
      stage: stage === 'canvas' || stage === 'planner' ? stage : undefined,
    });

  const legacy = legacyPanes(params);
  if (legacy.length > 0) {
    return normalize({
      panes: [...(stored?.panes ?? []), ...legacy],
      expanded,
      stage: legacy.includes('planner') ? 'planner' : stored?.stage,
    });
  }
  if (stored) return normalize({ ...stored, expanded: expanded ?? stored.expanded });
  return normalize({ ...DEFAULT_STUDIO_LAYOUT, expanded });
}

/** The surface a deep link points at, so the shell can focus it on arrival. */
export function resolveInitialFocus(params: URLSearchParams, layout: StudioLayout): StudioPane {
  const legacy = legacyPanes(params);
  const focus = params.get('focus');
  if (isStudioPane(focus) && layout.panes.includes(focus)) return focus;
  if (legacy[0] && layout.panes.includes(legacy[0])) return legacy[0];
  return layout.expanded ?? layout.stage ?? layout.panes[0];
}

export type StudioLayoutAction =
  | { type: 'split' }
  | { type: 'open'; pane: StudioPane }
  | { type: 'close'; pane: StudioPane }
  | { type: 'toggle'; pane: StudioPane }
  | { type: 'expand'; pane: StudioPane | null }
  /** A surface asked for attention (agent, deep link): open it and make sure it is seen. */
  | { type: 'focus'; pane: StudioPane };

export function studioLayoutReducer(
  layout: StudioLayout,
  action: StudioLayoutAction,
): StudioLayout {
  switch (action.type) {
    case 'split':
      return { panes: layout.panes, expanded: null };
    case 'open':
      return normalize({ ...layout, panes: [...layout.panes, action.pane] });
    case 'close': {
      // The last pane cannot close: an empty studio is a dead end with no way back.
      if (layout.panes.length === 1 && layout.panes[0] === action.pane) return layout;
      return normalize({
        ...layout,
        panes: layout.panes.filter((pane) => pane !== action.pane),
        expanded: layout.expanded === action.pane ? null : layout.expanded,
      });
    }
    case 'toggle':
      return layout.panes.includes(action.pane)
        ? studioLayoutReducer(layout, { type: 'close', pane: action.pane })
        : studioLayoutReducer(layout, { type: 'open', pane: action.pane });
    case 'expand':
      if (action.pane === null) return { ...layout, expanded: null };
      return normalize({ ...layout, panes: [...layout.panes, action.pane], expanded: action.pane });
    case 'focus': {
      const panes = canonical([...layout.panes, action.pane]);
      const expanded = layout.expanded && layout.expanded !== action.pane ? null : layout.expanded;
      const stage = action.pane === 'chat' ? layout.stage : action.pane;
      return normalize({ panes, expanded, stage });
    }
  }
}

/** Drops panes this brand cannot open; a layout left empty falls back to the default. */
export function restrictLayout(
  layout: StudioLayout,
  available: readonly StudioPane[],
): StudioLayout {
  const allowed = layout.panes.filter((pane) => available.includes(pane));
  return normalize({
    ...layout,
    panes: allowed.length ? allowed : [available[0] ?? 'planner'],
  });
}

export function layoutsEqual(a: StudioLayout, b: StudioLayout): boolean {
  return (
    a.stage === b.stage && a.expanded === b.expanded && a.panes.join(',') === b.panes.join(',')
  );
}

export type StudioUrlState = {
  view?: OrganicView;
  layout?: StudioLayout;
  /** null removes the param. */
  roomId?: string | null;
  sessionId?: string | null;
};

/**
 * Merges studio state onto a search string. Unowned params survive in order. The legacy
 * `tab=planner|agent` values are dropped once the studio owns the view: the panes param
 * now records what they used to.
 */
export function buildStudioSearch(currentSearch: string, next: StudioUrlState): string {
  const params = new URLSearchParams(
    currentSearch.startsWith('?') ? currentSearch.slice(1) : currentSearch,
  );
  if (next.view !== undefined) {
    if (next.view === 'studio') params.delete('tab');
    else params.set('tab', next.view);
  }
  if (next.layout) {
    const layout = normalize(next.layout);
    params.set('panes', layout.panes.join(','));
    if (layout.stage) params.set('stage', layout.stage);
    else params.delete('stage');
    if (layout.expanded) params.set('expanded', layout.expanded);
    else params.delete('expanded');
    const tab = params.get('tab');
    if (tab === 'planner' || tab === 'agent') params.delete('tab');
  }
  for (const key of ['roomId', 'sessionId'] as const) {
    const value = next[key];
    if (value === undefined) continue;
    if (value === null) params.delete(key);
    else params.set(key, value);
  }
  return params.toString();
}

/** Records studio state in the address bar without a Next.js transition. */
export function writeStudioUrlState(next: StudioUrlState): void {
  if (typeof window === 'undefined') return;
  const search = buildStudioSearch(window.location.search, next);
  const url = `${window.location.pathname}${search ? `?${search}` : ''}${window.location.hash}`;
  if (url === `${window.location.pathname}${window.location.search}${window.location.hash}`) return;
  window.history.replaceState(window.history.state, '', url);
}

// The remembered layout is a cookie, not localStorage, so the server renders the panes
// the person left open and the first paint never reshuffles them.
export const STUDIO_LAYOUT_COOKIE = 'continuum-organic-studio';
const ONE_YEAR_SECONDS = 60 * 60 * 24 * 365;

/** Reads the cookie value whether or not the cookie reader already decoded it. */
export function parseLayoutCookie(value: string | undefined): StudioLayout | null {
  if (!value) return null;
  const direct = parseStoredLayout(value);
  if (direct) return direct;
  try {
    return parseStoredLayout(decodeURIComponent(value));
  } catch {
    return null;
  }
}

export function rememberLayout(layout: StudioLayout): void {
  if (typeof document === 'undefined') return;
  const value = encodeURIComponent(JSON.stringify(normalize(layout)));
  // biome-ignore lint/suspicious/noDocumentCookie: a one-key UI preference; the server reads it for first paint.
  document.cookie = `${STUDIO_LAYOUT_COOKIE}=${value}; path=/; max-age=${ONE_YEAR_SECONDS}; samesite=lax`;
}
