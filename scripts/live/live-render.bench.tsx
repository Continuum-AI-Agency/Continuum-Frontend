/**
 * Live render bench (lane D) — run by scripts/live/fe-render.bench.ts under `bun test` from
 * Continuum-Frontend, so the happy-dom preload applies.
 *
 * Renders the real Live page (LiveShell: header, its menu, canvas rail, Now, Sessions, composer) and
 * the real module frames / archetype bodies, with the canvas, canvases and sessions RECORDED from
 * the Backend Live service reading a beta brand (Continuum-Backend/scripts/live/record-render-fixtures.ts). Asserts:
 *   - the recording is a contract-valid /api/live answer with real variety in it;
 *   - the zone solver never overlaps, caps the rail and shelves aged modules, for the recorded
 *     canvas and for hundreds of mixes drawn from the recorded modules;
 *   - the rendered page in es and en: every module drawn in its zone, honest envelope states,
 *     origin chips, labels from the real message catalogs;
 *   - Sessions: the list, the module counts, an opened session's own modules;
 *   - realtime: a broadcast row transforms its module in place (same DOM node), a truncated row
 *     refetches, a saved canvas opens;
 *   - V2: the agency tools sheet opens its four views from the header, and the client view (F40)
 *     takes every agency surface off the page (header tools, rail, brief, Sessions, chat, and each
 *     frame's menu, Recipe, suggestion and share controls) and puts it back when switched off.
 * Two boundaries are stood in for, and only these: the HTTP client answers the recorded /api/live
 * responses (any other route answers 404, "not deployed"), and the realtime transport is captured
 * so the bench can deliver rows the way the trigger would.
 */

import { afterEach, describe, expect, mock, test } from 'bun:test';
import {
  LIVE_AGING_TURNS,
  LIVE_CATALOG,
  LIVE_RAIL_MAX,
  LIVE_REALTIME_TABLE_KEY,
  LIVE_REALTIME_TRUNCATED_KEY,
  LIVE_SHELF_TURNS,
  type LiveCanvas,
  type LiveModule,
  type LiveSession,
  liveCanvasesResponseSchema,
  liveClientView,
  liveModuleToRow,
  liveNowResponseSchema,
  liveSessionsResponseSchema,
} from '@continuum/contracts';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import type { ReactNode } from 'react';
import recording from './fixtures/live-recorded.json';

// ---------------------------------------------------------------------------------------------
// The two stand-ins: HTTP answers from the recording, realtime captured.

type Subscription = {
  topic: string;
  bindings: ReadonlyArray<{
    event: string;
    onRow: (
      row: Record<string, unknown>,
      meta: { eventType: 'INSERT' | 'UPDATE' | 'DELETE'; old: Record<string, unknown> },
    ) => void;
  }>;
  onSubscribed?: () => void | Promise<void>;
};
const subscriptions: Subscription[] = [];
/** Every binding of every subscriber on the brand's topic: the page and the inbox counter share it. */
const topicBindings = () =>
  subscriptions
    .filter((subscription) => subscription.topic === `live:${recording.brandId}`)
    .flatMap((subscription) => subscription.bindings);
mock.module('@/lib/supabase/realtime', () => ({
  subscribeToRowBroadcasts: (subscription: Subscription) => {
    subscriptions.push(subscription);
    return () => {
      const index = subscriptions.indexOf(subscription);
      if (index >= 0) subscriptions.splice(index, 1);
    };
  },
}));

// The agency sheet switches brands through the app's active-brand context, which this page-level
// render does not mount; entering a brand is the portfolio's own test (agency.render.test.tsx).
mock.module('@/hooks/useSwitchBrand', () => ({
  useSwitchBrand: () => async (brandId: string) => ({
    switched: false,
    prevBrandId: brandId,
    redirected: false,
  }),
}));

const now = liveNowResponseSchema.parse(recording.now);
const savedCanvas = liveNowResponseSchema.parse(recording.savedCanvas);
const canvases = liveCanvasesResponseSchema.parse(recording.canvases).canvases;
const sessions = liveSessionsResponseSchema.parse({ sessions: recording.sessions }).sessions;
const BRAND_ID = recording.brandId;

