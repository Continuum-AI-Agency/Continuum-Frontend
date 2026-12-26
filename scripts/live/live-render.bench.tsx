/**
 * Live render bench (lane D) — run by scripts/live/fe-render.bench.ts under `bun test` from
 * Continuum-Frontend, so the happy-dom preload applies.
 *
 * Renders the real Live page (LiveShell: header, its menu, canvas rail, Now, Sessions, composer) and
 * the real module frames / archetype bodies, with the canvas, canvases and sessions RECORDED from
 * the Backend Live service reading a beta brand (Continuum-Backend/scripts/live/record-render-fixtures.ts). Asserts:
 *   - the recording is a contract-valid /api/live answer with real variety in it;
 *   - the canvas stream never overlaps, puts the canvas order head first and the turns newest
 *     first, and draws every module that is not removed (nothing ages off), for the recorded
 *     canvas and for hundreds of mixes drawn from the recorded modules;
 *   - the rendered page in es and en: every module drawn in its section, honest envelope states,
 *     origin chips, labels from the real message catalogs;
 *   - Sessions: the list, the module counts, an opened session's own modules;
 *   - realtime: a module stub is read through the serve step (GET canvases/:id/modules) and
 *     transforms its module in place (same DOM node); a whole row's words are never shown; a
 *     served read that fails refetches the canvas; a saved canvas opens;
 *   - V2: the agency tools sheet opens its views (the profile menu's Agencia).
 * Two boundaries are stood in for, and only these: the HTTP client answers the recorded /api/live
 * responses and, for the served-module read, the modules a case stored as the Backend would serve
 * them (any other route answers 404, "not deployed"), and the realtime transport is captured so
 * the bench can deliver rows the way the trigger would.
 */

