// Bar 2 of Live (owner-approved mockup, 2026-12-14) never competes with the canvas's first paint.
// On mount it reads only the canvas the page already holds; the context meter reads once the
// browser goes idle (behind a same-size placeholder); "Acciones" left the bar with Ejecutar
// (2026-12-15), so the recommended-actions count is not read here at all; the "…" menu's badges
// (Scout's findings, the connection lights, competition's fresh count) read nothing until the
// person reaches for it. Its rows are the mockup's, in its order. Stand-ins: the HTTP client
// (records every call and holds it open), realtime, and the brand role read.

import { afterEach, beforeAll, describe, expect, it, mock } from 'bun:test';
import {
  LIVE_COMPETITION_HTTP_PATHS,
  LIVE_SUGGEST_PATHS,
  liveActionsHttpPath,
  liveHttpPath,
  SCOUT_HTTP_PATHS,
} from '@continuum/contracts';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { BRAND_ID, nowCanvas } from '../shell/__fixtures__/canvas';

const COLD_IMPORT_TIMEOUT_MS = 30_000;

const sent: string[] = [];
mock.module('@/lib/api/http', () => {
  const request = ({ path }: { path: string }) => {
    sent.push(path.split('?')[0] ?? path);
    return new Promise(() => {});
  };
  return { request, http: { request } };
});
mock.module('@/lib/supabase/realtime', () => ({ subscribeToRowBroadcasts: () => () => {} }));
mock.module('@/lib/library/useBrandRole', () => ({ useBrandRole: () => 'owner' }));

const NAMESPACES = ['common', 'navigation', 'dashboard'] as const;
const messages = Object.fromEntries(
  await Promise.all(
    NAMESPACES.map(async (ns) => [
      ns,
      (await import(`../../../../messages/${ns}/en.json`)).default,
    ]),
  ),
);
const dashboard = messages.dashboard as Record<string, string>;

let LiveHeader: typeof import('./LiveHeader').LiveHeader;
let LiveContextProvider: typeof import('../shell/LiveContext').LiveContextProvider;
beforeAll(async () => {
  ({ LiveHeader } = await import('./LiveHeader'));
  ({ LiveContextProvider } = await import('../shell/LiveContext'));
}, COLD_IMPORT_TIMEOUT_MS);
afterEach(() => {
  cleanup();
  sent.length = 0;
});

function Page({ withCanvas = false }: { withCanvas?: boolean }) {
  return (
    <QueryClientProvider client={new QueryClient()}>
      <NextIntlClientProvider locale="en" timeZone="UTC" messages={messages}>
        <LiveContextProvider value={{ brandId: BRAND_ID, canvasId: null, canvasLocked: false }}>
          <LiveHeader
            brandId={BRAND_ID}
            onOpenCanvas={() => {}}
            onChatOpenChange={() => {}}
            {...(withCanvas ? { initialNow: nowCanvas([]) } : {})}
          />
        </LiveContextProvider>
      </NextIntlClientProvider>
    </QueryClientProvider>
  );
}

const CANVAS = liveHttpPath('now');
const METER = liveHttpPath('contextMeter');
const INBOX = liveActionsHttpPath('count');
const COMPETITION = '/api/live/competition/fresh-count';
const WALL = LIVE_COMPETITION_HTTP_PATHS.wall;
const HEALTH = LIVE_SUGGEST_PATHS.health;
const SCOUT = SCOUT_HTTP_PATHS.overnight;

async function openMenu() {
  await act(async () => {
    fireEvent.click(screen.getByTestId('live-header-menu'));
  });
  return screen.findByTestId('live-header-menu-panel');
}