const calls: string[] = [];
class NotDeployed extends Error {
  status = 404;
}
mock.module('@/lib/api/http', () => {
  const request = async (options: {
    path: string;
    method?: string;
    schema?: { parse: (v: unknown) => unknown };
  }) => {
    const method = options.method ?? 'GET';
    const path = options.path.split('?')[0] ?? '';
    calls.push(`${method} ${path}`);
    let body: unknown;
    if (method === 'GET' && path === '/api/live/now') body = now;
    else if (method === 'GET' && path === '/api/live/canvases') body = { canvases };
    else if (method === 'GET' && path === '/api/live/sessions') body = { sessions };
    else if (method === 'GET' && path === `/api/live/canvases/${savedCanvas.canvas.id}`)
      body = savedCanvas;
    else throw new NotDeployed(`${method} ${path} is not served by the bench`);
    return options.schema ? options.schema.parse(body) : body;
  };
  return { request, http: { request } };
});

const { LiveShell } = await import('@/components/live/shell/LiveShell');
const { LiveCanvasView } = await import('@/components/live/now/LiveCanvasView');
const { LiveContextProvider } = await import('@/components/live/shell/LiveContext');
const { AllModulesView } = await import('@/components/live/shell/AllModulesView');
const { layoutProblems, layoutRects, solveLiveLayout } = await import(
  '@/components/live/layout/solver'
);
const { liveQueryKeys } = await import('@/lib/live/cache');

// ---------------------------------------------------------------------------------------------
// Real message catalogs, every namespace, per locale. A missing key fails the render.

const NAMESPACES = [
  'common',
  'navigation',
  'auth',
  'settings',
  'onboarding',
  'organic',
  'scale',
  'library',
  'forge',
  'studio',
  'automations',
  'admin',
  'dashboard',
  'public',
  'competitor',
] as const;
type Locale = 'en' | 'es';
const messagesFor = async (locale: Locale) =>
  Object.fromEntries(
    await Promise.all(
      NAMESPACES.map(async (ns) => [
        ns,
        (await import(`../../messages/${ns}/${locale}.json`)).default,
      ]),
    ),
  ) as Record<string, Record<string, string>>;
const MESSAGES = { en: await messagesFor('en'), es: await messagesFor('es') };
const dash = (locale: Locale, key: string) => {
  const value = MESSAGES[locale].dashboard?.[key];
  if (!value) throw new Error(`dashboard.${key} missing for ${locale}`);
  return value;
};

function client(): QueryClient {
  return new QueryClient({
    defaultOptions: {
      queries: { retry: false, staleTime: Number.POSITIVE_INFINITY },
      mutations: { retry: false },
    },
  });
}

function Providers({
  locale,
  queryClient,
  children,
}: {
  locale: Locale;
  queryClient: QueryClient;
  children: ReactNode;
}) {
  return (
    <QueryClientProvider client={queryClient}>
      <NextIntlClientProvider
        locale={locale}
        timeZone="UTC"
        messages={MESSAGES[locale]}
        onError={(error) => {
          throw error;
        }}
      >
        {children}
      </NextIntlClientProvider>
    </QueryClientProvider>
  );
}

function renderShell(locale: Locale, queryClient = client(), initialNow = now) {
  queryClient.setQueryData(liveQueryKeys.canvases(BRAND_ID), { canvases });
  queryClient.setQueryData(liveQueryKeys.sessions(BRAND_ID), { sessions });
  const view = render(
    <Providers locale={locale} queryClient={queryClient}>
      <LiveShell
        brandId={BRAND_ID}
        brandName="Brand A"
        userId={recording.userId}
        adAccountId={null}
        initialNow={initialNow}
      />
    </Providers>,
  );
  return { view, queryClient };
}

const visible = (modules: readonly LiveModule[]) => modules.filter((m) => m.state !== 'removed');
const moduleEls = (root: HTMLElement) =>
  Array.from(root.querySelectorAll<HTMLElement>('[data-testid="live-module"]'));

afterEach(() => {
  cleanup();
  subscriptions.length = 0;
  calls.length = 0;
});

// ---------------------------------------------------------------------------------------------

