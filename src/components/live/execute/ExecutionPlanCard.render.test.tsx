// The Ejecutar card in the Live chat, from a `data-jaina-execution-plan` part: the part is read
// with liveExecutionPlanFrameSchema (transcript.ts), each button reaches its route ("Aprobar y
// ejecutar" → approve {execute: true}; "Editar" → PATCH; "Mandar a Ejecutar" only opens the tab),
// and every 409 the Backend answers says what it means. Stand-ins: the HTTP client and the toast.

import { afterEach, beforeAll, describe, expect, it, mock } from 'bun:test';
import {
  JAINA_UI_DATA_PART,
  type LiveExecutionPlanFrame,
  liveExecutionsHttpPath,
} from '@continuum/contracts';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { ApiError } from '@/lib/api/errors';
import { check, EXECUTE_BRAND_ID, execution, step } from './__fixtures__/executions';

const COLD_IMPORT_TIMEOUT_MS = 30_000;

type Sent = { path: string; method: string; body: unknown };
const sent: Sent[] = [];
let refusal: { status: number; error: string; message: string } | null = null;

const plan = execution({
  title: 'Subir el presupuesto de prospección a $500 por día',
  summary: 'Un paso, en la campaña de prospección.',
  steps: [
    step({
      title: 'Subir el presupuesto diario',
      diff: {
        target: { platform: 'meta', level: 'campaign', id: 'c-1', name: 'DEMO_PROSP' },
        rows: [{ field: 'daily_budget', label: 'Presupuesto diario', before: 400, after: 500 }],
      },
    }),
  ],
  expectedImpact: { text: '+12 resultados por semana', metric: 'results', better: 'up' },
});
const redPlan = execution({
  title: 'Programar el carrusel ayer',
  steps: [step({ title: 'Programar', checks: [check('dates', 'red', 'La fecha ya pasó')] })],
});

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
    if (refusal)
      throw new ApiError(refusal.message, refusal.status, undefined, {
        error: refusal.error,
        message: refusal.message,
      });
    return {
      execution: { ...plan, status: 'running' },
      events: [],
      access: { canApprove: true, canPropose: true },
    };
  };
  return { request, http: { request } };
});
const toasts: string[] = [];
mock.module('@/components/ui/ToastProvider', () => ({
  useToastContext: () => ({ show: ({ title }: { title: string }) => toasts.push(title) }),
  ToastProvider: ({ children }: { children: unknown }) => children,
}));

let ExecutionPlanCard: typeof import('./ExecutionPlanCard').ExecutionPlanCard;
let LiveContextProvider: typeof import('../shell/LiveContext').LiveContextProvider;
let executionPlansOf: typeof import('../composer/transcript').executionPlansOf;
let LIVE_OPEN_EXECUTE_EVENT: string;
beforeAll(async () => {
  ({ ExecutionPlanCard } = await import('./ExecutionPlanCard'));
  ({ LiveContextProvider } = await import('../shell/LiveContext'));
  ({ executionPlansOf } = await import('../composer/transcript'));
  ({ LIVE_OPEN_EXECUTE_EVENT } = await import('./events'));
}, COLD_IMPORT_TIMEOUT_MS);
afterEach(() => {
  cleanup();
  sent.length = 0;
  toasts.length = 0;
  refusal = null;
});

const frameOf = (e = plan): LiveExecutionPlanFrame => ({
  partId: `execution:${e.id}`,
  execution: e,
  actions: ['approve_and_execute', 'send_to_execute', 'edit'],
  access: { canApprove: true, canPropose: true },
});

function Card({ frame = frameOf() }: { frame?: LiveExecutionPlanFrame }) {
  return (
    <QueryClientProvider client={new QueryClient()}>
      <NextIntlClientProvider locale="es" timeZone="UTC" messages={{}}>
        <LiveContextProvider
          value={{ brandId: EXECUTE_BRAND_ID, canvasId: null, canvasLocked: false }}
        >
          <ExecutionPlanCard data={frame} />
        </LiveContextProvider>
      </NextIntlClientProvider>
    </QueryClientProvider>
  );
}

const click = async (testId: string) => {
  await act(async () => {
    fireEvent.click(screen.getByTestId(testId));
  });
};

describe('the chat part', () => {
  it('reads one card per Execution, the latest version of each', () => {
    const first = frameOf();
    const corrected = { ...first, execution: { ...first.execution, title: 'Corregido' } };
    const parts = [
      { type: 'text', text: 'Te propongo esto:' },
      { type: JAINA_UI_DATA_PART.executionPlan, id: first.partId, data: first },
      { type: JAINA_UI_DATA_PART.executionPlan, id: first.partId, data: corrected },
      { type: JAINA_UI_DATA_PART.executionPlan, data: { partId: 'broken' } },
    ];
    const plans = executionPlansOf(parts);
    expect(plans.map((plan) => plan.partId)).toEqual([first.partId, 'broken']);
    expect((plans[0]?.data as LiveExecutionPlanFrame).execution.title).toBe('Corregido');
  });
});

