// Ejecutar's tab body, drawn from invented views (__fixtures__/executions.ts) through the real
// queries: each section the approved mockup holds, the client view without the agency's internal
// items, the buttons reaching their routes, and the calm "not available yet" while the routes
// answer 503 not_deployed. Stand-ins: the HTTP client (answers from the fixtures, records every
// write) and the toast.

import { afterEach, beforeAll, describe, expect, it, mock } from 'bun:test';
import { type Execution, liveExecutionsHttpPath } from '@continuum/contracts';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { ApiError } from '@/lib/api/errors';
import {
  EXECUTE_BRAND_ID,
  EXECUTE_NOW,
  execution,
  executeViews,
  humanTask,
} from './__fixtures__/executions';

const COLD_IMPORT_TIMEOUT_MS = 30_000;

type Sent = { path: string; method: string; body: unknown };
const sent: Sent[] = [];
let mode: 'ok' | 'not_deployed' = 'ok';
let access = { canApprove: true, canPropose: true };
/** Rows a test adds to a view, after the fixtures' own. */
let extra: { active: Execution[]; history: Execution[] } = { active: [], history: [] };
const viewOf = (view: keyof ReturnType<typeof executeViews>) => {
  const base = executeViews(access)[view];
  const more = view === 'active' || view === 'history' ? extra[view] : [];
  return { ...base, executions: [...base.executions, ...more] };
};

mock.module('@/lib/api/http', () => {
  const request = async ({
    path,
    method = 'GET',
    body,
  }: {
    path: string;
    method?: string;
    body?: unknown;
  }) => {
    sent.push({ path, method, body });
    if (mode === 'not_deployed')
      throw new ApiError('not deployed', 503, undefined, {
        error: 'not_deployed',
        message: 'not deployed',
      });
    const url = new URL(path, 'http://x');
    if (url.pathname === liveExecutionsHttpPath('list') && method === 'GET') {
      const view = url.searchParams.get('view') as keyof ReturnType<typeof executeViews>;
      return viewOf(view);
    }
    if (url.pathname.startsWith('/api/live/actions')) return { pending: 2 };
    const all = [
      ...Object.values(executeViews(access)).flatMap((v) => v.executions),
      ...extra.active,
      ...extra.history,
    ];
    const id = url.pathname.split('/')[5] ?? '';
    const execution = all.find((e) => e.id === id) ?? all[0];
    return { execution, events: [], access };
  };
  return { request, http: { request } };
});
mock.module('@/lib/supabase/realtime', () => ({ subscribeToRowBroadcasts: () => () => {} }));
const toasts: string[] = [];
mock.module('@/components/ui/ToastProvider', () => ({
  useToastContext: () => ({ show: ({ title }: { title: string }) => toasts.push(title) }),
  ToastProvider: ({ children }: { children: unknown }) => children,
}));

const dashboard = (await import('../../../../messages/dashboard/es.json')).default;
const common = (await import('../../../../messages/common/es.json')).default;

let ExecuteView: typeof import('./ExecuteView').ExecuteView;
beforeAll(async () => {
  ({ ExecuteView } = await import('./ExecuteView'));
}, COLD_IMPORT_TIMEOUT_MS);
afterEach(() => {
  cleanup();
  sent.length = 0;
  toasts.length = 0;
  mode = 'ok';
  access = { canApprove: true, canPropose: true };
  extra = { active: [], history: [] };
});

function Page() {
  return (
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      <NextIntlClientProvider locale="es" timeZone="UTC" messages={{ dashboard, common }}>
        <ExecuteView brandId={EXECUTE_BRAND_ID} now={EXECUTE_NOW} />
      </NextIntlClientProvider>
    </QueryClientProvider>
  );
}

const writes = () => sent.filter((call) => call.method !== 'GET');

