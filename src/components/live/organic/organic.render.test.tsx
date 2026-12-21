// The organic calendar as a person meets it: pieces with their thumbnail and whether they can
// publish, a drag (and the menu that does the same without a pointer) that PROPOSES a move, the
// refusals, and "Plan the week" filing one proposal. The HTTP client is the only stub; the payloads
// are the synthetic shape fixture (no real client data in this public repo).

import { afterEach, beforeAll, beforeEach, describe, expect, it, mock } from 'bun:test';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import type { ReactNode } from 'react';
import { ApiError } from '@/lib/api/errors';
import dashboardEn from '../../../../messages/dashboard/en.json';
import dashboardEs from '../../../../messages/dashboard/es.json';
import {
  PIECE,
  SYNTHETIC_BRAND_ID,
  SYNTHETIC_MODULE_ID,
  syntheticModule,
  syntheticWeek,
} from './__fixtures__/week.synthetic';
import type * as OrganicModule from './index';

/** The first import compiles the module graph, which is slow when many files run at once. */
const COLD_IMPORT_TIMEOUT_MS = 30_000;

type Sent = { path: string; method: string; body?: unknown };
const sent: Sent[] = [];
const toasts: Array<{ title: string; description?: string; variant?: string }> = [];

const ACTION_ID = '00000000-0000-4000-8000-0000000000c1';
const actionOf = (id = ACTION_ID) => ({
  id,
  brandId: SYNTHETIC_BRAND_ID,
  origin: 'live_executable',
  sourceRef: { id: 'organic-reschedule:x' },
  kind: 'schedule',
  title: 'Mover una pieza',
  target: { platform: 'organic', level: 'post', id: 'x', name: 'Pieza' },
  before: [],
  after: [],
  projectedImpact: null,
  status: 'proposed',
  confirm: { tool: 'planner_manage', action: 'reschedule_many', args: {} },
  writesPlatform: false,
  requiresAdmin: false,
  adminReasons: [],
  sessionRef: null,
  proposedBy: { agent: 'user', userId: null },
  decidedBy: null,
  decidedAt: null,
  note: null,
  error: null,
  receipt: null,
  revertOf: null,
  revertedBy: null,
  expiresAt: null,
  createdAt: '2099-01-01T00:00:00.000Z',
  updatedAt: '2099-01-01T00:00:00.000Z',
  seq: 1,
});

/** What the next call answers; each test sets what it needs. */
const answers: {
  reschedule: () => unknown;
  planWeek: Array<() => unknown>;
} = {
  reschedule: () => ({ action: actionOf() }),
  planWeek: [],
};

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
    if (path === '/api/live/organic/reschedule') return answers.reschedule();
    if (path === '/api/live/organic/plan-week') {
      const next = answers.planWeek.shift();
      if (!next) throw new Error('no plan-week answer queued');
      return next();
    }
    throw new Error(`unexpected ${method} ${path}`);
  },
}));
mock.module('@/components/ui/ToastProvider', () => ({
  useToastContext: () => ({
    show: (options: { title: string; description?: string; variant?: string }) => {
      toasts.push(options);
    },
  }),
}));

let Organic: typeof OrganicModule;
beforeAll(async () => {
  Organic = await import('./index');
}, COLD_IMPORT_TIMEOUT_MS);
beforeEach(() => {
  sent.length = 0;
  toasts.length = 0;
  answers.reschedule = () => ({ action: actionOf() });
  answers.planWeek = [];
});
afterEach(cleanup);

function Providers({ locale = 'es', children }: { locale?: string; children: ReactNode }) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return (
    <QueryClientProvider client={client}>
      <NextIntlClientProvider
        locale={locale}
        messages={{ dashboard: locale === 'en' ? dashboardEn : dashboardEs }}
        timeZone="UTC"
      >
        {children}
      </NextIntlClientProvider>
    </QueryClientProvider>
  );
}

const FUTURE = syntheticWeek('2099-01-05', { withTray: true });

const drawn = (data = FUTURE, locale = 'es') =>
  render(
    <Providers locale={locale}>
      <Organic.WeekCalendar module={syntheticModule(data)} />
    </Providers>,
  );

const card = (id: string) => document.querySelector(`[data-card="${id}"]`) as HTMLElement;
const day = (key: string) => document.querySelector(`[data-day="${key}"]`) as HTMLElement;

