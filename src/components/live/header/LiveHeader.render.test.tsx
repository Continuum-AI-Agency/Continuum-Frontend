// Bar 2 of Live (owner-approved mockup, 2026-12-14) never competes with the canvas's first paint.
// On mount it reads only the canvas the page already holds; the context meter reads once the
// browser goes idle (behind a same-size placeholder); "Acciones" left the bar with Ejecutar
// (2026-12-15), so the recommended-actions count is not read here at all; the "…" menu's badges
// (Scout's findings, the connection lights, competition's fresh count) read nothing until the
// person reaches for it. Its rows are the mockup's, in its order. Navigation v2 (2027-01-01): the
// Live | Canvas switch is gone, «Revisar ejecución» is a row of "…", and «Escuchar llamada» left
// the bar for the top of "…" (NV4 a: there for operator and above, grey for a viewer, never for the
// client; red with a red dot on "…" only while a call is live on the brand). Stand-ins: the HTTP
// client (records every call and holds it open unless a test answers it), realtime, and the brand
// role read.

import { afterEach, beforeAll, describe, expect, it, mock } from 'bun:test';
import {
  callLivePath,
  LIVE_COMPETITION_HTTP_PATHS,
  LIVE_SUGGEST_PATHS,
  liveActionsHttpPath,
  liveHttpPath,
  SCOUT_HTTP_PATHS,
} from '@continuum/contracts';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { callLiveCopy } from '../calllive/copy';
import { BRAND_ID, nowCanvas } from '../shell/__fixtures__/canvas';

const COLD_IMPORT_TIMEOUT_MS = 30_000;

const sent: string[] = [];
/** A test's answer for a path; undefined holds the request open. */
let answer: (path: string) => unknown = () => undefined;
mock.module('@/lib/api/http', () => {
  const request = ({ path }: { path: string }) => {
    const bare = path.split('?')[0] ?? path;
    sent.push(bare);
    const answered = answer(bare);
    return answered === undefined ? new Promise(() => {}) : Promise.resolve(answered);
  };
  return { request, http: { request } };
});
mock.module('@/lib/supabase/realtime', () => ({ subscribeToRowBroadcasts: () => () => {} }));
let role: string | null = 'owner';
mock.module('@/lib/library/useBrandRole', () => ({ useBrandRole: () => role }));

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
  answer = () => undefined;
  role = 'owner';
  sessionStorage.clear();
});