describe('the recording is a real, varied /api/live answer', () => {
  test('Now, canvases and sessions parse against the contracts', () => {
    expect(now.canvas.brandId).toBe(BRAND_ID);
    expect(visible(now.modules).length).toBeGreaterThanOrEqual(5);
    expect(canvases.some((c) => c.kind === 'saved')).toBe(true);
    expect(sessions.length).toBeGreaterThan(0);
  });

  test('it holds several origins, a non-ready envelope and modules a session produced', () => {
    const origins = new Set(now.modules.map((m) => m.origin));
    expect(origins.size).toBeGreaterThanOrEqual(2);
    expect(now.modules.some((m) => m.envelope.status !== 'ready')).toBe(true);
    expect(now.modules.some((m) => m.sessionRef !== null)).toBe(true);
    expect(sessions.some((s) => s.moduleCount > 0)).toBe(true);
  });
});

describe('zone solver', () => {
  test('the recorded canvas: no overlap, headline is the canvas order head, rail capped', () => {
    const layout = solveLiveLayout(now.modules, {
      order: now.canvas.moduleIds,
      canvasTurn: now.canvas.turn,
    });
    expect(layoutProblems(layout)).toEqual([]);
    expect(layout.headline?.id).toBe(now.canvas.moduleIds[0]);
    expect(layout.rail.length).toBeLessThanOrEqual(LIVE_RAIL_MAX);
    const railZoned = now.modules.filter((m) => m.zone === 'rail').map((m) => m.id);
    expect(layout.rail.map((p) => p.id).sort()).toEqual(railZoned.slice(0, LIVE_RAIL_MAX).sort());
    expect(layoutRects(layout).length).toBe(visible(now.modules).length);
  });

  test('400 module mixes drawn from the recorded modules never overlap', () => {
    let seed = 7;
    const next = () => {
      seed = (seed * 1103515245 + 12345) & 0x7fffffff;
      return seed / 0x7fffffff;
    };
    const sizes = ['S', 'M', 'L', 'XL'] as const;
    const zones = ['focus', 'rail', 'shelf'] as const;
    let checked = 0;
    for (let mix = 0; mix < 400; mix += 1) {
      const count = 1 + Math.floor(next() * 30);
      const modules: LiveModule[] = Array.from({ length: count }, (_, i) => {
        const base = now.modules[Math.floor(next() * now.modules.length)] as LiveModule;
        return {
          ...base,
          id: `${base.id.slice(0, 24)}${(mix * 100 + i).toString(16).padStart(12, '0')}`,
          size: sizes[Math.floor(next() * sizes.length)] ?? 'M',
          zone: zones[Math.floor(next() * zones.length)] ?? 'focus',
          pinned: next() < 0.15,
          locked: next() < 0.05,
          state: next() < 0.08 ? 'removed' : base.state,
          turn: Math.floor(next() * 12),
        };
      });
      const order = next() < 0.5 ? modules.map((m) => m.id).reverse() : undefined;
      const layout = solveLiveLayout(modules, { canvasTurn: 12, order });
      expect(layoutProblems(layout)).toEqual([]);
      expect(layout.rail.length).toBeLessThanOrEqual(LIVE_RAIL_MAX);
      expect(layoutRects(layout).length).toBe(visible(modules).length);
      checked += 1;
    }
    expect(checked).toBe(400);
  });

  test('ageing: modules age, then shelve; the headline, pinned and locked ones never do', () => {
    const aging = solveLiveLayout(now.modules, {
      order: now.canvas.moduleIds,
      canvasTurn: now.canvas.turn + LIVE_AGING_TURNS,
    });
    const head = now.canvas.moduleIds[0];
    const exempt = (id: string) => {
      const module = now.modules.find((m) => m.id === id);
      return !module || module.pinned || module.locked || id === head;
    };
    const ageing = [...aging.focus, ...aging.rail].filter((p) => !exempt(p.id));
    expect(ageing.length).toBeGreaterThan(0);
    expect(ageing.every((p) => p.state === 'aging')).toBe(true);
    expect(aging.headline?.state).toBe('active');
    const shelved = solveLiveLayout(now.modules, {
      order: now.canvas.moduleIds,
      canvasTurn: now.canvas.turn + LIVE_SHELF_TURNS + 1,
    });
    const keep = now.modules.filter((m) => m.pinned || m.locked || m.id === head).length;
    expect(shelved.shelf.length).toBe(visible(now.modules).length - keep);
    expect(shelved.headline?.id).toBe(head);
    expect(layoutProblems(shelved)).toEqual([]);
    const locked = solveLiveLayout(now.modules, {
      order: now.canvas.moduleIds,
      canvasTurn: now.canvas.turn + LIVE_SHELF_TURNS + 1,
      canvasLocked: true,
    });
    expect(locked.shelf.length).toBe(now.modules.filter((m) => m.zone === 'shelf').length);
  });
});