import { afterEach, describe, expect, mock, test } from 'bun:test';
import {
  LIVE_CATALOG,
  LIVE_REALTIME_TABLE_KEY,
  LIVE_REALTIME_TRUNCATED_KEY,
  type LiveCanvas,
  type LiveModule,
  type LiveSession,
  liveCanvasesResponseSchema,
  liveCatalogOffers,
  liveModuleToRow,
  liveNowResponseSchema,
  liveSessionsResponseSchema,
} from '@continuum/contracts';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { type ReactNode, useState } from 'react';
import { LIVE_FAMILIES } from '@/components/live/layout/families';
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
/** What the Backend's serve step answers for GET canvases/:id/modules, by module id (per case). */
const servedModules = new Map<string, LiveModule>();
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
    const [path = '', query = ''] = options.path.split('?');
    calls.push(`${method} ${path}`);
    let body: unknown;
    const servedRead = /^\/api\/live\/canvases\/[^/]+\/modules$/.test(path);
    if (method === 'GET' && servedRead && servedModules.size > 0) {
      const ids = (new URLSearchParams(query).get('ids') ?? '').split(',');
      body = { modules: ids.flatMap((id) => servedModules.get(id) ?? []) };
    } else if (method === 'GET' && path === '/api/live/now') body = now;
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
const { solveLiveStream, streamCount, streamOrder, streamProblems } = await import(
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

/**
 * Renders the shell inside an awaited act: the canvas's first draw in a process suspends on its
 * lazy parts (now/lazyPart.tsx), and under a synchronous render React never retries that commit in
 * happy-dom, so the first test of a run saw no panel tabs and only the canvas skeleton.
 */
async function renderShell(locale: Locale, queryClient = client(), initialNow = now) {
  queryClient.setQueryData(liveQueryKeys.canvases(BRAND_ID), { canvases });
  queryClient.setQueryData(liveQueryKeys.sessions(BRAND_ID), { sessions });
  let view: ReturnType<typeof render> | undefined;
  await act(async () => {
    view = render(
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
  });
  return { view: view as ReturnType<typeof render>, queryClient };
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

/**
 * The order a stream's sections must keep since the editorial canvas (9e564e9db, owner decision
 * "open canvas", 2026-12-13): the key figures, the protagonists, then the named families in
 * LIVE_FAMILIES order, each at most once. (Before it, sections were one per turn, newest first.)
 */
function sectionOrderSound(keys: readonly string[]): boolean {
  const rankOf = (key: string) =>
    key === 'kpis'
      ? 0
      : key === 'lead'
        ? 1
        : key.startsWith('family:') && LIVE_FAMILIES.includes(key.slice(7) as never)
          ? 2 + LIVE_FAMILIES.indexOf(key.slice(7) as never)
          : Number.NaN;
  const ranks = keys.map(rankOf);
  return ranks.every((rank, index) => rank > (index === 0 ? -1 : (ranks[index - 1] ?? Infinity)));
}

describe('canvas stream', () => {
  test('the recorded canvas: no overlap, headline is the canvas order head, sections in editorial order', () => {
    const stream = solveLiveStream(now.modules, now.canvas.moduleIds);
    expect(streamProblems(stream)).toEqual([]);
    expect(stream.headline).toBe(now.canvas.moduleIds[0] ?? null);
    expect(sectionOrderSound(stream.sections.map((section) => section.key))).toBe(true);
    expect(streamCount(stream)).toBe(visible(now.modules).length);
  });

  test('400 module mixes drawn from the recorded modules never overlap and drop nothing', () => {
    let seed = 7;
    const next = () => {
      seed = (seed * 1103515245 + 12345) & 0x7fffffff;
      return seed / 0x7fffffff;
    };
    const sizes = ['S', 'M', 'L', 'XL'] as const;
    const states = ['active', 'aging', 'shelved'] as const;
    let checked = 0;
    for (let mix = 0; mix < 400; mix += 1) {
      const count = 1 + Math.floor(next() * 30);
      const modules: LiveModule[] = Array.from({ length: count }, (_, i) => {
        const base = now.modules[Math.floor(next() * now.modules.length)] as LiveModule;
        return {
          ...base,
          id: `${base.id.slice(0, 24)}${(mix * 100 + i).toString(16).padStart(12, '0')}`,
          size: sizes[Math.floor(next() * sizes.length)] ?? 'M',
          pinned: next() < 0.15,
          locked: next() < 0.05,
          state:
            next() < 0.08 ? 'removed' : (states[Math.floor(next() * states.length)] ?? 'active'),
          turn: Math.floor(next() * 12),
        };
      });
      const order = next() < 0.5 ? modules.map((m) => m.id).reverse() : undefined;
      const stream = solveLiveStream(modules, order);
      expect(streamProblems(stream)).toEqual([]);
      expect(streamCount(stream)).toBe(visible(modules).length);
      expect(new Set(streamOrder(stream))).toEqual(new Set(visible(modules).map((m) => m.id)));
      checked += 1;
    }
    expect(checked).toBe(400);
  });

  test('nothing ages off: a canvas the Backend aged or shelved still draws every module', () => {
    const shelved = now.modules.map((m, index) =>
      index === 0 ? m : { ...m, state: m.state === 'removed' ? m.state : ('shelved' as const) },
    );
    const stream = solveLiveStream(shelved, now.canvas.moduleIds);
    expect(streamProblems(stream)).toEqual([]);
    expect(streamCount(stream)).toBe(visible(now.modules).length);
  });
});

for (const locale of ['en', 'es'] as const) {
  describe(`the Live page renders the recorded canvas (${locale})`, () => {
    test('header, its menu, canvas rail and every module in its zone', async () => {
      const { view } = await renderShell(locale);
      expect(screen.getByRole('heading', { level: 1 }).textContent).toBe(
        dash(locale, 'live_title'),
      );
      // The top bars (owner-approved mockup, 2026-12-14): bar 1's panel tabs (with no app header
      // here they stand as the page's own row) hold Ahora and every saved canvas; "+" holds the
      // places the old column kept (Conversaciones, the module library); "…" saves a copy.
      const tabs = await screen.findByTestId('live-tabs', undefined, { timeout: 10_000 });
      expect(within(tabs).getByTestId('live-tab-now').textContent).toBe(
        dash(locale, 'live_canvases_now'),
      );
      for (const canvas of canvases.filter((c) => c.kind === 'saved' && !c.archivedAt)) {
        expect(within(tabs).getByText(canvas.name)).toBeTruthy();
      }
      await act(async () => {
        fireEvent.click(screen.getByTestId('live-tab-new'));
      });
      expect((await screen.findByTestId('live-menu-sessions')).textContent).toBe(
        dash(locale, 'live_topbar_sessions'),
      );
      expect(screen.getByTestId('live-all-modules-link').textContent).toBe(
        dash(locale, 'live_topbar_library'),
      );
      await act(async () => {
        fireEvent.keyDown(screen.getByTestId('live-tab-new-menu'), { key: 'Escape' });
      });
      await act(async () => {
        fireEvent.click(screen.getByTestId('live-header-menu'));
      });
      const menu = await screen.findByTestId('live-header-menu-panel');
      expect(within(menu).getByTestId('live-menu-save').textContent).toBe(
        dash(locale, 'live_topbar_save_copy'),
      );
      await act(async () => {
        fireEvent.keyDown(menu, { key: 'Escape' });
      });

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
      // Sections follow the headline: key figures, protagonists, then the named families.
      const sectionKeys = screen
        .getAllByTestId('live-canvas-section')
        .map((section) => section.getAttribute('data-section') ?? '');
      expect(sectionKeys.length).toBeGreaterThan(0);
      expect(sectionOrderSound(sectionKeys)).toBe(true);
      for (const label of screen.getAllByTestId('live-canvas-section-label')) {
        expect((label.textContent ?? '').trim().length).toBeGreaterThan(0);
      }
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
        view.container.querySelectorAll<HTMLElement>(
          '[data-testid="live-cell"]:not([data-section="headline"])',
        ),
      );
      const taken = new Set<string>();
      for (const cell of cells) {
        const section = cell.dataset.section ?? '';
        const col = Number(cell.dataset.col);
        const span = Number(cell.dataset.span);
        const row = Number(cell.dataset.row);
        expect(col + span - 1).toBeLessThanOrEqual(12);
        for (let c = col; c < col + span; c += 1) {
          const key = `${section}:${row}:${c}`;
          expect(taken.has(key)).toBe(false);
          taken.add(key);
        }
      }
      // The stage scrolls down, never sideways.
      const grid = screen.getByTestId('live-grid');
      expect(grid.getAttribute('data-scroll')).toBe('true');
      expect(grid.className).toContain('overflow-x-hidden');
    });

    test('Sessions: the list, module counts, and an opened session shows its own modules', async () => {
      const { view } = await renderShell(locale);
      await act(async () => {
        fireEvent.click(await screen.findByTestId('live-tab-new'));
      });
      await act(async () => {
        fireEvent.click(await screen.findByTestId('live-menu-sessions'));
      });
      // Sessions opens in place of the canvas under its own heading (the header no longer titles it).
      expect(
        within(screen.getByTestId('live-sessions-view')).getByRole('heading', { level: 2 })
          .textContent,
      ).toBe(dash(locale, 'live_tab_sessions'));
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
    const { view } = await renderShell('es');
    const tools = screen.getByTestId('live-header-tools');
    // The tools beside the tabs: Contexto; Scout, the competition wall (F27) and the brand's dates (F33) are rows of
    // its "…" menu (Herramientas). The agency tools moved to the profile menu. "Acciones" left the
    // bar with Ejecutar (2026-12-15), a panel tab of its own.
    expect(within(tools).queryByTestId('inbox-counter')).toBeNull();
    expect(
      await screen.findByTestId('live-tab-execute', undefined, { timeout: 5_000 }),
    ).toBeTruthy();
    expect(within(tools).getByTestId('context-meter-button')).toBeTruthy();
    await act(async () => {
      fireEvent.click(screen.getByTestId('live-header-menu'));
    });
    const menu = await screen.findByTestId('live-header-menu-panel');
    for (const id of ['watchman-button', 'competition-button', 'brand-dates-button']) {
      expect(within(menu).getByTestId(id)).toBeTruthy();
    }
    await act(async () => {
      fireEvent.keyDown(menu, { key: 'Escape' });
    });
    await waitFor(() => expect(moduleEls(view.container).length).toBe(visible(now.modules).length));
    // Every module sits inside its Recipe glow (F07); every full one carries its Recipe (F03),
    // which says nothing here because the bench serves no Recipe route.
    expect(view.container.querySelectorAll('[data-testid="recipe-highlight"]').length).toBe(
      moduleEls(view.container).length,
    );
    expect(screen.getByTestId('live-chat-form')).toBeTruthy();
    expect(screen.getByTestId('live-now-brief')).toBeTruthy();

    // Point at a ready ranked row (F05), ask about it: the scope is asked for, then the turn goes
    // straight to Jaina's one stream (no router call before it: one Jaina, 2026-12-20).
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
    await waitFor(() => expect(calls).toContain('POST /api/live/ask/scope'));
    expect(calls).not.toContain('POST /api/live/route');
    const turn = await screen.findByTestId('live-chat-turn');
    expect(turn.textContent).toContain('¿Por qué está arriba?');
    expect(within(turn).getByTestId('live-chat-selection')).toBeTruthy();
  });
});

describe('V2: the agency tools on the real page', () => {
  test('the agency sheet (the profile menu Agencia) opens its Brands, Handoff, Rule, Call, Live call and Network views', async () => {
    const { AgencySheet } = await import('@/components/live/agency/AgencyToolsButton');
    function Agency() {
      const [tab, setTab] = useState('brands');
      return (
        <AgencySheet
          brandId={BRAND_ID}
          open
          onOpenChange={() => {}}
          tab={tab}
          onTab={setTab}
          onOpenCanvas={() => {}}
        />
      );
    }
    render(
      <Providers locale="es" queryClient={client()}>
        <Agency />
      </Providers>,
    );
    const sheet = await screen.findByRole('dialog');
    const tabs = within(sheet).getAllByRole('tab');
    // V3 adds a call in progress (F38) and the network benchmarks (F42), both agency-only, and
    // each person's own Granola call picker (da55150fb).
    expect(tabs.map((tab) => tab.textContent)).toEqual([
      'Marcas',
      'Traspaso',
      'Regla',
      'Llamada',
      'En vivo',
      'Red',
      'Granola',
    ]);
    fireEvent.click(within(sheet).getByRole('tab', { name: 'Regla' }));
    expect((await within(sheet).findAllByLabelText('Regla hablada')).length).toBeGreaterThan(0);
    fireEvent.click(within(sheet).getByRole('tab', { name: 'Llamada' }));
    expect(await within(sheet).findByText('Sesión desde una llamada')).toBeTruthy();
    expect(within(sheet).getByTestId('call-file-pick').textContent).toContain('Subir archivo');
  });
});

describe('realtime keeps the page live', () => {
  afterEach(() => servedModules.clear());

  test('a module stub is read through the serve step and transforms its module in place; a failed read refetches', async () => {
    const { view } = await renderShell('en');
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
    const reRead: LiveModule = {
      ...target,
      title: `${target.title} (re-read)`,
      seq: target.seq + 1,
      updatedAt,
    };
    servedModules.set(target.id, reRead);
    // The stub the trigger sends (migration 20261216170000): ids, seq, state, layout. No words.
    const stub = {
      id: target.id,
      brand_id: BRAND_ID,
      canvas_id: target.canvasId,
      owner_user_id: null,
      state: target.state,
      seq: target.seq + 1,
      updated_at: updatedAt,
      zone: target.zone,
      size: target.size,
      pinned: target.pinned,
      locked: target.locked,
      session_agent: null,
      [LIVE_REALTIME_TABLE_KEY]: 'live_modules',
      [LIVE_REALTIME_TRUNCATED_KEY]: true,
    };
    calls.length = 0;
    act(() => {
      for (const binding of topicBindings()) binding.onRow(stub, { eventType: 'UPDATE', old: {} });
    });
    await waitFor(() => expect(view.container.textContent).toContain(`${target.title} (re-read)`));
    expect(calls).toContain(`GET /api/live/canvases/${target.canvasId}/modules`);
    expect(calls).not.toContain('GET /api/live/now');
    const after = view.container.querySelector(
      `[data-testid="live-module"][data-module-id="${target.id}"]`,
    );
    expect(after).toBe(before);
    expect(moduleEls(view.container).length).toBe(visible(now.modules).length);

    // A whole row (an older trigger) is never shown as it came, and an older answer (lower seq)
    // never steps the module back.
    servedModules.set(target.id, { ...reRead, title: 'stale', seq: target.seq - 1 });
    const whole = {
      ...liveModuleToRow({ ...target, title: 'Internal: whole row' }),
      created_at: target.createdAt,
      updated_at: updatedAt,
      seq: target.seq + 2,
      [LIVE_REALTIME_TABLE_KEY]: 'live_modules',
    };
    calls.length = 0;
    act(() => {
      for (const binding of topicBindings()) binding.onRow(whole, { eventType: 'UPDATE', old: {} });
    });
    await waitFor(() =>
      expect(calls).toContain(`GET /api/live/canvases/${target.canvasId}/modules`),
    );
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 50));
    });
    expect(view.container.textContent).not.toContain('Internal: whole row');
    expect(view.container.textContent).not.toContain('stale');
    expect(view.container.textContent).toContain(`${target.title} (re-read)`);

    // The served read is not there (an older Backend): the canvas is read instead.
    servedModules.clear();
    calls.length = 0;
    act(() => {
      for (const binding of topicBindings()) {
        binding.onRow({ ...stub, seq: target.seq + 3 }, { eventType: 'UPDATE', old: {} });
      }
    });
    await waitFor(() => expect(calls).toContain('GET /api/live/now'));
  });

  test('a removed module leaves the canvas', async () => {
    const { view } = await renderShell('en');
    await waitFor(() => expect(subscriptions.length).toBeGreaterThan(0));
    const target = visible(now.modules).at(-1) as LiveModule;
    // The stub the trigger sends for a removal: no words, the state and the newer seq.
    const row = {
      id: target.id,
      brand_id: BRAND_ID,
      canvas_id: target.canvasId,
      owner_user_id: null,
      state: 'removed',
      seq: target.seq + 5,
      updated_at: target.updatedAt,
      zone: target.zone,
      size: target.size,
      pinned: target.pinned,
      locked: target.locked,
      [LIVE_REALTIME_TABLE_KEY]: 'live_modules',
      [LIVE_REALTIME_TRUNCATED_KEY]: true,
    };
    act(() => {
      for (const binding of topicBindings()) binding.onRow(row, { eventType: 'UPDATE', old: {} });
    });
    await waitFor(() =>
      expect(moduleEls(view.container).length).toBe(visible(now.modules).length - 1),
    );
  });
});