describe('Ejecutar — the sections', () => {
  it('draws the hero, the board, the plan, the launches, the blockers and the verdicts', async () => {
    render(<Page />);
    await screen.findByTestId('execute-view');
    expect(screen.getByTestId('execute-hero-line').textContent).toContain(
      'cosas para cerrar esta semana',
    );
    // The board's four columns, the mirrors in Hecho.
    for (const column of ['pending', 'scheduled', 'running', 'done']) {
      expect(screen.getByTestId(`execute-column-${column}`)).toBeTruthy();
    }
    expect(
      within(screen.getByTestId('execute-column-pending')).getAllByTestId('execute-card'),
    ).toHaveLength(3);
    expect(
      within(screen.getByTestId('execute-column-done')).getAllByTestId('execute-card').length,
    ).toBeGreaterThan(2);
    // Credits on every writable card.
    expect(
      within(screen.getByTestId('execute-column-pending')).getAllByTestId('execute-credits')[0]
        ?.textContent,
    ).toBe('5 créditos');
    await waitFor(() => expect(screen.getAllByTestId('execute-task')).toHaveLength(6));
    expect(screen.getAllByTestId('execute-launch')).toHaveLength(3);
    expect(screen.getAllByTestId('execute-blocker')).toHaveLength(4);
    expect(screen.getAllByTestId('execute-worked-row').length).toBeGreaterThan(2);
    // The recommended actions still to decide open their queue from here.
    expect((await screen.findByTestId('execute-open-inbox')).textContent).toContain(
      '2 por decidir',
    );
  });

  it('turns "Lanzar" on only when every check passes, and launches through the execute route', async () => {
    render(<Page />);
    const launches = await screen.findAllByTestId('execute-launch');
    const states = launches.map(
      (card) => within(card).getByTestId('execute-launch-state').textContent,
    );
    expect(states).toEqual(['Todo en orden', 'Falta 1 control', 'Faltan 2 controles']);
    const buttons = launches.map(
      (card) => within(card).getByTestId('execute-launch-go') as HTMLButtonElement,
    );
    expect(buttons.map((button) => button.disabled)).toEqual([false, true, true]);
    await act(async () => {
      fireEvent.click(buttons[0] as HTMLButtonElement);
    });
    await waitFor(() => expect(writes()).toHaveLength(1));
    const id = launches[0]?.getAttribute('data-execution-id') ?? '';
    expect(writes()[0]).toMatchObject({
      method: 'POST',
      path: liveExecutionsHttpPath('execute', id),
    });
  });

  it('"Pedir al cliente" opens the message to copy, and sends nothing', async () => {
    render(<Page />);
    const [first] = await screen.findAllByTestId('execute-blocker');
    await act(async () => {
      fireEvent.click(within(first as HTMLElement).getByTestId('execute-ask-client'));
    });
    expect(within(first as HTMLElement).getByTestId('execute-ask-text').textContent).toContain(
      'acceso de administrador',
    );
    expect(writes()).toEqual([]);
  });

  it('a done card undoes through the undo route', async () => {
    render(<Page />);
    const done = await screen.findByTestId('execute-column-done');
    const [undo] = within(done).getAllByTestId('execute-card-undo');
    await act(async () => {
      fireEvent.click(undo as HTMLElement);
    });
    await waitFor(() => expect(writes()).toHaveLength(1));
    expect(writes()[0]?.path).toMatch(/\/undo$/);
  });
});