for (const locale of ['en', 'es'] as const) {
  describe(`the Live page renders the recorded canvas (${locale})`, () => {
    test('header, its menu, canvas rail and every module in its zone', async () => {
      const { view } = renderShell(locale);
      expect(screen.getByRole('heading', { level: 1 }).textContent).toBe(
        dash(locale, 'live_title'),
      );
      // The demo's one header line: brand · canvas, then the tools; Sessions, saving and the
      // gallery are entries of the "…" menu, not tabs or sidebar buttons.
      expect(screen.getByTestId('live-header-title').textContent).toBe(
        `Brand A · ${dash(locale, 'live_canvases_now')}`,
      );
      expect(screen.queryAllByRole('tab')).toHaveLength(0);
      const menu = screen.getByTestId('live-header-menu-panel');
      expect(within(menu).getByTestId('live-menu-sessions').textContent).toBe(
        dash(locale, 'live_tab_sessions'),
      );
      expect(within(menu).getByTestId('live-menu-save').textContent).toBe(
        dash(locale, 'live_canvases_save_title'),
      );
      expect(within(menu).getByTestId('live-all-modules-link').textContent).toBe(
        dash(locale, 'live_canvases_all_modules'),
      );
      expect(screen.getByTestId('live-canvas-now').textContent).toContain(
        dash(locale, 'live_canvases_now'),
      );
      // The sidebar is Ahora and the saved canvases, nothing else.
      const sidebar = screen.getByTestId('live-canvas-rail');
      expect(within(sidebar).queryByTestId('live-all-modules-link')).toBeNull();
      expect(within(sidebar).queryByTestId('live-canvas-save')).toBeNull();
      expect(within(sidebar).queryAllByRole('link')).toHaveLength(0);
      for (const canvas of canvases.filter((c) => c.kind === 'saved')) {
        expect(within(screen.getByTestId('live-canvas-rail')).getByText(canvas.name)).toBeTruthy();
        expect(within(screen.getByTestId('live-canvas-chips')).getByText(canvas.name)).toBeTruthy();
      }

      await waitFor(() =>
        expect(moduleEls(view.container).length).toBe(visible(now.modules).length),
      );
      for (const module of visible(now.modules)) {
        const el = view.container.querySelector(
          `[data-testid="live-module"][data-module-id="${module.id}"]`,
        );
        expect(el?.textContent).toContain(module.title);
        expect(el?.getAttribute('data-envelope')).toBe(module.envelope.status);
        const chip = el?.querySelector('[data-testid="live-origin-chip"]');
        expect(chip?.textContent).toBe(dash(locale, `live_origin_${module.origin}`));
      }
      const headline = screen.getByTestId('live-zone-headline');
      expect(
        within(headline).getAllByTestId('live-module')[0]?.getAttribute('data-module-id'),
      ).toBe(now.canvas.moduleIds[0]);
      const rail = view.container.querySelector('[data-testid="live-zone-rail"]');
      expect(
        rail ? within(rail as HTMLElement).getAllByTestId('live-module').length : 0,
      ).toBeLessThanOrEqual(LIVE_RAIL_MAX);
      // Honest states: a non-ready envelope is named, never drawn as a figure.
      const notReady = now.modules.filter((m) => m.envelope.status !== 'ready');
      for (const module of notReady) {
        const el = view.container.querySelector(
          `[data-module-id="${module.id}"] [data-testid="live-status-badge"]`,
        );
        expect(el?.textContent).toBe(dash(locale, `live_module_status_${module.envelope.status}`));
      }
      // Cells never share a grid cell in the DOM either: read the placements the grid drew.
      const cells = Array.from(
        view.container.querySelectorAll<HTMLElement>('[data-testid="live-cell"]'),
      );
      const taken = new Set<string>();
      for (const cell of cells) {
        const zone = cell.dataset.zone ?? '';
        const col = Number(cell.dataset.col);
        const span = Number(cell.dataset.span);
        const row = Number(cell.dataset.row);
        for (let c = col; c < col + span; c += 1) {
          const key = `${zone}:${row}:${c}`;
          expect(taken.has(key)).toBe(false);
          taken.add(key);
        }
      }
    });

    test('Sessions: the list, module counts, and an opened session shows its own modules', async () => {
      const { view } = renderShell(locale);
      fireEvent.click(screen.getByTestId('live-menu-sessions'));
      expect(screen.getByTestId('live-header-title').textContent).toBe(
        `Brand A · ${dash(locale, 'live_tab_sessions')}`,
      );
      await waitFor(() =>
        expect(screen.getAllByTestId('live-session-row').length).toBe(sessions.length),
      );
      const fed = sessions.find((s) => s.moduleCount > 0) as LiveSession;
      const row = view.container.querySelector<HTMLElement>(
        `[data-testid="live-session-row"][data-session-id="${fed.id}"]`,
      );
      expect(row).toBeTruthy();
      const count =
        row?.querySelector('[data-testid="live-session-module-count"]')?.textContent ?? '';
      expect(count).toContain(String(fed.moduleCount));
      expect(count).toContain(
        fed.moduleCount === 1
          ? locale === 'es'
            ? 'módulo'
            : 'module'
          : locale === 'es'
            ? 'módulos'
            : 'modules',
      );
      fireEvent.click(row as HTMLElement);
      const detail = await screen.findByTestId('live-session-detail');
      const own = now.modules.filter(
        (m) => m.sessionRef?.sessionId === fed.id && m.state !== 'removed',
      );
      expect(own.length).toBe(fed.moduleCount);
      await waitFor(() =>
        expect(within(detail).getAllByTestId('live-module').length).toBe(own.length),
      );
      expect(screen.getByText(dash(locale, 'live_sessions_back'))).toBeTruthy();
      // Sessions has a clear way back to the canvas.
      const back = screen.getByTestId('live-sessions-back');
      expect(back.textContent).toBe(dash(locale, 'live_canvases_back_to_now'));
      fireEvent.click(back);
      expect(screen.queryByTestId('live-sessions-view')).toBeNull();
      expect(screen.getByTestId('live-now-view')).toBeTruthy();
    });
  });
}