describe('LiveHeader — what it reads, and when', () => {
  it('reads only the canvas on mount, the meter once idle, the badges when reached', async () => {
    render(<Page />);
    expect(sent.filter((path) => path !== CANVAS)).toEqual([]);
    expect(screen.queryByTestId('inbox-counter')).toBeNull();

    // Idle comes after the first paint; under a loaded test runner that can take a while.
    await waitFor(() => expect(sent).toContain(METER), { timeout: 5_000 });
    expect(sent).not.toContain(INBOX);
    expect(sent).not.toContain(COMPETITION);
    expect(sent).not.toContain(HEALTH);
    expect(sent.some((path) => path.startsWith(SCOUT))).toBe(false);

    await act(async () => {
      fireEvent.pointerEnter(screen.getByTestId('live-header-menu'));
    });
    await waitFor(() => expect(sent).toContain(COMPETITION));
    expect(sent).toContain(HEALTH);
    expect(sent.some((path) => path.startsWith(SCOUT))).toBe(true);
    // The badge reads one count; the wall loads only when its sheet opens.
    expect(sent).not.toContain(WALL);
  });
});

describe('LiveHeader — on Ejecutar', () => {
  it('holds no view switch and no context ring', async () => {
    render(
      <QueryClientProvider client={new QueryClient()}>
        <NextIntlClientProvider locale="en" timeZone="UTC" messages={messages}>
          <LiveContextProvider value={{ brandId: BRAND_ID, canvasId: null, canvasLocked: false }}>
            <LiveHeader
              brandId={BRAND_ID}
              tab="execute"
              executeUpdatedAt={Date.now() - 4 * 60_000}
            />
          </LiveContextProvider>
        </NextIntlClientProvider>
      </QueryClientProvider>,
    );
    expect(screen.queryByTestId('execute-audience')).toBeNull();
    expect(screen.queryByTestId('context-meter-button')).toBeNull();
    await act(async () => {
      fireEvent.click(screen.getByTestId('live-header-menu'));
    });
    expect((await screen.findByTestId('live-header-menu-panel')).textContent).toContain('4 min');
  });
});

describe('LiveHeader — the "…" menu', () => {
  it('holds the mockup sections and rows, in order', async () => {
    render(<Page />);
    const panel = await openMenu();
    const labels = [...panel.querySelectorAll('[role="group"] > div:first-child')].map(
      (node) => node.textContent,
    );
    expect(labels).toEqual([
      dashboard.live_topbar_section_panel,
      dashboard.live_topbar_section_tools,
    ]);
    const rows = [...panel.querySelectorAll('[role="menuitem"]')].map((node) =>
      node.textContent?.replace(/\s+/g, ' ').trim(),
    );
    // Now (not a saved panel): no Lock or Archive; Present and Share with a client need the
    // canvas read, which the stand-in holds open.
    expect(rows.slice(0, 3)).toEqual([
      `${dashboard.live_topbar_add_module}${dashboard.live_topbar_library_short}`,
      dashboard.live_topbar_save_copy,
      `${dashboard.live_backdrop_title}${dashboard.live_backdrop_dots}`,
    ]);
    expect(rows.slice(3)).toEqual([
      dashboard.live_topbar_scout,
      dashboard.live_topbar_competition,
      dashboard.live_topbar_trends,
      dashboard.live_topbar_listening,
      dashboard.live_topbar_dates,
      dashboard.live_topbar_connections,
    ]);
  });

  it('opens on "Share this panel": Compartir left the bar for the menu (owner pick 3A)', async () => {
    render(<Page withCanvas />);
    // The bar reads Context · Chat · … and nothing to share.
    expect(screen.queryByTestId('live-share-menu')).toBeNull();
    expect(screen.queryByText(dashboard.live_topbar_share ?? '')).toBeNull();
    const panel = await openMenu();
    const groups = [...panel.querySelectorAll('[role="group"]')];
    const labels = groups.map(
      (group) => group.querySelector(':scope > div:first-child')?.textContent,
    );
    expect(labels[0]).toBe(dashboard.live_topbar_section_share);
    expect(labels[1]?.startsWith(dashboard.live_topbar_section_panel ?? '')).toBe(true);
    expect(labels.at(-1)).toBe(dashboard.live_topbar_section_tools);
    // Its rows, in the mockup's order: the read-only link, the PDF, the brand's clients (the
    // email report joins them on a saved panel).
    const share = groups[0];
    const rows = [...(share?.querySelectorAll('[role="menuitem"]') ?? [])].map((row) =>
      row.getAttribute('data-testid'),
    );
    expect(rows).toEqual(['live-share', 'live-download-pdf', 'live-clients']);
    expect(share?.getAttribute('data-testid')).toBe('live-menu-share-section');
    // Share with one client stays with this panel's own rows.
    expect(groups[0]?.textContent).not.toContain(dashboard.live_topbar_client);
    // No submenu of its own any more.
    expect(screen.queryByTestId('live-menu-share')).toBeNull();
  });

  it('opening it without a hover (keyboard, touch) still reads its badges', async () => {
    render(<Page />);
    await openMenu();
    await waitFor(() => expect(sent).toContain(COMPETITION));
  });

  it('gives every bar control a 44px target on a phone and on a touch screen', async () => {
    render(<Page />);
    const controls = [
      screen.getByTestId('live-chat-toggle'),
      screen.getByTestId('live-header-menu'),
      screen.getByTestId('context-meter-button'),
    ];
    for (const control of controls) {
      const classes = control.className;
      expect(classes).toMatch(/max-sm:(h|size|min-h)-\[44px\]/);
      expect(classes).toMatch(/pointer-coarse:(h|min-h)-\[44px\]/);
    }
  });
});