describe('ExecutionPlanCard', () => {
  it('draws nothing for a part that does not read as a plan', () => {
    render(<Card frame={{ partId: 'broken' } as unknown as LiveExecutionPlanFrame} />);
    expect(screen.queryByTestId('execution-plan-card')).toBeNull();
  });

  it('shows the exact change, the estimate and the balance', () => {
    render(<Card />);
    const card = screen.getByTestId('execution-plan-card');
    expect(card.textContent).toContain('Presupuesto diario');
    expect(card.textContent).toContain('400');
    expect(card.textContent).toContain('500');
    expect(screen.getByTestId('execution-plan-credits').textContent).toBe(
      'Cuesta 5 créditos · te quedan 1200',
    );
  });

  it('"Aprobar y ejecutar" approves with execute: true', async () => {
    render(<Card />);
    await click('execution-plan-approve-run');
    await waitFor(() => expect(sent).toHaveLength(1));
    expect(sent[0]).toMatchObject({
      method: 'POST',
      path: liveExecutionsHttpPath('approve', plan.id),
      body: { brandId: EXECUTE_BRAND_ID, execute: true },
    });
    await waitFor(() =>
      expect(screen.getByTestId('execution-plan-card').getAttribute('data-status')).toBe('running'),
    );
  });

  it('"Mandar a Ejecutar" only opens the tab on the plan', async () => {
    const opened: unknown[] = [];
    const listen = (event: Event) => opened.push((event as CustomEvent).detail);
    window.addEventListener(LIVE_OPEN_EXECUTE_EVENT, listen);
    render(<Card />);
    await click('execution-plan-send');
    window.removeEventListener(LIVE_OPEN_EXECUTE_EVENT, listen);
    expect(opened).toEqual([{ executionId: plan.id }]);
    expect(sent).toEqual([]);
  });

  it('"Editar" saves the title through PATCH', async () => {
    render(<Card />);
    await click('execution-plan-edit');
    fireEvent.change(screen.getByTestId('execution-plan-edit-title'), {
      target: { value: 'Subir el presupuesto a $450' },
    });
    await click('execution-plan-save');
    await waitFor(() => expect(sent).toHaveLength(1));
    expect(sent[0]).toMatchObject({
      method: 'PATCH',
      path: liveExecutionsHttpPath('one', plan.id),
      body: { brandId: EXECUTE_BRAND_ID, title: 'Subir el presupuesto a $450' },
    });
  });

  it('a red check asks for the exception note before approving, and sends it', async () => {
    render(<Card frame={frameOf(redPlan)} />);
    expect(screen.getByTestId('execution-plan-reds').textContent).toBe('1 control en rojo');
    await click('execution-plan-approve-run');
    expect(sent).toEqual([]);
    fireEvent.change(screen.getByTestId('execution-plan-exception'), {
      target: { value: 'El cliente lo confirmó por teléfono hoy.' },
    });
    await click('execution-plan-approve-run');
    await waitFor(() => expect(sent).toHaveLength(1));
    expect(sent[0]?.body).toMatchObject({
      execute: true,
      exceptionNote: 'El cliente lo confirmó por teléfono hoy.',
    });
  });

  const REFUSALS: Array<[string, string, string]> = [
    ['needs_exception', 'Exception note required.', 'escribí por qué sigue igual'],
    [
      'insufficient_credits',
      'Faltan 3 créditos: tenés 2.',
      'No alcanzan los créditos para ejecutarlo. Cargá créditos y volvé a intentar. Faltan 3 créditos',
    ],
    ['not_yet', 'It is scheduled for later.', 'Está programado para más tarde'],
    [
      'invalid_transition',
      'This execution is done; it cannot approve.',
      'Este plan cambió mientras lo mirabas',
    ],
  ];
  for (const [code, message, says] of REFUSALS) {
    it(`a 409 ${code} says what it means`, async () => {
      refusal = { status: 409, error: code, message };
      render(<Card />);
      await click('execution-plan-approve-run');
      await waitFor(() => expect(toasts).toHaveLength(1));
      expect(toasts[0]).toContain(says);
    });
  }

  it('after a needs_exception refusal the card asks for the note', async () => {
    refusal = { status: 409, error: 'needs_exception', message: 'Exception note required.' };
    render(<Card frame={frameOf({ ...redPlan, checks: [] })} />);
    await click('execution-plan-approve-run');
    await waitFor(() => expect(toasts).toHaveLength(1));
    // The card's own checks said green; the Backend's word is what asks for the note now.
    expect(screen.getByTestId('execution-plan-exception')).toBeTruthy();
    expect((screen.getByTestId('execution-plan-approve-run') as HTMLButtonElement).disabled).toBe(
      true,
    );
  });
});
