// Live's two planner modules as a person meets them: «Publicaciones que no salieron» (a row per
// post with the planner's sentence and button, the name opening the planner, «Reprogramar» moving
// the post and saying so only after the Backend read it back) and «Esta semana en el planner»
// (read only, each post opening the planner). The HTTP client is the only stub; every id, title and
// date is invented (this repo is public).

import { afterEach, beforeAll, beforeEach, describe, expect, it, mock } from 'bun:test';
import type { AlertData, CalendarData, LiveModule } from '@continuum/contracts';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import type { ReactNode } from 'react';
import { ApiError } from '@/lib/api/errors';
import type * as ContextModule from '../shell/LiveContext';
import type * as FailedModule from './FailedPostsAlert';
import type * as GlanceModule from './PlannerWeekGlance';

const COLD_IMPORT_TIMEOUT_MS = 30_000;
const BRAND = '00000000-0000-4000-8000-0000000000b1';
const DRAFT = '00000000-0000-4000-8000-0000000000d1';

const sent: Array<{ path: string; method: string; body?: unknown }> = [];
let answer: () => unknown = () => ({});

mock.module('@/lib/api/http', () => ({
  request: async ({
    path,
    method = 'GET',
    body,
  }: {
    path: string;
    method?: string;
    body?: unknown;
  }) => {
    sent.push({ path, method, body });
    return answer();
  },
}));

let Failed: typeof FailedModule;
let Glance: typeof GlanceModule;
let Context: typeof ContextModule;
beforeAll(async () => {
  Failed = await import('./FailedPostsAlert');
  Glance = await import('./PlannerWeekGlance');
  Context = await import('../shell/LiveContext');
}, COLD_IMPORT_TIMEOUT_MS);
beforeEach(() => {
  sent.length = 0;
  answer = () => ({});
});
afterEach(cleanup);

const moduleOf = (type: string, archetype: 'alert' | 'calendar', data: unknown): LiveModule =>
  ({
    id: '00000000-0000-4000-8000-0000000000e1',
    brandId: BRAND,
    canvasId: null,
    type,
    archetype,
    title: 'Ejemplo',
    reason: 'Synthetic',
    origin: 'user',
    sessionRef: null,
    params: {},
    spec: { tool: 'planner', args: {} },
    envelope: { status: 'ready', source: { surface: 'http', endpoint: '/x' }, data },
    zone: 'focus',
    size: 'L',
    pinned: false,
    locked: false,
    state: 'active',
    turn: 0,
    createdAt: '2099-01-01T00:00:00.000Z',
    updatedAt: '2099-01-01T00:00:00.000Z',
    seq: 1,
  }) as LiveModule;

const FAILED: AlertData = {
  severity: 'critical',
  headline: '3 publicaciones no salieron',
  items: [
    {
      id: 'linkedin:connection_expired',
      title: 'LinkedIn · 2 publicaciones',
      when: 'lun 5 a mar 6',
      body: 'La conexión expiró. Vuelve a conectar la cuenta para recuperar el acceso.',
      tone: 'bad',
      platform: 'linkedin',
      href: '/organic?tab=planner&draftId=a&weekStartId=2099-01-05',
      action: { label: 'Reconectar LinkedIn', kind: 'href', value: '/settings/integrations' },
      failure: {
        kind: 'connection_expired',
        action: 'reconnect',
        tone: 'error',
        platform: 'linkedin',
        storedReason: null,
      },
      draftIds: ['a', 'b'],
    },
    {
      id: DRAFT,
      title: '«Reto de ejemplo»',
      when: 'mié 7 · 19:00',
      body: 'La plataforma está limitando las publicaciones de esta cuenta. Vuelve a programarla para más tarde.',
      tone: 'bad',
      platform: 'tiktok',
      href: `/organic?tab=planner&draftId=${DRAFT}&weekStartId=2099-01-07`,
      action: {
        label: 'Reprogramar',
        kind: 'href',
        value: `/organic?tab=planner&draftId=${DRAFT}`,
      },
      failure: {
        kind: 'rate_limited',
        action: 'reschedule',
        tone: 'error',
        platform: 'tiktok',
        storedReason: null,
      },
      draftIds: [DRAFT],
      revision: 'rev-1',
      dayId: '2099-01-07',
      time: '19:00',
    },
    {
      id: 'f',
      title: '«Promo de ejemplo»',
      body: 'No sabemos si salió. Revisa la cuenta antes de volver a publicarla.',
      tone: 'warning',
      platform: 'facebook',
      href: '/organic?tab=planner&draftId=f',
      action: {
        label: 'Revisar en el planner',
        kind: 'href',
        value: '/organic?tab=planner&draftId=f',
      },
      failure: {
        kind: 'unconfirmed',
        action: 'check_account',
        tone: 'unconfirmed',
        platform: 'facebook',
        storedReason: null,
      },
      draftIds: ['f'],
    },
  ],
};