function Page({
  withCanvas = false,
  onOpenCanvas = () => {},
  onReviewStudio,
}: {
  withCanvas?: boolean;
  onOpenCanvas?: (canvasId: string | null) => void;
  onReviewStudio?: (roomId: string, nodeIds: string[]) => void;
}) {
  return (
    <QueryClientProvider client={new QueryClient()}>
      <NextIntlClientProvider locale="en" timeZone="UTC" messages={messages}>
        <LiveContextProvider value={{ brandId: BRAND_ID, canvasId: null, canvasLocked: false }}>
          <LiveHeader
            brandId={BRAND_ID}
            onOpenCanvas={onOpenCanvas}
            onChatOpenChange={() => {}}
            {...(onReviewStudio ? { onReviewStudio } : {})}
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
const STREAMS = callLivePath('streams');
const callCopy = callLiveCopy('en');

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
    // «Escuchar llamada» first (navigation v2). Now (not a saved panel): no Lock or Archive;
    // Present and Share with a client need the canvas read, which the stand-in holds open.
    expect(rows[0]).toBe(callCopy.listen);
    expect(rows.slice(1, 4)).toEqual([
      `${dashboard.live_topbar_add_module}${dashboard.live_topbar_library_short}`,
      dashboard.live_topbar_save_copy,
      `${dashboard.live_backdrop_title}${dashboard.live_backdrop_dots}`,
    ]);
    expect(rows.slice(4)).toEqual([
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

const ROOM_ID = '00000000-0000-4000-8000-0000000000e1';
const rememberRoom = () =>
  sessionStorage.setItem(
    `studio-view:${BRAND_ID}`,
    JSON.stringify({ roomId: ROOM_ID, nodeIds: ['n1'], viewport: { x: 0, y: 0, zoom: 1 } }),
  );
const menuRowIds = (panel: HTMLElement) =>
  [...panel.querySelectorAll('[role="menuitem"]')].map((row) => row.getAttribute('data-testid'));

// Navigation v2 (NV3 a): Creativos › Lienzo in the left menu reopens the room; the bar has no switch.
describe('LiveHeader — no Live | Canvas switch', () => {
  const common = messages.common as Record<string, string>;
  const switchInBar = () => screen.queryByRole('button', { name: common.m_a3f80b87a4 as string });

  it('holds no switch on a wide screen, and "…" has no Canvas row', async () => {
    rememberRoom();
    render(<Page onReviewStudio={() => {}} />);
    expect(switchInBar()).toBeNull();
    const panel = await openMenu();
    expect(panel.querySelector('[data-testid="live-menu-studio"]')).toBeNull();
  });

  it('a phone’s "…" opens with the call, Chat and the brand context, and no Canvas row', async () => {
    window.matchMedia = phoneMatchMedia;
    try {
      render(<Page onReviewStudio={() => {}} />);
      expect(switchInBar()).toBeNull();
      const panel = await openMenu();
      expect(menuRowIds(panel).slice(0, 3)).toEqual([
        'live-menu-call',
        'live-menu-chat',
        'live-menu-context',
      ]);
      expect(panel.querySelector('[data-testid="live-menu-studio"]')).toBeNull();
    } finally {
      window.matchMedia = realMatchMedia;
    }
  });

  // The phone's bar keeps its room for the tabs (the mockup's bar: menu, brand, tabs, «+N», "…").
  it('on a phone the context ring leaves the bar for "…", with its score', async () => {
    answer = (path) => (path === METER ? { meter: { score: 72, criteria: [] } } : undefined);
    window.matchMedia = phoneMatchMedia;
    try {
      render(<Page />);
      expect(screen.getByTestId('context-meter-button').className).toMatch(/max-sm:hidden/);
      const panel = await openMenu();
      const row = within(panel).getByTestId('live-menu-context');
      expect(row.textContent).toContain(dashboard.live_topbar_context_hint);
      await waitFor(() => expect(row.textContent).toContain('72%'));
    } finally {
      window.matchMedia = realMatchMedia;
    }
  });

  // Navigation v2 (mockups 09/11): the phone's bar has no bell; «…» carries «Notificaciones».
  it('on a phone "…" carries «Notificaciones» with the bell’s count, and opens the bell', async () => {
    const { publishBellCount, onBellOpenRequest } = await import('../../notifications/bellBridge');
    publishBellCount(3);
    let opened = 0;
    const stop = onBellOpenRequest(() => {
      opened += 1;
    });
    window.matchMedia = phoneMatchMedia;
    try {
      render(<Page />);
      expect(screen.getByTestId('live-header-menu').hasAttribute('data-bell-in-menu')).toBe(true);
      const panel = await openMenu();
      const row = within(panel).getByTestId('live-menu-notifications');
      expect(row.textContent).toContain(common.notificationsTitle as string);
      expect(row.textContent).toContain('3');
      await act(async () => {
        fireEvent.click(row);
      });
      await waitFor(() => expect(opened).toBe(1));
    } finally {
      stop();
      publishBellCount(0);
      window.matchMedia = realMatchMedia;
    }
  });

  it('a wide screen keeps the ring in the bar and no context row in "…"', async () => {
    render(<Page />);
    const panel = await openMenu();
    expect(panel.querySelector('[data-testid="live-menu-context"]')).toBeNull();
    expect(panel.querySelector('[data-testid="live-menu-notifications"]')).toBeNull();
    expect(screen.getByTestId('context-meter-button')).toBeTruthy();
  });

  it('«Revisar ejecución» is a row of "…" once a room is remembered, and runs it', async () => {
    rememberRoom();
    const reviewed: Array<[string, string[]]> = [];
    render(<Page onReviewStudio={(roomId, nodeIds) => reviewed.push([roomId, nodeIds])} />);
    const panel = await openMenu();
    const row = within(panel).getByTestId('live-menu-review-studio');
    expect(row.textContent).toBe(dashboard.live_review_studio);
    await act(async () => {
      fireEvent.click(row);
    });
    expect(reviewed).toEqual([[ROOM_ID, ['n1']]]);
  });

  it('without a remembered room there is nothing to review', async () => {
    render(<Page onReviewStudio={() => {}} />);
    const panel = await openMenu();
    expect(within(panel).queryByTestId('live-menu-review-studio')).toBeNull();
  });
});

const CALL_BOARD_ID = '00000000-0000-4000-8000-0000000000d2';
const liveStream = {
  id: '00000000-0000-4000-8000-0000000000d1',
  brandId: BRAND_ID,
  title: 'Weekly review',
  status: 'live',
  canvasId: CALL_BOARD_ID,
  callId: null,
  createdBy: null,
  chunks: 3,
  transcriptChars: 120,
  settledChars: 120,
  questions: [],
  startedAt: new Date(Date.now() - 12 * 60_000).toISOString(),
  closedAt: null,
};

describe('LiveHeader — «Escuchar llamada» in "…"', () => {
  it('has left the bar: an operator finds it first in "…"', async () => {
    render(<Page />);
    expect(screen.queryByTestId('call-listen')).toBeNull();
    const panel = await openMenu();
    expect(menuRowIds(panel)[0]).toBe('live-menu-call');
    const row = within(panel).getByTestId('live-menu-call');
    expect(row.textContent).toBe(callCopy.listen);
    expect(row.getAttribute('data-live')).toBeNull();
    expect(screen.queryByTestId('live-header-menu-call-dot')).toBeNull();
  });

  it('opens the start dialog, outside the menu', async () => {
    render(<Page />);
    const panel = await openMenu();
    await act(async () => {
      fireEvent.click(within(panel).getByTestId('live-menu-call'));
    });
    expect(await screen.findByText(callCopy.dialogLead)).toBeTruthy();
    await waitFor(() => expect(screen.queryByTestId('live-header-menu-panel')).toBeNull());
  });

  it('while a call is live: red, «EN VIVO», its name, a red dot on "…"; it opens the call’s board', async () => {
    const opened: Array<string | null> = [];
    answer = (path) => (path === STREAMS ? { streams: [liveStream] } : undefined);
    render(<Page onOpenCanvas={(id) => opened.push(id)} />);
    // The streams read waits for idle, after the canvas's first paint.
    await waitFor(() => expect(screen.getByTestId('live-header-menu-call-dot')).toBeTruthy(), {
      timeout: 5_000,
    });
    expect(screen.getByTestId('live-header-menu').textContent).toContain(callCopy.liveCall);
    const panel = await openMenu();
    const row = within(panel).getByTestId('live-menu-call');
    expect(row.getAttribute('data-live')).toBe('true');
    expect(row.textContent).toContain(callCopy.listen);
    expect(row.textContent).toContain(callCopy.liveSince('Weekly review', 12));
    expect(within(row).getByTestId('live-menu-call-pill').textContent).toBe(callCopy.livePill);
    await act(async () => {
      fireEvent.click(row);
    });
    expect(opened).toEqual([CALL_BOARD_ID]);
    expect(screen.queryByText(callCopy.dialogLead)).toBeNull();
  });

  it('a viewer sees it grey, with the one line why, and nothing opens', async () => {
    role = 'viewer';
    render(<Page />);
    const panel = await openMenu();
    const row = within(panel).getByTestId('live-menu-call');
    expect(row.getAttribute('aria-disabled')).toBe('true');
    expect(row.textContent).toContain(callCopy.listenRole);
    await act(async () => {
      fireEvent.click(row);
    });
    expect(screen.queryByText(callCopy.dialogLead)).toBeNull();
  });

  it('the brand’s client never sees it, and reads no calls', async () => {
    role = 'client';
    answer = (path) => (path === STREAMS ? { streams: [liveStream] } : undefined);
    render(<Page />);
    await waitFor(() => expect(sent).toContain(METER), { timeout: 5_000 });
    expect(sent).not.toContain(STREAMS);
    const panel = await openMenu();
    expect(within(panel).queryByTestId('live-menu-call')).toBeNull();
    expect(screen.queryByTestId('live-header-menu-call-dot')).toBeNull();
  });
});
