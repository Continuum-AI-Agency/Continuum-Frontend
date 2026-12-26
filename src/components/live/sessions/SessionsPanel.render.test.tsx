// The Sessions tab on the Now canvas and session list RECORDED from the Backend Live service reading
// the bench brand (scripts/live/fixtures/live-recorded.json, written by record-render-fixtures.ts). The HTTP
// client is the only stand-in: it answers the recorded /api/live/now and /api/live/sessions and
// 404s ("not deployed") everything else.
//
// The unified case is built from a recorded Jaina session: Live's chat keeps Jaina and the Organic
// agent under ONE id, so the Backend lists such a session twice (once per agent). The second row
// is the same session as the Organic agent saw it — a later turn, a later activity time.

import { afterEach, beforeAll, describe, expect, it, mock } from 'bun:test';
import {
  type LiveModule,
  type LiveNowResponse,
  type LiveSession,
  liveNowResponseSchema,
  liveSessionsResponseSchema,
} from '@continuum/contracts';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { type ReactNode, useState } from 'react';
import recording from '../../../../scripts/live/fixtures/live-recorded.json';
import type * as SessionsModule from './SessionsPanel';

/** The first import compiles the module graph, which is slow when many files run at once. */
const COLD_IMPORT_TIMEOUT_MS = 30_000;

const recordedNow = liveNowResponseSchema.parse(recording.now);
const recordedSessions = liveSessionsResponseSchema.parse({
  sessions: recording.sessions,
}).sessions;
const BRAND_ID = recording.brandId;

const fed = recordedSessions.find((session) => session.agent === 'jaina' && session.moduleCount > 0);
if (!fed) throw new Error('the recording has no Jaina session that placed modules; re-record');
const ownModules = recordedNow.modules.filter(
  (module) => module.sessionRef?.sessionId === fed.id && module.state !== 'removed',
);

/** The same session as the Organic agent lists it: a later turn under the same id. */
const organicHalf: LiveSession = {
  ...fed,
  agent: 'organic',
  title: `${fed.title} (later turn)`,
  startedAt: new Date(Date.parse(fed.startedAt) + 60_000).toISOString(),
  lastActivityAt: new Date(Date.parse(fed.lastActivityAt) + 120_000).toISOString(),
  moduleCount: 0,
};

let served: { now: LiveNowResponse; sessions: LiveSession[] } = {
  now: recordedNow,
  sessions: recordedSessions,
};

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
    let body: unknown;
    if (method === 'GET' && path === '/api/live/now') body = served.now;
    else if (method === 'GET' && path === '/api/live/sessions') body = { sessions: served.sessions };
    else throw new NotDeployed(`${method} ${path} is not served here`);
    return options.schema ? options.schema.parse(body) : body;
  };
  return { request, http: { request } };
});

let Sessions: typeof SessionsModule;
let LiveContextProvider: typeof import('../shell/LiveContext').LiveContextProvider;
beforeAll(async () => {
  Sessions = await import('./SessionsPanel');
  ({ LiveContextProvider } = await import('../shell/LiveContext'));
}, COLD_IMPORT_TIMEOUT_MS);
afterEach(() => {
  cleanup();
  served = { now: recordedNow, sessions: recordedSessions };
});

type Locale = 'en' | 'es';
const NAMESPACES = ['common', 'dashboard'] as const;
const messagesFor = async (locale: Locale) =>
  Object.fromEntries(
    await Promise.all(
      NAMESPACES.map(async (ns) => [
        ns,
        (await import(`../../../../messages/${ns}/${locale}.json`)).default,
      ]),
    ),
  ) as Record<string, Record<string, string>>;
const MESSAGES = { en: await messagesFor('en'), es: await messagesFor('es') };

function Providers({ locale, children }: { locale: Locale; children: ReactNode }) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, staleTime: Number.POSITIVE_INFINITY } },
  });
  return (
    <QueryClientProvider client={client}>
      <NextIntlClientProvider locale={locale} timeZone="UTC" messages={MESSAGES[locale]}>
        <LiveContextProvider value={{ brandId: BRAND_ID, canvasId: null, canvasLocked: false }}>
          {children}
        </LiveContextProvider>
      </NextIntlClientProvider>
    </QueryClientProvider>
  );
}