describe('the Live tools are mounted on the page', () => {
  test('header tools, the Recipe on every module, the chat box, and point-and-ask reaching the chat', async () => {
    const { view } = renderShell('es');
    const tools = screen.getByTestId('live-header-tools');
    for (const id of [
      'inbox-counter',
      'watchman-button',
      'context-meter-button',
      // V2: the competition wall (F27), the brand's dates (F33), the agency tools (F41–F44, F38).
      'competition-button',
      'brand-dates-button',
      'agency-tools-button',
    ]) {
      expect(within(tools).getByTestId(id)).toBeTruthy();
    }
    await waitFor(() => expect(moduleEls(view.container).length).toBe(visible(now.modules).length));
    // Every module sits inside its Recipe glow (F07); every full one carries its Recipe (F03),
    // which says nothing here because the bench serves no Recipe route.
    expect(view.container.querySelectorAll('[data-testid="recipe-highlight"]').length).toBe(
      moduleEls(view.container).length,
    );
    expect(screen.getByTestId('live-chat-form')).toBeTruthy();
    expect(screen.getByTestId('live-now-brief')).toBeTruthy();

    // Point at a ready ranked row (F05), ask about it: the scope is asked for, then the router.
    const mark = view.container.querySelector<HTMLElement>(
      '[data-archetype="ranked_list"][data-envelope="ready"] [data-live-select]',
    );
    expect(mark).toBeTruthy();
    calls.length = 0;
    await act(async () => {
      fireEvent.click(mark as HTMLElement);
    });
    const field = await screen.findByTestId('live-ask-field');
    fireEvent.change(within(field).getByPlaceholderText('Preguntar sobre esto'), {
      target: { value: '¿Por qué está arriba?' },
    });
    await act(async () => {
      fireEvent.submit(field.querySelector('form') as HTMLFormElement);
    });
    await waitFor(() => expect(calls).toContain('POST /api/live/route'));
    expect(calls).toContain('POST /api/live/ask/scope');
    const turn = await screen.findByTestId('live-chat-turn');
    expect(turn.textContent).toContain('¿Por qué está arriba?');
    expect(within(turn).getByTestId('live-chat-selection')).toBeTruthy();
  });
});

