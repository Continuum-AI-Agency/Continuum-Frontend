// The header never competes with the canvas's first paint. On mount it reads only the canvas the
// page already holds; the meter and the bell read once the browser goes idle (behind placeholders
// of their size); the tools in the "…" menu (connection lights, competition's fresh count,
// listening) read nothing until the person reaches for the menu. Stand-ins: the HTTP client (records every call
// and holds it open), realtime, and the brand switcher.

import { afterEach, beforeAll, describe, expect, it, mock } from 'bun:test';
import {
  LIVE_COMPETITION_HTTP_PATHS,
  LIVE_LISTENING_HTTP_PATHS,
  liveActionsHttpPath,
  liveHttpPath,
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
mock.module('@/hooks/useSwitchBrand', () => ({
  useSwitchBrand: () => async (brandId: string) => ({
    switched: false,
    prevBrandId: brandId,
    redirected: false,
  }),
}));

const NAMESPACES = ['common', 'navigation', 'organic', 'scale', 'dashboard', 'competitor'] as const;
const messages = Object.fromEntries(
  await Promise.all(
    NAMESPACES.map(async (ns) => [
      ns,
      (await import(`../../../../messages/${ns}/en.json`)).default,
    ]),
  ),
);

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
          <LiveHeader
            brandId={BRAND_ID}
            brandName="Brand A"
            onOpenCanvas={() => {}}
            onChatOpenChange={() => {}}
            onShowSessions={() => {}}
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
const LISTENING = LIVE_LISTENING_HTTP_PATHS.feed;

describe('LiveHeader — what it reads, and when', () => {
  it('reads only the canvas on mount, the badges once idle, the menu tools when reached', async () => {
    render(<Page />);
    expect(sent.filter((path) => path !== CANVAS)).toEqual([]);
    expect(screen.getByTestId('inbox-counter-placeholder')).toBeTruthy();
    expect(screen.getByTestId('context-meter-placeholder')).toBeTruthy();

    await screen.findByTestId('inbox-counter');
    await waitFor(() => expect(sent).toContain(METER));
    expect(sent).toContain(INBOX);
    expect(screen.queryByTestId('competition-button')).toBeNull();
    expect(sent).not.toContain(COMPETITION);
    expect(sent).not.toContain(LISTENING);

    // The tools are a chunk of their own, loaded on that reach: the act waits for it to land.
    await act(async () => {
      fireEvent.pointerEnter(screen.getByTestId('live-header-menu'));
    });
    await screen.findByTestId('competition-button');
    await waitFor(() => expect(sent).toContain(COMPETITION));
    expect(sent).toContain(LISTENING);
    // The badge reads one count; the wall loads only when its sheet opens.
    expect(sent).not.toContain(WALL);
  });

  it('gives every header control a 44px target on a touch screen', async () => {
    const { COARSE_TAP } = await import('../now/touchTarget');
    const coarse = (node: Element) =>
      COARSE_TAP.split(' ').every((c) => node.classList.contains(c));
    render(
      <QueryClientProvider client={new QueryClient()}>
        <NextIntlClientProvider locale="en" timeZone="UTC" messages={messages}>
          <LiveContextProvider value={{ brandId: BRAND_ID, canvasId: null, canvasLocked: false }}>
            <LiveHeader
              brandId={BRAND_ID}
              brandName="Brand A"
              onOpenCanvas={() => {}}
              onChatOpenChange={() => {}}
              onRemake={() => {}}
              onShowSessions={() => {}}
              onSidebarOpenChange={() => {}}
            />
          </LiveContextProvider>
        </NextIntlClientProvider>
      </QueryClientProvider>,
    );
    fireEvent.click(screen.getByTestId('live-header-menu'));
    const controls = [
      screen.getByTestId('live-sidebar-toggle'),
      screen.getByTestId('live-chat-toggle'),
      screen.getByTestId('live-header-menu'),
      await screen.findByTestId('inbox-counter'),
      await screen.findByTestId('live-menu-remake'),
    ];
    for (const control of controls) expect(coarse(control)).toBe(true);
  });

  it('opening the menu without a hover (keyboard, touch) still mounts its tools', async () => {
    render(<Page />);
    fireEvent.click(screen.getByTestId('live-header-menu'));
    expect(await screen.findByTestId('competition-button')).toBeTruthy();
  });
});
