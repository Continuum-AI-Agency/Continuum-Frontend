// Ejecutar's tab body, drawn from invented views (__fixtures__/executions.ts) through the real
// queries: each section the approved mockup holds, the client view without the agency's internal
// items, the buttons reaching their routes, and the calm "not available yet" while the routes
// answer 503 not_deployed. Stand-ins: the HTTP client (answers from the fixtures, records every
// write) and the toast.

import { afterEach, beforeAll, describe, expect, it, mock } from 'bun:test';
import type { Execution } from '@continuum/contracts';
import { liveExecutionsHttpPath } from '@continuum/contracts';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { ApiError } from '@/lib/api/errors';
import {
  EXECUTE_BRAND_ID,
  EXECUTE_NOW,
  executeViews,
  execution,
  step,
} from './__fixtures__/executions';

const COLD_IMPORT_TIMEOUT_MS = 30_000;

type Sent = { path: string; method: string; body: unknown };
const sent: Sent[] = [];
let mode: 'ok' | 'not_deployed' = 'ok';
let access = { canApprove: true, canPropose: true };
let extraActive: Execution[] = [];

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
      const listed = executeViews(access)[view];
      return view === 'active' && extraActive.length > 0
        ? { ...listed, executions: [...listed.executions, ...extraActive] }
        : listed;
    }
    if (url.pathname.startsWith('/api/live/actions')) return { pending: 2 };
    const all = [...extraActive, ...Object.values(executeViews(access)).flatMap((v) => v.executions)];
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
  extraActive = [];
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

// A member approved it and it waits for an admin: the 48 h restart from that approval, and the board
// says how long is left (F9, 2027-01-02).
describe('Ejecutar — a plan waiting for an admin', () => {
  it('says «Vence en X h si nadie lo aprueba» on its card', async () => {
    const since = new Date(EXECUTE_NOW.getTime() - 2 * 3_600_000).toISOString();
    const base = execution({ title: 'Subir el presupuesto del conjunto' });
    extraActive = [
      {
        ...base,
        source: 'live_chat',
        status: 'scheduled',
        scheduledFor: null,
        approval: { ...base.approval, approvedAt: since, waitingFor: 'admin', waitingSince: since },
      },
    ];
    render(<Page />);
    await waitFor(() =>
      expect(screen.getByTestId('execute-card-expires').textContent).toBe(
        'Vence en 46 h si nadie lo aprueba',
      ),
    );
  });
});