async function chooseMove(pieceId: string, toDay: string) {
  const trigger = within(card(pieceId)).getByTestId('move-menu');
  // A person's click: the press, then the click (the menu opens on the press).
  fireEvent.pointerDown(trigger, { button: 0, pointerType: 'mouse', isPrimary: true });
  fireEvent.mouseDown(trigger, { button: 0 });
  fireEvent.pointerUp(trigger, { button: 0, pointerType: 'mouse', isPrimary: true });
  fireEvent.mouseUp(trigger, { button: 0 });
  fireEvent.click(trigger);
  const item = await waitFor(() => {
    const found = document.querySelector(`[data-move-to="${toDay}"]`) as HTMLElement | null;
    if (!found) throw new Error('menu not open');
    return found;
  });
  fireEvent.click(item);
}

describe('the week', () => {
  it('draws a column per day with each piece: thumbnail, caption, and whether it can publish', () => {
    drawn();
    expect(document.querySelectorAll('[data-day]').length).toBe(8);
    expect(day('2099-01-05').getAttribute('data-drop')).toBe('accepts');
    expect(day('unscheduled').getAttribute('data-drop')).toBe('refuses');

    const ready = card(PIECE.ready);
    expect(ready.getAttribute('data-readiness')).toBe('ready');
    expect(within(ready).getByText('Lista')).toBeTruthy();
    expect(within(ready).getByText('Pieza de ejemplo: lanzamiento de la colección')).toBeTruthy();
    expect(ready.querySelector('img')?.getAttribute('src')).toBe(
      'https://cdn.example.test/piece-1.jpg',
    );
    expect(within(ready).getByTestId('readiness-sentence').textContent).toBe('Lista para publicar');

    const blocked = card(PIECE.blocked);
    expect(blocked.getAttribute('data-readiness')).toBe('blocked');
    expect(within(blocked).getByText('Con bloqueos')).toBeTruthy();
    expect(blocked.textContent).toContain('Falta una imagen antes de publicar');
    expect(blocked.querySelector('img')).toBeNull();
    expect(blocked.querySelector('[data-thumbnail="none"]')).not.toBeNull();

    expect(card(PIECE.failed).getAttribute('data-readiness')).toBe('failed');
    expect(card('post-synthetic-1').getAttribute('data-readiness')).toBe('published');
    expect(screen.getByTestId('week-counts').textContent).toContain('3 listas');
    expect(screen.getByTestId('week-counts').textContent).toContain('2 con bloqueos');
  });

  it('only a draft the planner can move has a drag handle and a move menu', () => {
    drawn();
    const handles = [...document.querySelectorAll('[data-drag-handle]')].map((el) =>
      el.getAttribute('data-drag-handle'),
    );
    expect(handles.sort()).toEqual(
      [PIECE.blocked, PIECE.ready, PIECE.scheduled, PIECE.unscheduled].sort(),
    );
    for (const id of [PIECE.failed, 'post-synthetic-1', 'suggest:2099-01-10']) {
      expect(card(id).querySelector('[data-drag-handle]')).toBeNull();
      expect(within(card(id)).queryByTestId('move-menu')).toBeNull();
    }
  });

  it('shows the idea on an empty day with its ask, and says the empty days are empty', () => {
    drawn();
    const idea = card('suggest:2099-01-10');
    expect(idea.getAttribute('data-kind')).toBe('suggestion');
    expect(within(idea).getByText('Sugerencia')).toBeTruthy();
    expect(within(idea).getByText('Pedir esta pieza')).toBeTruthy();
    expect(within(day('2099-01-11')).getByText('Sin piezas')).toBeTruthy();
  });

  it('speaks English when the locale is English', () => {
    drawn(FUTURE, 'en');
    expect(screen.getByTestId('plan-week').textContent).toContain('Plan the week');
    expect(screen.getByTestId('week-counts').textContent).toContain('3 ready');
    expect(within(card(PIECE.ready)).getByTestId('readiness-sentence').textContent).toBe(
      'Ready to publish',
    );
  });

  it('a module that is not ready is drawn by the generic body, not as a calendar', () => {
    render(
      <Providers>
        <Organic.WeekCalendar
          module={syntheticModule(FUTURE, {
            envelope: {
              status: 'missing',
              source: { surface: 'mcp', tool: 'planner_manage', action: 'get_week' },
              reasonCode: 'needs_plan',
              reason: 'This brand does not include Organic Plus.',
            },
          })}
        />
      </Providers>,
    );
    expect(screen.queryByTestId('organic-week')).toBeNull();
    expect(document.body.textContent).toContain('This brand does not include Organic Plus.');
  });
});