describe('V2: the agency tools and the client view on the real page', () => {
  test('the header opens the agency sheet with its Brands, Handoff, Rule, Call, Live call and Network views', async () => {
    renderShell('es');
    fireEvent.click(
      within(screen.getByTestId('live-header-tools')).getByTestId('agency-tools-button'),
    );
    const sheet = await screen.findByRole('dialog');
    const tabs = within(sheet).getAllByRole('tab');
    // V3 adds a call in progress (F38) and the network benchmarks (F42), both agency-only.
    expect(tabs.map((tab) => tab.textContent)).toEqual([
      'Marcas',
      'Traspaso',
      'Regla',
      'Llamada',
      'En vivo',
      'Red',
    ]);
    fireEvent.click(within(sheet).getByRole('tab', { name: 'Regla' }));
    expect((await within(sheet).findAllByLabelText('Regla hablada')).length).toBeGreaterThan(0);
    fireEvent.click(within(sheet).getByRole('tab', { name: 'Llamada' }));
    expect(await within(sheet).findByText('Sesión desde una llamada')).toBeTruthy();
    expect(within(sheet).getByTestId('call-file-pick').textContent).toContain('Subir archivo');
  });

  // Agency surfaces by test id: none may be on the page in the client view.
  const AGENCY_TEST_IDS = [
    'inbox-counter',
    'watchman-button',
    'connection-lights',
    'context-meter-button',
    'brand-dates-button',
    'agency-tools-button',
    // V3: the trend radar, live listening and the remake drop zone are the team's.
    'trends-button',
    'listening-button',
    'remake-dropzone',
    // V3.1: the header's remake entry, the chat toggle and the sidebar are the team's too.
    'live-menu-remake',
    'live-chat-toggle',
    'live-sidebar',
    'live-menu-sessions',
    'live-menu-save',
    'live-all-modules-link',
    'live-canvas-rail',
    'live-canvas-chips',
    'live-now-brief',
    'since-last-visit',
    'suggested-questions',
    'recipe-bar',
    'recipe-bar-loading',
    'module-suggestion',
    'module-connection-notice',
    'funnel-sales-offer',
    'live-module-share-controls',
    'live-module-visibility',
    'live-explain-toggle',
    'live-share',
    'live-pulse',
    'live-canvas-visibility',
  ] as const;

  for (const locale of ['en', 'es'] as const) {
    test(`the client view hides every agency surface and the switch brings them back (${locale})`, async () => {
      // Mark every module client-visible: the client view then draws exactly the client-safe ones.
      const marked = {
        ...now,
        modules: now.modules.map((module) => ({ ...module, visibility: 'client' as const })),
      };
      const clientSafe = liveClientView(visible(marked.modules), locale);
      expect(clientSafe.length).toBeGreaterThan(0);
      const { view } = renderShell(locale, client(), marked);
      await waitFor(() =>
        expect(moduleEls(view.container).length).toBe(visible(now.modules).length),
      );
      // The agency view carries its tools.
      expect(screen.getByTestId('inbox-counter')).toBeTruthy();
      expect(screen.getByTestId('live-menu-sessions')).toBeTruthy();
      expect(screen.getByTestId('live-canvas-rail')).toBeTruthy();
      expect(screen.getByTestId('trends-button')).toBeTruthy();
      expect(screen.getByTestId('listening-button')).toBeTruthy();
      // V3.1: the remake gesture is a header-menu entry (and a drop on the canvas); a module's
      // share controls live in its "…" menu.
      expect(screen.getByTestId('live-menu-remake')).toBeTruthy();
      expect(screen.getByTestId('live-chat-toggle')).toBeTruthy();
      const menus = screen.getAllByLabelText(dash(locale, 'live_module_menu'));
      expect(menus.length).toBeGreaterThan(0);
      act(() => {
        fireEvent.click(menus[0] as HTMLElement);
      });
      expect((await screen.findAllByTestId('live-module-share-controls')).length).toBeGreaterThan(
        0,
      );
      act(() => {
        fireEvent.keyDown(document.activeElement ?? document.body, { key: 'Escape' });
      });
      expect(screen.getByTestId('live-chat-form').closest('[hidden]')).toBeNull();

      const toggle = screen.getByTestId('live-client-view').querySelector('[role="switch"]');
      if (!toggle) throw new Error('no client view switch');
      act(() => {
        fireEvent.click(toggle);
      });
      await waitFor(() => expect(moduleEls(view.container).length).toBe(clientSafe.length));

      for (const id of AGENCY_TEST_IDS) expect(screen.queryAllByTestId(id)).toHaveLength(0);
      expect(screen.queryAllByLabelText(dash(locale, 'live_module_menu'))).toHaveLength(0);
      // The chat keeps its conversation but is off the page.
      expect(screen.getByTestId('live-chat-form').closest('[hidden]')).toBeTruthy();
      // What a client may see stays: the title, the competition wall, Present, the way back.
      expect(screen.getByRole('heading', { level: 1 }).textContent).toBe(
        dash(locale, 'live_title'),
      );
      expect(screen.getByTestId('competition-button')).toBeTruthy();
      expect(screen.getByTestId('live-present')).toBeTruthy();
      expect(screen.getByTestId('live-client-view')).toBeTruthy();
      for (const el of moduleEls(view.container)) {
        expect(el.getAttribute('data-client-view')).toBe('true');
        const explained = el.querySelector('[data-testid="live-explained-module"]');
        if (el.querySelector('[data-testid="live-module-body"]'))
          expect(explained?.getAttribute('data-explain-level')).toBe('client');
        // Nothing in a client frame offers to act: no row action, no envelope fix. An unavailable
        // read keeps its Retry (an `op: refresh`, a re-read that writes nothing).
        expect(el.querySelectorAll('[data-action-kind]:not([data-action-kind="op"])')).toHaveLength(
          0,
        );
      }

      act(() => {
        fireEvent.click(toggle);
      });
      await waitFor(() =>
        expect(moduleEls(view.container).length).toBe(visible(now.modules).length),
      );
      expect(screen.getByTestId('inbox-counter')).toBeTruthy();
      expect(screen.getByTestId('live-menu-sessions')).toBeTruthy();
      expect(screen.getByTestId('live-canvas-rail')).toBeTruthy();
      expect(screen.getByTestId('live-chat-form').closest('[hidden]')).toBeNull();
    });
  }
});

