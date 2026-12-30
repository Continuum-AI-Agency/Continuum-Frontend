// Ejecutar's tab body, drawn from invented views (__fixtures__/executions.ts) through the real
// queries: each section the approved mockup holds, the client view without the agency's internal
// items, the buttons reaching their routes, and the calm "not available yet" while the routes
// answer 503 not_deployed. Stand-ins: the HTTP client (answers from the fixtures, records every
// write) and the toast.

import { afterEach, beforeAll, describe, expect, it, mock } from 'bun:test';
import { liveExecutionsHttpPath } from '@continuum/contracts';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { ApiError } from '@/lib/api/errors';
import { EXECUTE_BRAND_ID, EXECUTE_NOW, executeViews } from './__fixtures__/executions';

const COLD_IMPORT_TIMEOUT_MS = 30_000;

type Sent = { path: string; method: string; body: unknown };
const sent: Sent[] = [];
let mode: 'ok' | 'not_deployed' = 'ok';
let access = { canApprove: true, canPropose: true };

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
      return executeViews(access)[view];
    }
    if (url.pathname.startsWith('/api/live/actions')) return { pending: 2 };
    const all = Object.values(executeViews(access)).flatMap((v) => v.executions);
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
});

function Page({ audience = 'agency' as 'agency' | 'client', previewing = false }) {
  return (
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      <NextIntlClientProvider locale="es" timeZone="UTC" messages={{ dashboard, common }}>
        <ExecuteView
          brandId={EXECUTE_BRAND_ID}
          audience={audience}
          previewing={previewing}
          now={EXECUTE_NOW}
        />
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

describe('Ejecutar — the client view', () => {
  it('hides the internal items and puts the client side first', async () => {
    render(<Page audience="client" />);
    await screen.findByTestId('execute-view');
    // The client's own view: no note about what is hidden from them.
    expect(screen.queryByTestId('execute-client-banner')).toBeNull();
    expect(screen.queryAllByTestId('execute-internal')).toEqual([]);
    expect(
      within(screen.getByTestId('execute-column-pending')).getAllByTestId('execute-card'),
    ).toHaveLength(1);
    expect(screen.getByTestId('execute-blockers').textContent).toContain('Qué falta de tu lado');
    expect(screen.queryByTestId('execute-launch-code')).toBeNull();
    expect(screen.queryByTestId('execute-ask-client')).toBeNull();
    expect(screen.queryByTestId('execute-open-inbox')).toBeNull();
    // The client's side comes before the board.
    const order = [
      screen.getByTestId('execute-blockers'),
      screen.getByTestId('execute-plan'),
      screen.getByTestId('execute-actions'),
    ];
    for (let i = 1; i < order.length; i += 1) {
      expect(
        (order[i - 1] as HTMLElement).compareDocumentPosition(order[i] as HTMLElement) &
          Node.DOCUMENT_POSITION_FOLLOWING,
      ).toBeTruthy();
    }
  });

  it('reads no billing words: no credits on a card, in the detail or among the checks', async () => {
    render(<Page audience="client" />);
    await screen.findByTestId('execute-view');
    expect(screen.queryAllByTestId('execute-credits')).toEqual([]);
    const [card] = within(screen.getByTestId('execute-column-pending')).getAllByTestId(
      'execute-card',
    );
    await act(async () => {
      fireEvent.click(card as HTMLElement);
    });
    const sheet = await screen.findByTestId('execute-sheet');
    expect(within(sheet).queryByTestId('execute-sheet-credits')).toBeNull();
    expect(within(sheet).queryByTestId('execute-credits')).toBeNull();
    expect(sheet.textContent ?? '').not.toMatch(/crédito|saldo/i);
  });

  it('the agency reads the credits the same plans cost', async () => {
    render(<Page />);
    await screen.findByTestId('execute-view');
    expect(screen.getAllByTestId('execute-credits').length).toBeGreaterThan(0);
    const [card] = within(screen.getByTestId('execute-column-pending')).getAllByTestId(
      'execute-card',
    );
    await act(async () => {
      fireEvent.click(card as HTMLElement);
    });
    const sheet = await screen.findByTestId('execute-sheet');
    expect(within(sheet).getByTestId('execute-sheet-credits').textContent).toMatch(/crédito/i);
  });

  it('an owner previewing the client view is told what it hides', async () => {
    render(<Page audience="client" previewing />);
    await screen.findByTestId('execute-view');
    expect(screen.getByTestId('execute-client-banner').textContent).toContain(
      'Así lo ve el cliente',
    );
    expect(screen.queryAllByTestId('execute-internal')).toEqual([]);
  });

  it('lets a client approve what waits for their OK', async () => {
    render(<Page audience="client" />);
    const approve = await screen.findByTestId('execute-card-approve');
    await act(async () => {
      fireEvent.click(approve);
    });
    await waitFor(() => expect(writes()).toHaveLength(1));
    expect(writes()[0]?.path).toMatch(/\/approve$/);
    expect(writes()[0]?.body).toMatchObject({ brandId: EXECUTE_BRAND_ID, execute: false });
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