// «Proponer de nuevo» (owner 2026-12-30): an old chat task that asked for a change is proposed again
// from the chat with today's values; once the new plan applies, the old task closes and links to it.
describe('Ejecutar — «Proponer de nuevo»', () => {
  const OLD_TITLE = 'Bajar a $800 al día el presupuesto de la campaña Remarketing';
  const oldTask = (title = OLD_TITLE): Execution =>
    execution({
      id: '00000000-0000-4000-8000-0000000000f1',
      title,
      source: 'live_chat',
      status: 'pending_approval',
      steps: [humanTask(title, 'Por asignar', 'team', 2, 'Bajar el presupuesto.', 'pending')],
    });

  it('a task that asked for a change offers it, and the button writes the request in the chat', async () => {
    extra.active = [oldTask()];
    const asked: unknown[] = [];
    const listener = (event: Event) => asked.push((event as CustomEvent).detail);
    window.addEventListener('live:repropose', listener);
    try {
      render(<Page />);
      const pending = await screen.findByTestId('execute-column-pending');
      const card = within(pending)
        .getAllByTestId('execute-card')
        .find((c) => c.getAttribute('data-execution-id') === oldTask().id) as HTMLElement;
      expect(within(card).getByTestId('execute-card-legacy').textContent).toBe(
        'No se aplicó: era un cambio',
      );
      expect(card.textContent).toContain('Jaina te la propone otra vez con los valores de hoy');
      await act(async () => {
        fireEvent.click(within(card).getByTestId('execute-card-repropose'));
      });
      expect(asked).toEqual([
        {
          brandId: EXECUTE_BRAND_ID,
          executionId: oldTask().id,
          text: `${OLD_TITLE}. Propónmelo con los valores de hoy.`,
        },
      ]);
      // It only writes in the chat: nothing is sent, and the card's own detail does not open.
      expect(writes()).toEqual([]);
      expect(screen.queryByTestId('execute-sheet')).toBeNull();
    } finally {
      window.removeEventListener('live:repropose', listener);
    }
  });

  it('is not offered on a task that needs its person, nor to a role that may not propose', async () => {
    extra.active = [oldTask('Grabar tres videos nuevos para enero')];
    render(<Page />);
    await screen.findByTestId('execute-column-pending');
    expect(screen.getByTestId('execute-card-legacy').textContent).toBe('Elige responsable');
    expect(screen.queryByTestId('execute-card-repropose')).toBeNull();
    cleanup();
    access = { canApprove: true, canPropose: false };
    extra.active = [oldTask()];
    render(<Page />);
    await screen.findByTestId('execute-card-legacy');
    expect(screen.queryByTestId('execute-card-repropose')).toBeNull();
  });

  it('the old task, closed by the plan that replaced it, is done and opens that plan', async () => {
    const NEW_ID = '00000000-0000-4000-8000-0000000000f2';
    const NEW_TITLE = 'Bajar el presupuesto diario de Remarketing a $800';
    extra.history = [
      {
        ...oldTask(),
        status: 'done',
        executedAt: EXECUTE_NOW.toISOString(),
        steps: oldTask().steps.map((s) => ({ ...s, status: 'skipped' as const })),
        replacedBy: { executionId: NEW_ID, title: NEW_TITLE },
      },
      execution({
        id: NEW_ID,
        title: NEW_TITLE,
        status: 'done',
        executedAt: EXECUTE_NOW.toISOString(),
        replaces: { executionId: oldTask().id, title: OLD_TITLE },
      }),
    ];
    render(<Page />);
    const done = await screen.findByTestId('execute-column-done');
    const card = await waitFor(() => {
      const found = within(done)
        .getAllByTestId('execute-card')
        .find((c) => c.getAttribute('data-execution-id') === oldTask().id);
      if (!found) throw new Error('not on the board yet');
      return found;
    });
    expect(within(card).queryByTestId('execute-card-legacy')).toBeNull();
    const link = within(card).getByTestId('execute-card-replaced-by');
    expect(link.textContent).toBe(`Reemplazada por ${NEW_TITLE}`);
    await act(async () => {
      fireEvent.click(within(link).getByRole('button'));
    });
    const sheet = await screen.findByTestId('execute-sheet');
    expect(sheet.textContent).toContain(NEW_TITLE);
  });
});

// One Ejecutar for every role (owner 2026-12-30): no view switch, no client banner, nothing hidden.
// What a role may not do reads as a disabled action, from the Backend's `access`.
describe('Ejecutar — one page for every role', () => {
  it('draws no client banner and keeps the Optimizer’s own items and the board first', async () => {
    render(<Page />);
    const view = await screen.findByTestId('execute-view');
    expect(view.hasAttribute('data-audience')).toBe(false);
    expect(screen.queryByTestId('execute-client-banner')).toBeNull();
    expect(screen.queryAllByTestId('execute-internal').length).toBeGreaterThan(0);
    expect(screen.getByTestId('execute-blockers').textContent).toContain('Qué falta del cliente');
    const order = [
      screen.getByTestId('execute-actions'),
      screen.getByTestId('execute-plan'),
      screen.getByTestId('execute-blockers'),
    ];
    for (let i = 1; i < order.length; i += 1) {
      expect(
        (order[i - 1] as HTMLElement).compareDocumentPosition(order[i] as HTMLElement) &
          Node.DOCUMENT_POSITION_FOLLOWING,
      ).toBeTruthy();
    }
  });

  it('a role the Backend does not let approve reads the same page, with "Lanzar" off', async () => {
    access = { canApprove: false, canPropose: false };
    render(<Page />);
    const launches = await screen.findAllByTestId('execute-launch');
    expect(screen.queryByTestId('execute-client-banner')).toBeNull();
    const buttons = launches.map(
      (card) => within(card).getByTestId('execute-launch-go') as HTMLButtonElement,
    );
    expect(buttons.map((button) => button.disabled)).toEqual([true, true, true]);
  });
});

describe('Ejecutar — not deployed yet', () => {
  it('says calmly that it is not available, and never errors', async () => {
    mode = 'not_deployed';
    render(<Page />);
    const calm = await screen.findByTestId('execute-not-deployed');
    expect(calm.textContent).toContain('todavía no está disponible');
    expect(screen.queryByTestId('execute-failed')).toBeNull();
  });
});