describe('moving a piece', () => {
  it('the menu proposes the move: one POST with the draft and the day, the card shows it as proposed', async () => {
    drawn();
    await chooseMove(PIECE.ready, '2099-01-08');
    await waitFor(() => expect(sent.length).toBe(1));
    expect(sent[0]).toEqual({
      path: '/api/live/organic/reschedule',
      method: 'POST',
      body: { brandId: SYNTHETIC_BRAND_ID, moves: [{ draftId: PIECE.ready, day: '2099-01-08' }] },
    });
    await waitFor(() => expect(card(PIECE.ready).getAttribute('data-pending-move')).toBe('true'));
    expect(day('2099-01-08').contains(card(PIECE.ready))).toBe(true);
    expect(day('2099-01-05').contains(card(PIECE.ready))).toBe(false);
    expect(within(card(PIECE.ready)).getByTestId('pending-move').textContent).toBe('Propuesto');
    expect(toasts[0]?.title).toBe('Movimiento enviado a la Bandeja');
  });

  it('a refusal from the Backend leaves the card where it was and says why', async () => {
    answers.reschedule = () => {
      throw new ApiError('Ese día ya pasó', 400, undefined, { error: 'day_in_past' } as never);
    };
    drawn();
    await chooseMove(PIECE.ready, '2099-01-08');
    await waitFor(() => expect(toasts.length).toBe(1));
    expect(toasts[0]).toMatchObject({
      title: 'No se pudo proponer el movimiento',
      variant: 'error',
    });
    expect(toasts[0]?.description).toBe('Ese día ya pasó.');
    expect(card(PIECE.ready).getAttribute('data-pending-move')).toBeNull();
    expect(day('2099-01-05').contains(card(PIECE.ready))).toBe(true);
  });

  it('a week that has passed offers no day to move to, and its columns take no drop', () => {
    drawn(syntheticWeek('2020-01-06'));
    expect(document.querySelectorAll('[data-drop="accepts"]').length).toBe(0);
    expect(screen.queryAllByTestId('move-menu').length).toBe(0);
  });

  it('a drag onto another day proposes it the same way (pointer drag, rects measured by hand)', async () => {
    const original = Element.prototype.getBoundingClientRect;
    const COLUMN = 200;
    Element.prototype.getBoundingClientRect = function rect(this: Element) {
      const own = this.getAttribute('data-day');
      const column = this.closest('[data-day]')?.getAttribute('data-day');
      const index = [...document.querySelectorAll('[data-day]')].findIndex(
        (el) => el.getAttribute('data-day') === (own ?? column),
      );
      const left = Math.max(0, index) * COLUMN;
      const isColumn = own !== null;
      const box = isColumn
        ? { left, top: 0, width: COLUMN - 10, height: 600 }
        : { left: left + 5, top: 60, width: 150, height: 90 };
      return {
        ...box,
        right: box.left + box.width,
        bottom: box.top + box.height,
        x: box.left,
        y: box.top,
        toJSON: () => ({}),
      } as DOMRect;
    };
    try {
      drawn();
      const handle = card(PIECE.ready).querySelector('[data-drag-handle]') as HTMLElement;
      fireEvent.pointerDown(handle, {
        clientX: 20,
        clientY: 80,
        button: 0,
        isPrimary: true,
        pointerId: 1,
      });
      fireEvent.pointerMove(document, { clientX: 20 + COLUMN * 3, clientY: 80, pointerId: 1 });
      fireEvent.pointerMove(document, { clientX: 20 + COLUMN * 3 + 2, clientY: 82, pointerId: 1 });
      fireEvent.pointerUp(document, { clientX: 20 + COLUMN * 3 + 2, clientY: 82, pointerId: 1 });
      await waitFor(() => expect(sent.length).toBe(1), { timeout: 2000 });
      expect(sent[0]?.body).toEqual({
        brandId: SYNTHETIC_BRAND_ID,
        moves: [{ draftId: PIECE.ready, day: '2099-01-08' }],
      });
    } finally {
      Element.prototype.getBoundingClientRect = original;
      // dnd-kit swallows clicks on the document until 50 ms after a drop; without this wait the
      // next test's menu click can land inside that window and never reach the item.
      await new Promise((resolve) => setTimeout(resolve, 60));
    }
  });

  it('a piece with no day is given one by dropping it on a day', async () => {
    drawn();
    await chooseMove(PIECE.unscheduled, '2099-01-06');
    await waitFor(() => expect(sent.length).toBe(1));
    expect(sent[0]?.body).toEqual({
      brandId: SYNTHETIC_BRAND_ID,
      moves: [{ draftId: PIECE.unscheduled, day: '2099-01-06' }],
    });
    await waitFor(() => expect(day('2099-01-06').contains(card(PIECE.unscheduled))).toBe(true));
    // The tray empties, so its column goes.
    await waitFor(() =>
      expect(document.querySelector('[data-day="unscheduled"]') === null).toBe(true),
    );
  });
});