function Panel({ onContinue }: { onContinue: (session: LiveSession) => void }) {
  const { SessionsPanel } = Sessions;
  // The shell owns which session is open; a tiny holder plays that part here.
  const [open, setOpen] = useState<string | null>(null);
  return (
    <SessionsPanel
      openSessionId={open}
      onOpenSession={(session: LiveSession | null) => setOpen(session?.id ?? null)}
      onContinue={onContinue}
    />
  );
}

describe('Sessions on the recorded beta-brand list', () => {
  it('lists a session the two runtimes share once, as Jaina: first title, one icon, its module count', async () => {
    served = { now: recordedNow, sessions: [organicHalf, ...recordedSessions] };
    render(
      <Providers locale="es">
        <Panel onContinue={() => {}} />
      </Providers>,
    );
    const rows = await screen.findAllByTestId('live-session-row');
    expect(rows.length).toBe(recordedSessions.length);
    const row = rows.find((el) => el.getAttribute('data-session-id') === fed.id);
    if (!row) throw new Error('the unified session has no row');
    expect(row.textContent).toContain(fed.title);
    expect(row.textContent).not.toContain('(later turn)');
    // Both runtimes are one Jaina on screen (the stored `organic` is relabelled, not dropped).
    expect(within(row).getByTestId('live-session-agents').getAttribute('data-agents')).toBe(
      'jaina',
    );
    expect(within(row).getByTestId('live-session-module-count').textContent).toBe(
      `${fed.moduleCount} ${fed.moduleCount === 1 ? 'módulo' : 'módulos'}`,
    );
    // Newest activity first: the Organic half moved this session to the top.
    expect(rows[0]?.getAttribute('data-session-id')).toBe(fed.id);
  });

  it('opens a session on its own modules and continues it in Live', async () => {
    served = { now: recordedNow, sessions: [organicHalf, ...recordedSessions] };
    const continued: LiveSession[] = [];
    render(
      <Providers locale="en">
        <Panel onContinue={(session) => continued.push(session)} />
      </Providers>,
    );
    const rows = await screen.findAllByTestId('live-session-row');
    const row = rows.find((el) => el.getAttribute('data-session-id') === fed.id);
    fireEvent.click(row as HTMLElement);
    const detail = await screen.findByTestId('live-session-detail');
    expect(detail.getAttribute('data-session-id')).toBe(fed.id);
    await waitFor(() =>
      expect(within(detail).getAllByTestId('live-module').length).toBe(ownModules.length),
    );
    const drawn = within(detail)
      .getAllByTestId('live-module')
      .map((el) => el.getAttribute('data-module-id'))
      .sort();
    expect(drawn).toEqual(ownModules.map((module) => module.id).sort());

    fireEvent.click(within(detail).getByTestId('live-session-continue'));
    expect(continued.map((session) => session.id)).toEqual([fed.id]);
    expect(within(detail).getByTestId('live-session-continue').textContent).toBe(
      'Continue in Live',
    );
    // The organic runtime's cards are drawn on Jaina's page: the thread opens there.
    expect(within(detail).getByTestId('live-session-open-jaina').getAttribute('href')).toContain(
      `/jaina?sessionId=${encodeURIComponent(fed.id)}`,
    );

    fireEvent.click(within(detail).getByText('All sessions'));
    expect(await screen.findAllByTestId('live-session-row')).toBeTruthy();
  });

  it('shows the modules as Now holds them: a module removed from Now leaves the session view', async () => {
    const [gone, ...kept] = ownModules;
    if (!gone) throw new Error('the fed session has no module');
    const removed: LiveModule = { ...gone, state: 'removed' };
    served = {
      now: {
        ...recordedNow,
        modules: recordedNow.modules.map((module) => (module.id === gone.id ? removed : module)),
      },
      sessions: recordedSessions,
    };
    render(
      <Providers locale="en">
        <Panel onContinue={() => {}} />
      </Providers>,
    );
    const rows = await screen.findAllByTestId('live-session-row');
    fireEvent.click(rows.find((el) => el.getAttribute('data-session-id') === fed.id) as HTMLElement);
    const detail = await screen.findByTestId('live-session-detail');
    await waitFor(() =>
      expect(within(detail).getAllByTestId('live-module').length).toBe(kept.length),
    );
    expect(detail.querySelector(`[data-module-id="${gone.id}"]`)).toBeNull();
  });
});