// launch-0108: at 390px the Live | Canvas switch covered the tab picker. On a phone it is a row
// of "…" (beside Chat), so the bar keeps its room; a wider screen keeps the switch in the bar.
describe('LiveHeader — the Live | Canvas switch on a phone', () => {
  const realMatchMedia = window.matchMedia;
  const phoneMatchMedia = ((query: string) => {
    const max = /max-width:\s*(\d+(?:\.\d+)?)px/.exec(query);
    const min = /min-width:\s*(\d+(?:\.\d+)?)px/.exec(query);
    const matches = (max ? 390 <= Number(max[1]) : true) && (min ? 390 >= Number(min[1]) : true);
    return {
      matches,
      media: query,
      onchange: null,
      addListener: () => {},
      removeListener: () => {},
      addEventListener: () => {},
      removeEventListener: () => {},
      dispatchEvent: () => false,
    } as MediaQueryList;
  }) as typeof window.matchMedia;
  const common = messages.common as Record<string, string>;

  function StudioPage() {
    return (
      <QueryClientProvider client={new QueryClient()}>
        <NextIntlClientProvider locale="en" timeZone="UTC" messages={messages}>
          <LiveContextProvider value={{ brandId: BRAND_ID, canvasId: null, canvasLocked: false }}>
            <LiveHeader
              brandId={BRAND_ID}
              onOpenCanvas={() => {}}
              onChatOpenChange={() => {}}
              onReviewStudio={() => {}}
            />
          </LiveContextProvider>
        </NextIntlClientProvider>
      </QueryClientProvider>
    );
  }
  const switchInBar = () => screen.queryByRole('button', { name: common.m_a3f80b87a4 as string });

  it('stays in the bar on a wide screen, and "…" has no Canvas row', async () => {
    render(<StudioPage />);
    expect(switchInBar()).not.toBeNull();
    const panel = await openMenu();
    expect(panel.querySelector('[data-testid="live-menu-studio"]')).toBeNull();
  });

  it('leaves the bar on a phone and opens from the top of "…", after Chat', async () => {
    window.matchMedia = phoneMatchMedia;
    try {
      render(<StudioPage />);
      expect(switchInBar()).toBeNull();
      const panel = await openMenu();
      const studio = panel.querySelector('[data-testid="live-menu-studio"]');
      expect(studio?.textContent).toContain(common.m_a3f80b87a4 as string);
      const rows = Array.from(panel.querySelectorAll('[data-testid^="live-menu-"]')).map((row) =>
        row.getAttribute('data-testid'),
      );
      expect(rows.slice(0, 2)).toEqual(['live-menu-chat', 'live-menu-studio']);
    } finally {
      window.matchMedia = realMatchMedia;
    }
  });
});
