// Bar 2 of Live (owner-approved mockup, 2026-12-14) never competes with the canvas's first paint.
// On mount it reads only the canvas the page already holds; the context meter and the actions
// count read once the browser goes idle (behind same-size placeholders); the "…" menu's badges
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
import { BRAND_ID } from '../shell/__fixtures__/canvas';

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

function Page() {
  return (
    <QueryClientProvider client={new QueryClient()}>
      <NextIntlClientProvider locale="en" timeZone="UTC" messages={messages}>
        <LiveContextProvider value={{ brandId: BRAND_ID, canvasId: null, canvasLocked: false }}>
          <LiveHeader brandId={BRAND_ID} onOpenCanvas={() => {}} onChatOpenChange={() => {}} />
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
  it('reads only the canvas on mount, the meter and actions once idle, the badges when reached', async () => {
    render(<Page />);
    expect(sent.filter((path) => path !== CANVAS)).toEqual([]);
    expect(screen.getByTestId('inbox-counter-placeholder')).toBeTruthy();

    // Idle comes after the first paint; under a loaded test runner that can take a while.
    await screen.findByTestId('inbox-counter', undefined, { timeout: 5_000 });
    await waitFor(() => expect(sent).toContain(METER), { timeout: 5_000 });
    expect(sent).toContain(INBOX);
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
    // Now (not a saved panel): no Freeze or Archive; Present and Share with a client need the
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
      await screen.findByTestId('inbox-counter'),
      screen.getByTestId('context-meter-button'),
    ];
    for (const control of controls) {
      const classes = control.className;
      expect(classes).toMatch(/max-sm:(h|size|min-h)-\[44px\]/);
      expect(classes).toMatch(/pointer-coarse:(h|min-h)-\[44px\]/);
    }
  });
});