describe('canvases', () => {
  test('opening the saved canvas reads it and names it locked', async () => {
    const { view } = await renderShell('es');
    const saved = canvases.find((c) => c.kind === 'saved') as LiveCanvas;
    fireEvent.click(within(await screen.findByTestId('live-tabs')).getByText(saved.name));
    await waitFor(() => expect(calls).toContain(`GET /api/live/canvases/${saved.id}`));
    await waitFor(() =>
      expect(moduleEls(view.container).length).toBe(visible(savedCanvas.modules).length),
    );
    const tab = within(screen.getByTestId('live-tabs')).getByText(saved.name).closest('[role=tab]');
    expect(tab?.getAttribute('aria-selected')).toBe('true');
    // A frozen panel wears the lock after its name on its tab.
    if (saved.locked) expect(tab?.querySelector('[data-testid="live-tab-frozen"]')).toBeTruthy();
  });

  test('aged and shelved modules stay on the canvas, drawn in full', async () => {
    const queryClient = client();
    const aged = now.modules.map((m, index) =>
      index === 0 || m.state === 'removed'
        ? m
        : { ...m, state: 'shelved' as const, zone: 'shelf' as const },
    );
    const view = render(
      <Providers locale="en" queryClient={queryClient}>
        <LiveContextProvider value={{ brandId: BRAND_ID, canvasId: null, canvasLocked: false }}>
          <LiveCanvasView modules={aged} order={now.canvas.moduleIds} scroll />
        </LiveContextProvider>
      </Providers>,
    );
    await waitFor(() => expect(moduleEls(view.container).length).toBe(visible(aged).length));
    expect(screen.queryByTestId('live-zone-shelf')).toBeNull();
    for (const el of moduleEls(view.container)) {
      expect(el.querySelector('[data-testid="live-module-body"]')).not.toBeNull();
    }
    view.unmount();
  });

  test('All modules lists every catalog entry still offered with Add to Now', () => {
    render(
      <Providers locale="es" queryClient={client()}>
        <AllModulesView brandId={BRAND_ID} />
      </Providers>,
    );
    // Retired types (LIVE_RETIRED_TYPES, owner decision 2026-12-11) still draw where a canvas
    // holds them but are no longer offered.
    const offered = LIVE_CATALOG.filter(liveCatalogOffers).length;
    expect(offered).toBeLessThan(LIVE_CATALOG.length);
    expect(screen.getAllByTestId('live-catalog-entry').length).toBe(offered);
    expect(screen.getAllByText(dash('es', 'live_all_add')).length).toBe(offered);
  });
});