describe('planning the week', () => {
  const placements = [
    { day: '2099-01-06', at: '2099-01-06T15:00:00.000Z', summary: 'instagram · reel · Idea uno' },
    { day: '2099-01-08', summary: 'instagram · post · Idea dos' },
    { day: '2099-01-10', summary: 'tiktok · video · Idea tres' },
  ];

  it('asks for the week shown, then shows every proposed piece on its day and offers the inbox', async () => {
    answers.planWeek = [
      () => ({ status: 'proposed', moduleId: SYNTHETIC_MODULE_ID, action: actionOf(), placements }),
    ];
    const opened: Event[] = [];
    window.addEventListener(Organic.LIVE_OPEN_INBOX_EVENT, (event) => opened.push(event));
    drawn();
    fireEvent.click(screen.getByTestId('plan-week'));
    await waitFor(() => expect(screen.getByTestId('plan-proposed')).toBeTruthy());
    expect(sent[0]).toEqual({
      path: '/api/live/organic/plan-week',
      method: 'POST',
      body: { brandId: SYNTHETIC_BRAND_ID, weekStart: '2099-01-05' },
    });
    expect(screen.getByTestId('plan-proposed').textContent).toContain(
      '3 piezas propuestas para la semana',
    );
    expect(screen.getByTestId('plan-proposed').textContent).toContain('Nada se publica');
    expect(day('2099-01-06').querySelectorAll('[data-proposal]').length).toBe(1);
    expect(day('2099-01-08').textContent).toContain('Idea dos');
    expect(day('2099-01-10').textContent).toContain('Idea tres');

    fireEvent.click(within(screen.getByTestId('plan-proposed')).getByText('Ver en la Bandeja'));
    expect(opened.length).toBe(1);

    fireEvent.click(within(screen.getByTestId('plan-proposed')).getByLabelText('Cerrar'));
    expect(screen.queryByTestId('plan-proposed')).toBeNull();
    expect(document.querySelectorAll('[data-proposal]').length).toBe(0);
  });

  it('keeps asking, with the module the Backend named, while the agent plans: never starts a second plan', async () => {
    answers.planWeek = [
      () => ({ status: 'planning', moduleId: SYNTHETIC_MODULE_ID, retryAfterSeconds: 1 }),
      () => ({ status: 'proposed', moduleId: SYNTHETIC_MODULE_ID, action: actionOf(), placements }),
    ];
    drawn();
    fireEvent.click(screen.getByTestId('plan-week'));
    await waitFor(() => expect(screen.getByTestId('plan-progress')).toBeTruthy());
    expect((screen.getByTestId('plan-week') as HTMLButtonElement).disabled).toBe(true);
    await waitFor(() => expect(screen.getByTestId('plan-proposed')).toBeTruthy(), {
      timeout: 6000,
    });
    expect(sent.map((s) => (s.body as { moduleId?: string }).moduleId)).toEqual([
      undefined,
      SYNTHETIC_MODULE_ID,
    ]);
  });

  it("says it could not plan, with the Backend's reason, and offers to close the message", async () => {
    answers.planWeek = [
      () => {
        throw new ApiError('boom', 502, undefined, { error: 'proposal_failed' } as never);
      },
    ];
    drawn();
    fireEvent.click(screen.getByTestId('plan-week'));
    const failed = await screen.findByTestId('plan-failed');
    expect(failed.textContent).toContain('No se pudo planear la semana');
    expect(failed.textContent).toContain('El agente orgánico no pudo armar la semana');
    expect((screen.getByTestId('plan-week') as HTMLButtonElement).disabled).toBe(false);
    fireEvent.click(within(failed).getByText('Cerrar'));
    expect(screen.queryByTestId('plan-failed')).toBeNull();
  });
});