function Providers({ children, shell }: { children: ReactNode; shell: boolean }) {
  const body = (
    <NextIntlClientProvider locale="es" messages={{}} timeZone="UTC">
      {children}
    </NextIntlClientProvider>
  );
  return shell ? (
    <Context.LiveContextProvider value={{ brandId: BRAND, canvasId: null, canvasLocked: false }}>
      {body}
    </Context.LiveContextProvider>
  ) : (
    body
  );
}

const drawFailed = (shell = true, data: AlertData = FAILED) => {
  const module = moduleOf('publish-failed-alert', 'alert', data);
  render(
    <Providers shell={shell}>
      <Failed.FailedPostsAlert
        data={data}
        fallback={() => <p>fallback</p>}
        module={module}
        size="L"
      />
    </Providers>,
  );
};
const row = (id: string) => document.querySelector(`[data-failure-row="${id}"]`) as HTMLElement;

describe('Publicaciones que no salieron', () => {
  it('draws one row per case with the planner’s sentence and button, the name opening the planner', () => {
    drawFailed();
    expect(screen.getByText('3 publicaciones no salieron')).toBeTruthy();
    const grouped = row('linkedin:connection_expired');
    expect(within(grouped).getByText('LinkedIn · 2 publicaciones').getAttribute('href')).toBe(
      '/organic?tab=planner&draftId=a&weekStartId=2099-01-05',
    );
    expect(
      within(grouped).getByText('Reconectar LinkedIn').closest('a')?.getAttribute('href'),
    ).toBe('/settings/integrations');
    const unsure = row('f');
    expect(unsure.dataset.tone).toBe('warning');
    expect(
      within(unsure).getByText('Revisar en el planner').closest('a')?.getAttribute('href'),
    ).toBe('/organic?tab=planner&draftId=f');
    expect(screen.getByText('Abrir el planner').getAttribute('href')).toBe('/organic?tab=planner');
  });

  it('reschedules through the planner chain and says so only after the read-back', async () => {
    answer = () => ({
      draft_id: DRAFT,
      status: 'scheduled',
      scheduled_date: '2099-01-08T01:00:00Z',
      updated_at: 'rev-2',
      day_id: '2099-01-07',
      time_label: '7:00 PM',
    });
    drawFailed();
    fireEvent.click(within(row(DRAFT)).getByText('Reprogramar'));
    expect(await screen.findByText('Reprogramar «Reto de ejemplo»')).toBeTruthy();
    expect(
      screen.getByText('TikTok deja que esta cuenta publique otra vez cuando pasan 24 horas.'),
    ).toBeTruthy();
    expect(within(row(DRAFT)).queryByText(/Reprogramada/)).toBeNull();
    fireEvent.click(screen.getByText(/^Reprogramar para el/));
    await waitFor(() => expect(within(row(DRAFT)).getByText(/Reprogramada/)).toBeTruthy());
    expect(sent).toEqual([
      {
        path: `/api/organic/calendar/drafts/${DRAFT}/reschedule-failed`,
        method: 'POST',
        body: { dayId: '2099-01-07', timeOfDay: '19:00', expected_updated_at: 'rev-1' },
      },
    ]);
    expect(within(row(DRAFT)).getByText('Confirmada al releer · 19:00')).toBeTruthy();
  });

  it('a refusal says why and never «Reprogramada»', async () => {
    answer = () => {
      throw new ApiError('refused', 409, undefined, { error: 'not_applied' } as never);
    };
    drawFailed();
    fireEvent.click(within(row(DRAFT)).getByText('Reprogramar'));
    fireEvent.click(await screen.findByText(/^Reprogramar para el/));
    expect(
      await screen.findByText(
        'No pudimos confirmar que quedó programada. Revisa la tarjeta en el planner.',
      ),
    ).toBeTruthy();
    expect(within(row(DRAFT)).queryByText(/Reprogramada/)).toBeNull();
  });

  it('a moment that already passed is refused and asks for another, never «Reprogramada»', async () => {
    answer = () => {
      throw new ApiError('refused', 409, undefined, { error: 'day_in_past' } as never);
    };
    drawFailed();
    fireEvent.click(within(row(DRAFT)).getByText('Reprogramar'));
    fireEvent.click(await screen.findByText(/^Reprogramar para el/));
    expect(await screen.findByText('Ese día y hora ya pasaron; elige otro.')).toBeTruthy();
    expect(within(row(DRAFT)).queryByText(/Reprogramada/)).toBeNull();
  });

  it('outside the Live shell nothing writes: «Reprogramar» opens the planner', () => {
    drawFailed(false);
    const button = within(row(DRAFT)).getByText('Reprogramar').closest('a');
    expect(button?.getAttribute('href')).toBe(`/organic?tab=planner&draftId=${DRAFT}`);
    expect(sent).toEqual([]);
  });

  it('production also names the first post in the old `body` and `actions`: it is drawn once', () => {
    const first = FAILED.items?.[0];
    if (!first?.action) throw new Error('the fixture names a first post with a button');
    drawFailed(true, {
      ...FAILED,
      body: `${first.title}: ${first.body}`,
      actions: [first.action],
    });
    expect(screen.getAllByText('LinkedIn · 2 publicaciones')).toHaveLength(1);
    expect(screen.queryByText(`${first.title}: ${first.body}`)).toBeNull();
    expect(screen.getAllByText('Reconectar LinkedIn')).toHaveLength(1);
    expect(document.querySelectorAll('[data-failure-row]')).toHaveLength(3);
  });

  it('a read without rows draws as the alert it always was', () => {
    drawFailed(true, { severity: 'warning', headline: 'Old read' });
    expect(screen.getByText('fallback')).toBeTruthy();
  });
});