describe('realtime keeps the page live', () => {
  test('a broadcast row transforms its module in place; a truncated row refetches', async () => {
    const { view } = renderShell('en');
    await waitFor(() => expect(subscriptions.length).toBeGreaterThan(0));
    // One topic per brand: every subscriber on the page (canvas tail, inbox counter) shares it.
    expect(new Set(subscriptions.map((subscription) => subscription.topic))).toEqual(
      new Set([`live:${BRAND_ID}`]),
    );
    const target = visible(now.modules).find((m) => m.id !== now.canvas.moduleIds[0]) as LiveModule;
    const before = view.container.querySelector(
      `[data-testid="live-module"][data-module-id="${target.id}"]`,
    );
    expect(before).toBeTruthy();
    const updatedAt = new Date(Date.parse(target.updatedAt) + 60_000).toISOString();
    const row = {
      ...liveModuleToRow({ ...target, title: `${target.title} (re-read)` }),
      created_at: target.createdAt,
      updated_at: updatedAt,
      seq: target.seq + 1,
      [LIVE_REALTIME_TABLE_KEY]: 'live_modules',
    };
    act(() => {
      for (const binding of topicBindings()) binding.onRow(row, { eventType: 'UPDATE', old: {} });
    });
    await waitFor(() => expect(view.container.textContent).toContain(`${target.title} (re-read)`));
    const after = view.container.querySelector(
      `[data-testid="live-module"][data-module-id="${target.id}"]`,
    );
    expect(after).toBe(before);
    expect(moduleEls(view.container).length).toBe(visible(now.modules).length);

    // An older row (lower seq) never steps the module back.
    act(() => {
      for (const binding of topicBindings()) {
        binding.onRow(
          { ...row, title: 'stale', seq: target.seq - 1 },
          { eventType: 'UPDATE', old: {} },
        );
      }
    });
    expect(view.container.textContent).not.toContain('stale');

    calls.length = 0;
    act(() => {
      for (const binding of topicBindings()) {
        binding.onRow(
          {
            id: target.id,
            brand_id: BRAND_ID,
            [LIVE_REALTIME_TABLE_KEY]: 'live_modules',
            [LIVE_REALTIME_TRUNCATED_KEY]: true,
          },
          { eventType: 'UPDATE', old: {} },
        );
      }
    });
    await waitFor(() => expect(calls).toContain('GET /api/live/now'));
  });

  test('a removed module leaves the canvas', async () => {
    const { view } = renderShell('en');
    await waitFor(() => expect(subscriptions.length).toBeGreaterThan(0));
    const target = visible(now.modules).at(-1) as LiveModule;
    const row = {
      ...liveModuleToRow({ ...target, state: 'removed' }),
      created_at: target.createdAt,
      updated_at: target.updatedAt,
      seq: target.seq + 5,
      [LIVE_REALTIME_TABLE_KEY]: 'live_modules',
    };
    act(() => {
      for (const binding of topicBindings()) binding.onRow(row, { eventType: 'UPDATE', old: {} });
    });
    await waitFor(() =>
      expect(moduleEls(view.container).length).toBe(visible(now.modules).length - 1),
    );
  });
});