// A plan set aside (expired, replaced, no longer applies, discarded) says why in «Hecho», and its
// detail offers no action: the server refuses every one with 409 (2027-01-02 screens).
describe('Ejecutar — a plan set aside', () => {
  const setAside = (reason?: Execution['approval']['discardReason']): Execution => {
    const base = execution({ title: 'Bajar el presupuesto del conjunto' });
    return {
      ...base,
      source: 'live_chat',
      status: 'pending_approval',
      approval: {
        ...base.approval,
        discardedAt: EXECUTE_NOW.toISOString(),
        discardedBy: null,
        ...(reason ? { discardReason: reason } : {}),
      },
    };
  };

  it('its card in «Hecho» says why, with no «Falta aprobación»', async () => {
    extraActive = [setAside({ code: 'expired' })];
    render(<Page />);
    const done = await screen.findByTestId('execute-column-done');
    await waitFor(() =>
      expect(within(done).getByTestId('execute-card-set-aside').textContent).toBe(
        'Venció: pasaron 48 h sin que nadie lo decidiera.',
      ),
    );
    const card = within(done).getByTestId('execute-card-set-aside').closest('[data-testid="execute-card"]');
    expect(card?.querySelector('[data-testid="execute-card-needs-ok"]')).toBeNull();
  });

  it('its detail says why and offers no button', async () => {
    extraActive = [
      setAside({ code: 'replaced', replacedBy: { executionId: 'x-2', title: 'Pausar el conjunto' } }),
    ];
    render(<Page />);
    const done = await screen.findByTestId('execute-column-done');
    const reason = await within(done).findByTestId('execute-card-set-aside');
    fireEvent.click(reason);
    await waitFor(() =>
      expect(screen.getByTestId('execute-sheet-set-aside').textContent).toBe(
        'Reemplazada por una más nueva: Pausar el conjunto',
      ),
    );
    expect(screen.queryByTestId('execute-sheet-approve-run')).toBeNull();
    expect(screen.queryByTestId('execute-sheet-approve')).toBeNull();
    expect(screen.queryByTestId('execute-sheet-submit')).toBeNull();
  });

  it('its detail header names why it left, in a neutral pill, never «Pendiente»', async () => {
    for (const [reason, label] of [
      [{ code: 'expired' }, 'Vencido'],
      [{ code: 'replaced' }, 'Reemplazado'],
      [{ code: 'no_longer_applies' }, 'Ya no aplica'],
      [undefined, 'Descartado'],
    ] as const) {
      extraActive = [setAside(reason)];
      render(<Page />);
      const done = await screen.findByTestId('execute-column-done');
      fireEvent.click(await within(done).findByTestId('execute-card-set-aside'));
      const pill = await screen.findByTestId('execute-sheet-status');
      expect(pill.textContent).toBe(label);
      expect(pill.getAttribute('data-status')).toBe('set_aside');
      expect(pill.className).not.toContain('--live-chrome-neutral-soft');
      cleanup();
    }
  });

  // Follow-up 2027-01-02: a step of a plan set aside never ran, so it does not read «Pendiente».
  it('its detail says «No se aplicó» on each step, in a grey outline, never «Pendiente»', async () => {
    const aside = setAside({ code: 'expired' });
    extraActive = [
      {
        ...aside,
        steps: [step({ title: 'Bajar el presupuesto a $700' }), step({ title: 'Pausar el anuncio' })],
      },
    ];
    render(<Page />);
    const done = await screen.findByTestId('execute-column-done');
    fireEvent.click(await within(done).findByTestId('execute-card-set-aside'));
    const sheet = await screen.findByTestId('execute-sheet');
    await waitFor(() => expect(within(sheet).getAllByTestId('execute-step-status')).toHaveLength(2));
    for (const pill of within(sheet).getAllByTestId('execute-step-status')) {
      expect(pill.textContent).toBe('No se aplicó');
      expect(pill.getAttribute('data-step-pill')).toBe('not_applied');
      expect(pill.className).toContain('bg-transparent');
      expect(pill.className).not.toContain('--live-chrome-neutral-soft');
    }
  });

  // Follow-up 2027-01-02: the server names who discarded it (discardedByName); the tab says
  // «Descartado por Ana R.», and today's line when it does not know the name.
  it('a person’s «Descartar» names them, first name and initial, on its card and its detail', async () => {
    const aside = setAside();
    extraActive = [
      {
        ...aside,
        approval: {
          ...aside.approval,
          discardedBy: '22222222-2222-4222-8222-222222222222',
          discardedByName: 'Ana Rodríguez',
        },
      },
    ];
    render(<Page />);
    const done = await screen.findByTestId('execute-column-done');
    await waitFor(() =>
      expect(within(done).getByTestId('execute-card-set-aside').textContent).toBe(
        'Descartado por Ana R.',
      ),
    );
    fireEvent.click(within(done).getByTestId('execute-card-set-aside'));
    await waitFor(() =>
      expect(screen.getByTestId('execute-sheet-set-aside').textContent).toBe(
        'Descartado por Ana R.',
      ),
    );
  });

  it('a person’s «Descartar» with no name keeps today’s line', async () => {
    const aside = setAside();
    extraActive = [{ ...aside, approval: { ...aside.approval, discardedByName: null } }];
    render(<Page />);
    const done = await screen.findByTestId('execute-column-done');
    await waitFor(() =>
      expect(within(done).getByTestId('execute-card-set-aside').textContent).toBe(
        'Este plan se descartó: no se aplica.',
      ),
    );
    fireEvent.click(within(done).getByTestId('execute-card-set-aside'));
    await waitFor(() =>
      expect(screen.getByTestId('execute-sheet-set-aside').textContent).toBe(
        'Este plan se descartó: no se aplica.',
      ),
    );
  });
});

// FA3 (a), proposed 2027-01-02, not yet approved: all of Ejecutar speaks the brand's language, as
// the card in the chat does, whoever reads it. The tab sits in Live's chrome, so without this a
// Spanish reader of an English brand read Spanish labels around English plans and cards.
describe('Ejecutar — in the brand’s language (FA3 a)', () => {
  it('a Spanish reader of an English brand reads the board and the plan detail in English', async () => {
    const { LiveLocaleProvider } = await import('../shell/LiveLocaleProvider');
    extraActive = [
      execution({ title: 'Raise the prospecting budget to $500 a day', language: 'en' }),
    ];
    const en = {
      dashboard: (await import('../../../../messages/dashboard/en.json')).default,
      common: (await import('../../../../messages/common/en.json')).default,
    };
    render(
      <QueryClientProvider
        client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
      >
        <LiveLocaleProvider
          locale="es"
          messages={{ dashboard, common }}
          canvas={{ locale: 'en', messages: en }}
        >
          <ExecuteView brandId={EXECUTE_BRAND_ID} now={EXECUTE_NOW} />
        </LiveLocaleProvider>
      </QueryClientProvider>,
    );
    const pending = await screen.findByTestId('execute-column-pending');
    expect(within(pending).queryAllByText('Pending').length).toBeGreaterThan(0);
    expect(within(pending).queryAllByText('Pendiente')).toHaveLength(0);
    const card = within(pending)
      .getAllByTestId('execute-card')
      .find((c) => c.textContent?.includes('Raise the prospecting budget'));
    if (!card) throw new Error('no pending plan');
    fireEvent.click(card);
    const sheet = await screen.findByTestId('execute-sheet');
    expect(within(sheet).getByText('Plan detail')).toBeTruthy();
    await waitFor(() =>
      expect(within(sheet).getAllByTestId('execute-step-status')[0]?.textContent).toBe('Pending'),
    );
    expect(within(sheet).getByTestId('execute-sheet-approve-run').textContent).toBe(
      'Approve and run',
    );
  });
});