const WEEK: CalendarData = {
  from: '2099-01-05',
  to: '2099-01-11',
  events: [
    {
      id: 'p1',
      date: '2099-01-05',
      time: '09:00',
      title: 'Publicada de ejemplo',
      status: 'Publicada',
      tone: 'good',
      action: {
        label: 'Abrir en el planner',
        kind: 'href',
        value: '/organic?tab=planner&draftId=p1&weekStartId=2099-01-05',
      },
    },
    {
      id: 'l1',
      date: '2099-01-07',
      time: '12:00',
      title: 'Desde la tarjeta',
      status: 'Programada',
      tone: 'info',
      badge: { label: 'Desde Live', tone: 'info' },
      action: {
        label: 'Abrir en el planner',
        kind: 'href',
        value: '/organic?tab=planner&draftId=l1&weekStartId=2099-01-07',
      },
    },
    { id: 'f1', date: '2099-01-07', title: 'Fallida', status: 'No salió', tone: 'bad' },
  ],
};

describe('Esta semana en el planner', () => {
  it('draws the seven days, each post opening the planner, «Desde Live» on what a card placed', () => {
    const module = moduleOf('planner-week-glance', 'calendar', WEEK);
    render(
      <Providers shell>
        <Glance.PlannerWeekGlance
          data={WEEK}
          fallback={() => <p>fallback</p>}
          module={module}
          size="L"
        />
      </Providers>,
    );
    expect(document.querySelectorAll('[data-day]')).toHaveLength(7);
    const placed = document.querySelector('[data-event-id="l1"]') as HTMLElement;
    expect(placed.getAttribute('href')).toBe(
      '/organic?tab=planner&draftId=l1&weekStartId=2099-01-07',
    );
    expect(within(placed).getByText('Desde Live')).toBeTruthy();
    expect(document.querySelector('[data-event-id="p1"] [data-badge]')).toBeNull();
    expect(screen.getByText('Abrir el planner').getAttribute('href')).toBe(
      '/organic?tab=planner&weekStartId=2099-01-05',
    );
    const legend = screen.getByLabelText('Estados');
    expect(
      within(legend)
        .getAllByRole('listitem')
        .map((item) => item.textContent),
    ).toEqual(['Publicada', 'Programada', 'No salió']);
    expect(sent).toEqual([]);
  });
});