describe('canvases and the shelf', () => {
  test('opening the saved canvas reads it and names it locked', async () => {
    const { view } = renderShell('es');
    const saved = canvases.find((c) => c.kind === 'saved') as LiveCanvas;
    fireEvent.click(within(screen.getByTestId('live-canvas-rail')).getByText(saved.name));
    await waitFor(() => expect(calls).toContain(`GET /api/live/canvases/${saved.id}`));
    await waitFor(() =>
      expect(moduleEls(view.container).length).toBe(visible(savedCanvas.modules).length),
    );
    if (saved.locked)
      expect(view.container.textContent).toContain(dash('es', 'live_canvases_locked_note'));
    expect(screen.getByTestId('live-header-title').textContent).toBe(`Brand A · ${saved.name}`);
  });

  test('aged modules render on the shelf, compact', async () => {
    const queryClient = client();
    const canvasTurn = now.canvas.turn + LIVE_SHELF_TURNS + 1;
    const view = render(
      <Providers locale="en" queryClient={queryClient}>
        <LiveContextProvider value={{ brandId: BRAND_ID, canvasId: null, canvasLocked: false }}>
          <LiveCanvasView
            modules={now.modules}
            order={now.canvas.moduleIds}
            canvasTurn={canvasTurn}
          />
        </LiveContextProvider>
      </Providers>,
    );
    const shelf = await screen.findByTestId('live-zone-shelf');
    const expected = solveLiveLayout(now.modules, { order: now.canvas.moduleIds, canvasTurn }).shelf
      .length;
    expect(expected).toBeGreaterThan(0);
    expect(within(shelf).getAllByTestId('live-module').length).toBe(expected);
    for (const el of within(shelf).getAllByTestId('live-module')) {
      expect(el.getAttribute('data-state')).toBe('shelved');
      expect(el.querySelector('[data-testid="live-module-body"]')).toBeNull();
    }
    expect(shelf.textContent).toContain(dash('en', 'live_now_shelf'));
    view.unmount();
  });

  test('All modules lists the whole catalog with Add to Now', () => {
    render(
      <Providers locale="es" queryClient={client()}>
        <AllModulesView brandId={BRAND_ID} />
      </Providers>,
    );
    expect(screen.getAllByTestId('live-catalog-entry').length).toBe(LIVE_CATALOG.length);
    expect(screen.getAllByText(dash('es', 'live_all_add')).length).toBe(LIVE_CATALOG.length);
  });
});
