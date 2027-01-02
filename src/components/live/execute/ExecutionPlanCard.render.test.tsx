// The Ejecutar card in the Live chat, from a `data-jaina-execution-plan` part: the part is read
// with liveExecutionPlanFrameSchema (transcript.ts), the card says the state the Backend's plan is
// in (Por aprobar → Aplicando… → Aplicado en Meta → Deshecho), in the brand's language, and each
// button reaches its route: "Aplicar en Meta" → approve {execute: true}, "Ajustar" → PATCH,
// "Descartar" → discard, "Deshacer"/"Pausar" → undo, "Reintentar" → retry. "Aplicado" is drawn only
// over a matched read-back. Stand-ins: the HTTP client and the toast.

import { afterEach, beforeAll, describe, expect, it, mock } from 'bun:test';
import {
  type Execution,
  type ExecutionStep,
  JAINA_UI_DATA_PART,
  type LiveExecutionPlanFrame,
  liveExecutionsHttpPath,
} from '@continuum/contracts';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { renderToString } from 'react-dom/server';
import { ApiError } from '@/lib/api/errors';
import { check, EXECUTE_BRAND_ID, execution, humanTask, step } from './__fixtures__/executions';

const COLD_IMPORT_TIMEOUT_MS = 30_000;
const AT = '2026-12-16T15:05:00.000Z';

type Sent = { path: string; method: string; body: unknown };
const sent: Sent[] = [];
let refusal: { status: number; error: string; message: string } | null = null;
/** The refusal answers the writes only: a read still answers `reply` (the plan as it is now). */
let refusesWritesOnly = false;

const budgetStep = (init: Partial<ExecutionStep> = {}) =>
  step({
    title: 'Subir el presupuesto diario',
    changeClass: 'reversible',
    diff: {
      target: { platform: 'meta', level: 'campaign', id: 'c-1', name: 'DEMO_PROSP', currency: 'USD' },
      // Meta's own minor units, as its read answers them: the card says the money.
      rows: [{ field: 'daily_budget', label: 'daily_budget', before: '40000', after: 50000 }],
    },
    ...init,
  });
const plan = execution({
  title: 'Subir el presupuesto de prospección a $500 por día',
  summary: 'Un paso, en la campaña de prospección.',
  language: 'es',
  steps: [budgetStep()],
  expectedImpact: { text: '+12 resultados por semana', metric: 'results', better: 'up' },
});
const verified = {
  at: AT,
  method: 'platform_read' as const,
  matched: true,
  rows: [{ field: 'daily_budget', label: 'daily_budget', expected: 50000, actual: 50000 }],
};
const appliedOf = (e: Execution, init: Partial<ExecutionStep> = {}): Execution => ({
  ...e,
  status: 'done',
  steps: e.steps.map((s) => ({
    ...s,
    status: 'done',
    undo: { available: true, reason: null },
    result: { summary: 'Aplicado.', platformRef: 'c-1', at: AT, verified },
    finishedAt: AT,
    ...init,
  })),
});
const applied = appliedOf(plan);
/** The plan undone, the platform read back at the earlier value. */
const undoneRead = (e: Execution): Execution => ({
  ...e,
  status: 'undone',
  steps: e.steps.map((s) => ({
    ...s,
    status: 'undone',
    result: s.result ? { ...s.result, undoVerified: verified } : s.result,
  })),
});
const redPlan = execution({
  title: 'Programar el carrusel ayer',
  language: 'es',
  steps: [step({ title: 'Programar', checks: [check('dates', 'red', 'La fecha ya pasó')] })],
});

let reply: Execution = applied;
let hold: Promise<void> | null = null;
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
    if (hold) await hold;
    if (refusal && !(refusesWritesOnly && method === 'GET'))
      throw new ApiError(refusal.message, refusal.status, undefined, {
        error: refusal.error,
        message: refusal.message,
      });
    return {
      execution: reply,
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
beforeAll(async () => {
  ({ ExecutionPlanCard } = await import('./ExecutionPlanCard'));
  ({ LiveContextProvider } = await import('../shell/LiveContext'));
  ({ executionPlansOf } = await import('../composer/transcript'));
}, COLD_IMPORT_TIMEOUT_MS);
afterEach(() => {
  cleanup();
  sent.length = 0;
  toasts.length = 0;
  refusal = null;
  refusesWritesOnly = false;
  reply = applied;
  hold = null;
});

const MEMBER = { canApprove: true, canPropose: true, canApproveAdmin: false };
const ADMIN = { ...MEMBER, canApproveAdmin: true };

const frameOf = (e: Execution = plan, access = MEMBER): LiveExecutionPlanFrame => ({
  partId: `execution:${e.id}`,
  execution: e,
  actions: ['approve_and_execute', 'send_to_execute', 'edit', 'discard'],
  access,
});

function Card({ frame = frameOf(), locale = 'es' }: { frame?: LiveExecutionPlanFrame; locale?: string }) {
  return (
    <QueryClientProvider client={new QueryClient()}>
      <NextIntlClientProvider locale={locale} timeZone="UTC" messages={{}}>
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
const stateText = () => screen.getByTestId('execution-plan-state').textContent;
const writes = () => sent.filter((s) => s.method !== 'GET');
/** "Aplicando…" as [phase, words] per line: done ✓, going now, still to come. */
const applyingSteps = () =>
  [...screen.getByTestId('execution-plan-applying').querySelectorAll('li')].map((li) => [
    li.dataset.phase,
    li.textContent,
  ]);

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
    expect(plans.map((p) => p.partId)).toEqual([first.partId, 'broken']);
    expect((plans[0]?.data as LiveExecutionPlanFrame).execution.title).toBe('Corregido');
  });
});

describe('Por aprobar', () => {
  it('says money and states as the person reads them, in the brand language', () => {
    const rows = (language: 'es' | 'en', currency: string, before: string, after: number) =>
      execution({
        title: 'Presupuesto',
        language,
        steps: [
          budgetStep({
            diff: {
              target: { platform: 'meta', level: 'adset', id: 'a-1', name: 'DEMO', currency },
              rows: [
                { field: 'daily_budget', label: 'daily_budget', before, after },
                { field: 'status', label: 'status', before: 'PAUSED', after: 'ACTIVE' },
              ],
            },
          }),
        ],
      });
    const texts = () =>
      screen.getAllByTestId('execution-plan-diff-row').map((row) => row.textContent);
    render(<Card frame={frameOf(rows('es', 'USD', '100', 120))} />);
    expect(texts()).toEqual(['Presupuesto diario$1.00 USD→$1.20 USD', 'EstadoPausado→Activo']);
    cleanup();
    render(<Card frame={frameOf(rows('en', 'USD', '100', 120))} />);
    expect(texts()).toEqual(['Daily budget$1.00 USD→$1.20 USD', 'StatusPaused→Active']);
    cleanup();
    // A zero-decimal currency: Meta's minor unit IS the peso, nothing is divided by 100.
    render(<Card frame={frameOf(rows('es', 'COP', '150000', 200000))} />);
    expect(texts()[0]).toBe('Presupuesto diario$150,000 COP→$200,000 COP');
  });

  it('draws nothing for a part that does not read as a plan', () => {
    render(<Card frame={{ partId: 'broken' } as unknown as LiveExecutionPlanFrame} />);
    expect(screen.queryByTestId('execution-plan-card')).toBeNull();
  });

  it('shows the exact change, the estimate and the balance, with "Aplicar en Meta"', () => {
    render(<Card />);
    const card = screen.getByTestId('execution-plan-card');
    expect(stateText()).toBe('Por aprobar');
    expect(screen.getByTestId('execution-plan-diff-row').textContent).toBe(
      'Presupuesto diario$400 USD→$500 USD',
    );
    expect(screen.getByTestId('execution-plan-credits').textContent).toBe(
      'Cuesta 5 créditos · te quedan 1,200',
    );
    expect(screen.getByTestId('execution-plan-approve-run').textContent).toBe('Aplicar en Meta');
    expect(screen.getByTestId('execution-plan-edit').textContent).toBe('Ajustar');
    expect(screen.getByTestId('execution-plan-discard').textContent).toBe('Descartar');
  });

  // The approved card (approve-card, 2026-12-28), row 1: "Cambio en Meta", the platform and the
  // object the change lands on, the credits and whether it can be undone.
  it('says where the change lands and that it can be undone, as the approved card does', () => {
    render(<Card />);
    const card = screen.getByTestId('execution-plan-card');
    expect(card.textContent).toContain('Cambio en Meta');
    expect(screen.getByTestId('execution-plan-where').textContent).toBe('MetaDEMO_PROSP');
    // Who proposed it keeps its chip beside the place (the assistant signs its own work).
    expect(screen.getByTestId('execute-origin')).toBeTruthy();
    expect(screen.getByTestId('execution-plan-reversible').textContent).toBe('Se puede deshacer');
    expect(screen.queryByTestId('execution-plan-see-execute')).toBeNull();
  });

  it('a change with no way back says so before anyone applies it', () => {
    const archive = execution({
      title: 'Archivar el anuncio «Video 3»',
      language: 'es',
      steps: [budgetStep({ title: 'Archivar', changeClass: 'irreversible' })],
    });
    render(<Card frame={frameOf(archive)} />);
    expect(screen.getByTestId('execution-plan-reversible').textContent).toBe('No se puede deshacer');
  });

  it('an English brand reads the same card in English', () => {
    render(<Card frame={frameOf({ ...plan, language: 'en' })} />);
    expect(screen.getByTestId('execution-plan-card').textContent).toContain('Change in Meta');
    expect(screen.getByTestId('execution-plan-reversible').textContent).toBe('Can be undone');
  });

  it('"Ver en Ejecutar" on an applied card opens Ejecutar on that plan', async () => {
    const opened: Array<string | null> = [];
    const listen = (event: Event) =>
      opened.push((event as CustomEvent<{ executionId: string | null }>).detail.executionId);
    window.addEventListener('live:open-execute', listen);
    try {
      render(<Card frame={frameOf(applied)} />);
      await click('execution-plan-see-execute');
      expect(opened).toEqual([plan.id]);
    } finally {
      window.removeEventListener('live:open-execute', listen);
    }
  });

  it('has no "Mandar a Ejecutar": approving is the one way a change lands', () => {
    render(<Card />);
    expect(screen.queryByTestId('execution-plan-send')).toBeNull();
    expect(screen.getByTestId('execution-plan-card').textContent).not.toContain('Mandar');
  });

  it('"Aplicar en Meta" approves with execute: true and the card says "Aplicado en Meta"', async () => {
    render(<Card />);
    await click('execution-plan-approve-run');
    await waitFor(() => expect(writes()).toHaveLength(1));
    expect(sent[0]).toMatchObject({
      method: 'POST',
      path: liveExecutionsHttpPath('approve', plan.id),
      body: { brandId: EXECUTE_BRAND_ID, execute: true },
    });
    await waitFor(() => expect(stateText()).toBe('Aplicado en Meta'));
    expect(screen.getByTestId('execution-plan-confirmed').textContent).toMatch(
      /^Confirmado al releer Meta · \d{2}:\d{2}$/,
    );
    // The approved card: the new value in green and what it cost, beside the read-back.
    expect(screen.getByTestId('execution-plan-charged').textContent).toBe('5 créditos');
  });

  it('a planner fix says «Aplicado» with the time the planner was read back', () => {
    const DRAFT = '00000000-0000-4000-8000-0000000000d7';
    const fix = execution({
      title: 'Reprogramar «Reto de ejemplo» para el jue 31 a las 19:00',
      language: 'es',
      steps: [
        step({
          title: 'Reprogramar la publicación',
          kind: 'organic',
          params: {
            kind: 'organic',
            draftId: DRAFT,
            publish: false,
            op: 'reschedule_failed',
            dayId: '2026-12-31',
            timeOfDay: '19:00',
          },
          diff: {
            target: { platform: 'organic', level: 'draft', id: DRAFT, name: 'Reprogramar' },
            rows: [
              { field: 'status', label: 'Status', before: 'failed', after: 'scheduled' },
              { field: 'day', label: 'Day', before: '2026-12-29 19:00', after: '2026-12-31 19:00' },
            ],
          },
        }),
      ],
    });
    const done = appliedOf(fix, {
      undo: { available: false, reason: null },
      result: {
        summary: 'Rescheduled.',
        platformRef: DRAFT,
        at: AT,
        verified: {
          at: '2026-12-16T15:07:00.000Z',
          method: 'planner_read',
          matched: true,
          rows: [{ field: 'day', label: 'Day', expected: '2026-12-31', actual: '2026-12-31' }],
        },
      },
    });
    render(<Card frame={frameOf(done)} />);
    expect(stateText()).toBe('Aplicado');
    expect(
      screen.getAllByTestId('execution-plan-diff-row').map((row) => row.textContent),
    ).toEqual(['EstadoNo salió→Programada', 'Díamar 29 dic · 19:00→jue 31 dic · 19:00']);
    expect(screen.getByTestId('execution-plan-confirmed').textContent).toBe(
      'Confirmado al releer · 15:07',
    );
    // The server draws in its own time zone: it says the read-back without the clock time, which
    // the render after hydration adds on the reader's clock.
    const host = document.createElement('div');
    host.innerHTML = renderToString(<Card frame={frameOf(done)} />);
    expect(host.querySelector('[data-testid="execution-plan-confirmed"]')?.textContent).toBe(
      'Confirmado al releer',
    );
  });

  it('a planner fix production stored as a receipt still says the planner was read back', () => {
    const DRAFT = '00000000-0000-4000-8000-0000000000d8';
    const fix = execution({
      title: 'Reprogramar «Reto de ejemplo» para el jue 31 a las 19:00',
      language: 'es',
      steps: [
        step({
          title: 'Reprogramar la publicación',
          kind: 'organic',
          params: {
            kind: 'organic',
            draftId: DRAFT,
            publish: false,
            op: 'reschedule_failed',
            dayId: '2026-12-31',
            timeOfDay: '19:00',
          },
          diff: {
            target: { platform: 'organic', level: 'draft', id: DRAFT, name: 'Reprogramar' },
            rows: [{ field: 'status', label: 'Status', before: 'failed', after: 'scheduled' }],
          },
        }),
      ],
    });
    const done = appliedOf(fix, {
      undo: { available: false, reason: null },
      result: {
        summary: 'Rescheduled.',
        platformRef: DRAFT,
        at: AT,
        verified: {
          at: '2026-12-16T15:07:00.000Z',
          method: 'receipt',
          matched: true,
          rows: [{ field: 'day', label: 'Day', expected: '2026-12-31', actual: '2026-12-31' }],
        },
      },
    });
    render(<Card frame={frameOf(done)} />);
    expect(stateText()).toBe('Aplicado');
    expect(screen.getByTestId('execution-plan-confirmed').textContent).toBe(
      'Confirmado al releer · 15:07',
    );
  });

  it('a Google plan says "Aplicar en Google"', () => {
    const google = execution({
      title: 'Bajar el presupuesto de búsqueda',
      language: 'es',
      steps: [
        step({
          title: 'Bajar el presupuesto',
          params: { kind: 'platform_change', write: 'google_ads', params: {} },
          diff: { target: { platform: 'google_ads', level: 'campaign', id: '1', name: 'DEMO_SEARCH' }, rows: [] },
        }),
      ],
    });
    render(<Card frame={frameOf(google)} />);
    expect(screen.getByTestId('execution-plan-approve-run').textContent).toBe('Aplicar en Google');
  });

  it('a change with no way back asks a second time on the card before anything is sent', async () => {
    const archive = execution({
      title: 'Archivar la campaña vieja',
      language: 'es',
      steps: [budgetStep({ title: 'Archivar', changeClass: 'irreversible' })],
    });
    render(<Card frame={frameOf(archive)} />);
    await click('execution-plan-approve-run');
    expect(sent).toEqual([]);
    expect(screen.getByTestId('execution-plan-no-way-back').textContent).toBe(
      'Esto no se puede deshacer en Meta. ¿Lo aplico igual?',
    );
    expect(screen.getByTestId('execution-plan-approve-run').textContent).toBe('Sí, aplicar');
    await click('execution-plan-approve-run');
    await waitFor(() => expect(writes()).toHaveLength(1));
    expect(sent[0]?.path).toBe(liveExecutionsHttpPath('approve', archive.id));
  });

  it('a Google creation warns that it can only be paused afterwards', async () => {
    const create = execution({
      title: 'Crear la campaña de marca',
      language: 'es',
      steps: [
        step({
          title: 'Crear la campaña',
          changeClass: 'irreversible',
          params: { kind: 'platform_change', write: 'google_ads', params: {} },
        }),
      ],
    });
    render(<Card frame={frameOf(create)} />);
    await click('execution-plan-approve-run');
    expect(screen.getByTestId('execution-plan-no-way-back').textContent).toContain(
      'después solo se puede pausar',
    );
    expect(sent).toEqual([]);
  });

  it('"Descartar" discards the plan, and the card says so', async () => {
    reply = { ...plan, approval: { ...plan.approval, discardedAt: AT } };
    render(<Card />);
    await click('execution-plan-discard');
    await waitFor(() => expect(writes()).toHaveLength(1));
    expect(sent[0]).toMatchObject({
      method: 'POST',
      path: liveExecutionsHttpPath('discard', plan.id),
      body: { brandId: EXECUTE_BRAND_ID },
    });
    await waitFor(() => expect(stateText()).toBe('Descartado'));
    expect(screen.queryByTestId('execution-plan-approve-run')).toBeNull();
  });

  it('a card that expired or was replaced says so under «Descartado», with no live buttons', () => {
    const expired = {
      ...plan,
      approval: { ...plan.approval, discardedAt: AT, discardReason: { code: 'expired' as const } },
    };
    render(<Card frame={frameOf(expired)} />);
    expect(stateText()).toBe('Descartado');
    expect(screen.getByTestId('execution-plan-discarded').textContent).toBe(
      'Venció: pasaron 48 h sin que nadie lo decidiera.',
    );
    // No button at all: a plan set aside keeps its status, so «Ajustar» and «Descartar» go too.
    for (const button of ['approve-run', 'edit', 'discard'])
      expect(screen.queryByTestId(`execution-plan-${button}`)).toBeNull();
    cleanup();
    const replaced = {
      ...plan,
      approval: {
        ...plan.approval,
        discardedAt: AT,
        discardReason: {
          code: 'replaced' as const,
          replacedBy: { executionId: 'x-2', title: 'Pausar el conjunto' },
        },
      },
    };
    render(<Card frame={frameOf(replaced)} />);
    expect(screen.getByTestId('execution-plan-discarded').textContent).toBe(
      'Reemplazada por una más nueva: Pausar el conjunto',
    );
  });

  // Follow-up 2027-01-02: the server names who discarded it; the card says so in its language.
  it('a plan a person discarded names them under «Descartado»; with no name it keeps its line', () => {
    const discarded = {
      ...plan,
      approval: {
        ...plan.approval,
        discardedAt: AT,
        discardedBy: '22222222-2222-4222-8222-222222222222',
        discardedByName: 'Ana Rodríguez',
      },
    };
    render(<Card frame={frameOf(discarded)} />);
    expect(stateText()).toBe('Descartado');
    expect(screen.getByTestId('execution-plan-discarded').textContent).toBe(
      'Descartado por Ana R.',
    );
    cleanup();
    render(
      <Card
        frame={frameOf({ ...discarded, approval: { ...discarded.approval, discardedByName: null } })}
      />,
    );
    expect(screen.getByTestId('execution-plan-discarded').textContent).toBe(
      'Descartado: no se aplica.',
    );
  });

  it('a stale card tapped after it expired or was replaced re-reads the plan: the reason, not its old buttons', async () => {
    const cases = [
      {
        code: 'expired',
        reason: { code: 'expired' as const },
        line: 'Venció: pasaron 48 h sin que nadie lo decidiera.',
      },
      {
        code: 'replaced',
        reason: {
          code: 'replaced' as const,
          replacedBy: { executionId: 'x-2', title: 'Pausar el conjunto' },
        },
        line: 'Reemplazada por una más nueva: Pausar el conjunto',
      },
    ];
    for (const { code, reason, line } of cases) {
      // The chat holds the plan as it was proposed; the server set it aside since.
      refusal = { status: 409, error: code, message: 'Esta propuesta ya no está vigente.' };
      refusesWritesOnly = true;
      reply = { ...plan, approval: { ...plan.approval, discardedAt: AT, discardReason: reason } };
      render(<Card />);
      expect(stateText()).toBe('Por aprobar');
      await click('execution-plan-approve-run');
      await waitFor(() => expect(stateText()).toBe('Descartado'));
      expect(screen.getByTestId('execution-plan-discarded').textContent).toBe(line);
      for (const button of ['approve-run', 'edit', 'discard'])
        expect(screen.queryByTestId(`execution-plan-${button}`)).toBeNull();
      expect(toasts).toHaveLength(1);
      expect(sent.filter((s) => s.method === 'GET')).toHaveLength(1);
      cleanup();
      sent.length = 0;
      toasts.length = 0;
    }
  });

  it('"Ajustar" saves the title through PATCH', async () => {
    reply = plan;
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
    await waitFor(() => expect(writes()).toHaveLength(1));
    expect(sent[0]?.body).toMatchObject({
      execute: true,
      exceptionNote: 'El cliente lo confirmó por teléfono hoy.',
    });
  });
});

// P3 a (owner 2027-01-01): the card «Por aprobar» is the approved one (approve-card, 2026-12-28):
// the ad account before the object, and «Por qué:» with the plan's reason under the change. A
// server that sends neither (today's) keeps today's card: the object alone and «Impacto esperado».
describe('«Por qué:» and the ad account (P3 a)', () => {
  const WHY = 'el costo por resultado subió 18% en 7 días.';
  const withAccount = (e: Execution): Execution => ({
    ...e,
    steps: e.steps.map((s) =>
      s.diff?.target
        ? {
            ...s,
            diff: { ...s.diff, target: { ...s.diff.target, accountName: 'Cuenta de prueba' } },
          }
        : s,
    ),
  });
  const told = withAccount({ ...plan, why: WHY });

  it('names the ad account before the object, as the approved card does', () => {
    render(<Card frame={frameOf(told)} />);
    const where = screen.getByTestId('execution-plan-where');
    expect(where.textContent).toBe('MetaCuenta de prueba·DEMO_PROSP');
    expect(screen.getByTestId('execution-plan-account').textContent).toBe('Cuenta de prueba');
  });

  it('says «Por qué:» with the reason where «Impacto esperado» was, and no second summary', () => {
    render(<Card frame={frameOf(told)} />);
    expect(screen.getByTestId('execution-plan-why').textContent).toBe(`Por qué: ${WHY}`);
    const card = screen.getByTestId('execution-plan-card').textContent ?? '';
    expect(card).not.toContain('Impacto esperado');
    expect(card).not.toContain('Un paso, en la campaña de prospección.');
  });

  it('an English brand reads «Why:»', () => {
    render(
      <Card
        frame={frameOf({ ...told, language: 'en', why: 'cost per result rose 18% in 7 days.' })}
      />,
    );
    expect(screen.getByTestId('execution-plan-why').textContent).toBe(
      'Why: cost per result rose 18% in 7 days.',
    );
  });

  it('a server that sends neither keeps the object alone and «Impacto esperado»', () => {
    render(<Card />);
    expect(screen.getByTestId('execution-plan-where').textContent).toBe('MetaDEMO_PROSP');
    expect(screen.queryByTestId('execution-plan-account')).toBeNull();
    expect(screen.queryByTestId('execution-plan-why')).toBeNull();
    const card = screen.getByTestId('execution-plan-card').textContent ?? '';
    expect(card).toContain('Impacto esperado: +12 resultados por semana');
    expect(card).toContain('Un paso, en la campaña de prospección.');
  });

  it('only one of them: the account alone, or the reason alone', () => {
    render(<Card frame={frameOf(withAccount(plan))} />);
    expect(screen.getByTestId('execution-plan-where').textContent).toBe(
      'MetaCuenta de prueba·DEMO_PROSP',
    );
    expect(screen.queryByTestId('execution-plan-why')).toBeNull();
    expect(screen.getByTestId('execution-plan-card').textContent).toContain('Impacto esperado');
    cleanup();
    render(<Card frame={frameOf({ ...plan, why: WHY })} />);
    expect(screen.getByTestId('execution-plan-where').textContent).toBe('MetaDEMO_PROSP');
    expect(screen.getByTestId('execution-plan-why').textContent).toBe(`Por qué: ${WHY}`);
  });

  it('once applied, the card keeps the account and drops «Por qué:», as the approved card does', () => {
    render(<Card frame={frameOf(appliedOf(told))} />);
    expect(stateText()).toBe('Aplicado en Meta');
    expect(screen.getByTestId('execution-plan-where').textContent).toBe(
      'MetaCuenta de prueba·DEMO_PROSP',
    );
    expect(screen.queryByTestId('execution-plan-why')).toBeNull();
  });
});

describe('the brand language', () => {
  it('an English brand gets an English card, whatever the reader\'s locale', () => {
    render(<Card frame={frameOf({ ...plan, language: 'en' })} locale="es" />);
    expect(stateText()).toBe('To approve');
    expect(screen.getByTestId('execution-plan-approve-run').textContent).toBe('Apply in Meta');
    expect(screen.getByTestId('execution-plan-edit').textContent).toBe('Adjust');
    expect(screen.getByTestId('execution-plan-discard').textContent).toBe('Discard');
    expect(screen.getByTestId('execution-plan-credits').textContent).toBe(
      'Costs 5 credits · 1,200 left',
    );
  });

  it('a Spanish brand keeps a Spanish card for an English reader', () => {
    render(<Card frame={frameOf(applied)} locale="en" />);
    expect(stateText()).toBe('Aplicado en Meta');
    expect(screen.getByTestId('execution-plan-undo').textContent).toBe('Deshacer');
  });
});

describe('after approving', () => {
  it('Aplicando… while it runs', () => {
    const running: Execution = {
      ...plan,
      status: 'running',
      steps: plan.steps.map((s) => ({ ...s, status: 'running' })),
    };
    reply = running;
    render(<Card frame={frameOf(running)} />);
    expect(stateText()).toBe('Aplicando…');
    expect(applyingSteps()).toEqual([
      ['done', 'Vista previa revisada'],
      ['now', 'Aplicando en Meta'],
      ['next', 'Releyendo Meta para confirmar'],
    ]);
    expect(screen.queryByTestId('execution-plan-approve-run')).toBeNull();
  });

  it('Aplicando… moves to the read-back once the write answered', () => {
    const written: Execution = {
      ...plan,
      status: 'running',
      steps: plan.steps.map((s) => ({ ...s, status: 'done' })),
    };
    reply = written;
    render(<Card frame={frameOf(written)} />);
    expect(stateText()).toBe('Aplicando…');
    expect(applyingSteps().map(([phase]) => phase)).toEqual(['done', 'done', 'now']);
  });

  it('the card follows the run until the read-back confirms it', async () => {
    const running: Execution = {
      ...plan,
      status: 'running',
      steps: plan.steps.map((s) => ({ ...s, status: 'running' })),
    };
    reply = applied;
    render(<Card frame={frameOf(running)} />);
    await waitFor(() => expect(stateText()).toBe('Aplicado en Meta'));
    expect(sent[0]).toMatchObject({ method: 'GET' });
    expect(sent[0]?.path).toContain(liveExecutionsHttpPath('one', plan.id));
  });

  it('a done step whose read-back found another value is "No se aplicó", never "Aplicado"', () => {
    const unmatched = appliedOf(plan, {
      result: {
        summary: 'Aplicado.',
        platformRef: 'c-1',
        at: AT,
        verified: {
          ...verified,
          matched: false,
          rows: [{ field: 'daily_budget', label: 'daily_budget', expected: 50000, actual: 40000 }],
        },
      },
    });
    render(<Card frame={frameOf(unmatched)} />);
    expect(stateText()).toBe('No se aplicó');
    expect(screen.getByTestId('execution-plan-card').textContent).not.toContain('Aplicado en');
  });

  it('sent and not read back is «Enviado · sin confirmar», with «Deshacer» still there (QE-02)', async () => {
    const sentOnly = appliedOf(plan, {
      result: {
        summary: 'Aplicado.',
        platformRef: 'c-1',
        at: AT,
        verified: { at: AT, method: 'receipt', matched: false, rows: [] },
      },
    });
    reply = undoneRead(sentOnly);
    render(<Card frame={frameOf(sentOnly)} />);
    expect(stateText()).toBe('Enviado · sin confirmar');
    const card = screen.getByTestId('execution-plan-card').textContent ?? '';
    expect(card).not.toContain('Aplicado');
    expect(card).not.toContain('Confirmado');
    expect(screen.getByTestId('execution-plan-unconfirmed').textContent).toBe(
      'Meta recibió el cambio, pero al releerlo no se pudo confirmar. Revísalo en Meta o deshazlo.',
    );
    expect(screen.queryByTestId('execution-plan-confirmed')).toBeNull();
    await click('execution-plan-undo');
    await waitFor(() => expect(writes()).toHaveLength(1));
    expect(sent[0]?.path).toBe(liveExecutionsHttpPath('undo', plan.id));
    await waitFor(() => expect(stateText()).toBe('Deshecho'));
  });

  it("an old row confirmed by Meta's own receipt is not «Aplicado» either (QE-02)", () => {
    const legacy = appliedOf(plan, {
      result: {
        summary: 'Aplicado.',
        platformRef: 'c-1',
        at: AT,
        verified: { at: AT, method: 'receipt', matched: true, rows: [] },
      },
    });
    render(<Card frame={frameOf(legacy, MEMBER)} locale="en" />);
    expect(stateText()).toBe('Enviado · sin confirmar');
  });

  it('an undo sent and not read back says so, and never «Volvió al valor anterior» (QE-02)', () => {
    const undoneSent: Execution = {
      ...applied,
      status: 'undone',
      steps: applied.steps.map((s) => ({
        ...s,
        status: 'undone',
        result: s.result
          ? { ...s.result, undoVerified: { at: AT, method: 'receipt', matched: false, rows: [] } }
          : s.result,
      })),
    };
    render(<Card frame={frameOf(undoneSent)} />);
    expect(stateText()).toBe('Deshacer enviado · sin confirmar');
    expect(screen.getByTestId('execution-plan-undo-unconfirmed').textContent).toBe(
      'Se pidió volver al valor anterior; al releerlo no se pudo confirmar. Revísalo en Meta.',
    );
    expect(screen.queryByTestId('execution-plan-undone')).toBeNull();
    expect(screen.queryByTestId('execution-plan-undo')).toBeNull();
  });

  it('an English brand reads the new states in English', () => {
    const english = { ...plan, language: 'en' as const };
    const sentOnly = appliedOf(english, {
      result: { summary: 'Applied.', platformRef: 'c-1', at: AT, verified: null },
    });
    render(<Card frame={frameOf(sentOnly)} />);
    expect(stateText()).toBe('Sent · not confirmed');
    expect(screen.getByTestId('execution-plan-unconfirmed').textContent).toBe(
      'Meta took the change, but reading it back could not confirm it. Check it in Meta or undo it.',
    );
  });

  it('"Deshacer" undoes the whole change and the card says "Deshecho"', async () => {
    reply = undoneRead(applied);
    render(<Card frame={frameOf(applied)} />);
    await click('execution-plan-undo');
    await waitFor(() => expect(writes()).toHaveLength(1));
    expect(sent[0]).toMatchObject({
      method: 'POST',
      path: liveExecutionsHttpPath('undo', plan.id),
      body: { brandId: EXECUTE_BRAND_ID },
    });
    await waitFor(() => expect(stateText()).toBe('Deshecho'));
    // The approved card: the row reads the way it went back, and the line names the value.
    expect(screen.getByTestId('execution-plan-diff-row').textContent).toBe(
      'Presupuesto diario$500 USD→$400 USD',
    );
    expect(screen.getByTestId('execution-plan-undone').textContent).toBe('Volvió a $400 USD.');
    expect(screen.getByTestId('execution-plan-see-execute').textContent).toBe('Ver en Ejecutar');
  });

  it('says "Aplicando…" from the click until the answer comes back', async () => {
    let answer: (value: void) => void = () => {};
    const held = new Promise<void>((resolve) => {
      answer = resolve;
    });
    hold = held;
    render(<Card />);
    fireEvent.click(screen.getByTestId('execution-plan-approve-run'));
    await waitFor(() => expect(stateText()).toBe('Aplicando…'));
    expect(applyingSteps().map(([phase]) => phase)).toEqual(['done', 'now', 'next']);
    expect(screen.queryByTestId('execution-plan-approve-run')).toBeNull();
    expect(screen.queryByTestId('execution-plan-edit')).toBeNull();
    expect(screen.queryByTestId('execution-plan-discard')).toBeNull();
    await act(async () => answer());
    await waitFor(() => expect(stateText()).toBe('Aplicado en Meta'));
  });

  it('an undo that did not go through says so, and the card still reads "Aplicado"', () => {
    const stuck = appliedOf(plan, {
      error: { code: 'not_written', message: 'Meta refused it', at: AT },
    });
    render(<Card frame={frameOf(stuck)} />);
    expect(stateText()).toBe('Aplicado en Meta');
    expect(screen.getByTestId('execution-plan-undo-failed').textContent).toBe(
      'No se pudo deshacer: el cambio sigue aplicado. Inténtalo de nuevo en un momento.',
    );
    expect(screen.getByTestId('execution-plan-undo').textContent).toBe('Deshacer');
  });

  it('a Google creation offers "Pausar", and a paused one says so', async () => {
    const created = appliedOf(plan, { undo: { available: true, reason: null, verb: 'pause' } });
    reply = undoneRead(created);
    render(<Card frame={frameOf(created)} />);
    expect(screen.getByTestId('execution-plan-undo').textContent).toBe('Pausar');
    await click('execution-plan-undo');
    await waitFor(() => expect(screen.getByTestId('execution-plan-undone').textContent).toBe('Quedó en pausa.'));
  });

  it('"No se aplicó" gives the platform\'s reason in the brand\'s language, "Reintentar" and the way back', async () => {
    const first = budgetStep({
      status: 'done',
      undo: { available: true, reason: null },
      result: { summary: 'Aplicado.', platformRef: 'c-1', at: AT, verified },
    });
    const second = budgetStep({
      title: 'Bajar la puja',
      status: 'failed',
      error: {
        code: 'not_applied',
        message: 'read back differs',
        at: AT,
        reason: { es: 'Meta no tomó el cambio: el valor sigue en 400.', en: 'Meta did not take it.' },
      },
    });
    const failed = execution({ title: 'Dos cambios', language: 'es', status: 'failed', steps: [first, second] });
    reply = failed;
    render(<Card frame={frameOf(failed)} />);
    expect(stateText()).toBe('No se aplicó');
    expect(screen.getByTestId('execution-plan-reason').textContent).toBe(
      'Meta no tomó el cambio: el valor sigue en 400.',
    );
    await click('execution-plan-retry');
    await waitFor(() => expect(writes()).toHaveLength(1));
    expect(sent[0]?.path).toBe(liveExecutionsHttpPath('retry', failed.id, second.id));
    await click('execution-plan-give-back');
    await waitFor(() => expect(writes()).toHaveLength(2));
    expect(sent[1]).toMatchObject({
      path: liveExecutionsHttpPath('undo', failed.id),
      body: { brandId: EXECUTE_BRAND_ID, stepIds: [first.id] },
    });
  });
});

describe('a change only an admin may make', () => {
  // A raise past the brand's limit: the step needs an admin, and its access check says why in both
  // languages (the server's words). approval.adminReasons is English only, so the card never shows it.
  const adminCheck = check(
    'access',
    'yellow',
    'Un admin debe aprobar este cambio en la plataforma: sube 40% y el límite de la marca es 30%.',
    "An admin must approve this platform change: it rises 40% and the brand's limit is 30%.",
  );
  const waiting: Execution = {
    ...plan,
    steps: [budgetStep({ changeClass: 'needs_admin', checks: [adminCheck] })],
    status: 'scheduled',
    approval: {
      ...plan.approval,
      approvedBy: '6b0c2a52-3c1e-4f0a-9d7e-1a2b3c4d5e6f',
      approvedByName: 'Ana',
      approvedAt: AT,
      waitingFor: 'admin',
      adminReasons: ['Subir el presupuesto diario: An admin must approve this platform change.'],
    },
  };
  const box = () => screen.getByTestId('execution-plan-waiting-admin').textContent;

  it('a member who approved it sees why it waits, that nothing changed, and who approved it', () => {
    render(<Card frame={frameOf(waiting, MEMBER)} />);
    expect(stateText()).toBe('Espera a un administrador');
    // The mockup's pill is amber, like «Aplicando…»: something is still on its way.
    expect(screen.getByTestId('execution-plan-state').className).toContain('--live-chrome-warn-soft');
    expect(box()).toBe(
      'Un admin debe aprobar este cambio en la plataforma: sube 40% y el límite de la marca es 30%. Nada cambió en Meta.',
    );
    expect(screen.getByTestId('execution-plan-approved-by').textContent).toMatch(
      /^Lo aprobó Ana · \d{2}:\d{2}$/,
    );
    expect(screen.getByTestId('execution-plan-cost').textContent).toBe('5 créditos');
    expect(screen.queryByTestId('execution-plan-admin-approve')).toBeNull();
    // A server that does not say the reader may withdraw it (today's) gets no «Descartar»: it
    // refuses to discard a plan once it is approved.
    expect(screen.queryByTestId('execution-plan-discard')).toBeNull();
    expect(screen.getByTestId('execution-plan-see-execute')).toBeTruthy();
  });

  it('says how long is left before it expires, from the member’s approval (F9)', () => {
    const since = new Date(Date.now() - 2 * 3_600_000).toISOString();
    render(
      <Card
        frame={frameOf(
          { ...waiting, approval: { ...waiting.approval, approvedAt: since, waitingSince: since } },
          MEMBER,
        )}
      />,
    );
    expect(screen.getByTestId('execution-plan-expires').textContent).toBe(
      'Vence en 46 h si nadie lo aprueba',
    );
  });

  it('drawn on the server, says who approved it without the time (the reader’s clock comes after hydration)', () => {
    const host = document.createElement('div');
    host.innerHTML = renderToString(<Card frame={frameOf(waiting, MEMBER)} />);
    expect(host.querySelector('[data-testid="execution-plan-approved-by"]')?.textContent).toBe(
      'Lo aprobó Ana',
    );
  });

  it('drawn on the server, leaves «Vence en X h» for after hydration (it reads the reader’s clock)', () => {
    const since = new Date(Date.now() - 2 * 3_600_000).toISOString();
    const host = document.createElement('div');
    host.innerHTML = renderToString(
      <Card
        frame={frameOf(
          { ...waiting, approval: { ...waiting.approval, approvedAt: since, waitingSince: since } },
          MEMBER,
        )}
      />,
    );
    expect(host.querySelector('[data-testid="execution-plan-approved-by"]')).toBeTruthy();
    expect(host.querySelector('[data-testid="execution-plan-expires"]')).toBeNull();
  });

  it("names the approver's role when the server sends it, in the brand's language", () => {
    const withRole: Execution = {
      ...waiting,
      approval: { ...waiting.approval, approvedByRole: 'operator' },
    };
    render(<Card frame={frameOf(withRole, MEMBER)} />);
    expect(screen.getByTestId('execution-plan-approved-by').textContent).toMatch(
      /^Lo aprobó Ana \(operador\) · \d{2}:\d{2}$/,
    );
    cleanup();
    render(<Card frame={frameOf({ ...withRole, language: 'en' }, MEMBER)} />);
    expect(screen.getByTestId('execution-plan-approved-by').textContent).toMatch(
      /^Approved by Ana \(operator\) · \d{2}:\d{2}\s?[AP]M$/,
    );
  });

  it('«Descartar» withdraws it when the server says this reader may, and the card says «Descartado»', async () => {
    const mayWithdraw: Execution = {
      ...waiting,
      approval: { ...waiting.approval, approvedByRole: 'operator', withdrawable: true },
    };
    reply = {
      ...mayWithdraw,
      approval: { ...mayWithdraw.approval, withdrawable: false, discardedAt: AT },
    };
    render(<Card frame={frameOf(mayWithdraw, MEMBER)} />);
    expect(screen.getByTestId('execution-plan-discard').textContent).toBe('Descartar');
    await click('execution-plan-discard');
    await waitFor(() => expect(writes()).toHaveLength(1));
    expect(sent[0]).toMatchObject({
      method: 'POST',
      path: liveExecutionsHttpPath('discard', plan.id),
      body: { brandId: EXECUTE_BRAND_ID },
    });
    await waitFor(() => expect(stateText()).toBe('Descartado'));
    expect(screen.getByText('Descartado: no se aplica.')).toBeTruthy();
    expect(screen.queryByTestId('execution-plan-waiting-admin')).toBeNull();
    expect(screen.queryByTestId('execution-plan-discard')).toBeNull();
  });

  it('no «Descartar» when the server says this reader may not withdraw it', () => {
    const notYours: Execution = {
      ...waiting,
      approval: { ...waiting.approval, approvedByRole: 'operator', withdrawable: false },
    };
    render(<Card frame={frameOf(notYours, MEMBER)} />);
    expect(screen.queryByTestId('execution-plan-discard')).toBeNull();
  });

  it('a withdrawal the server refuses (a step already ran) says why and takes «Descartar» away', async () => {
    refusal = {
      status: 409,
      error: 'already_started',
      message: 'Part of it already reached the platform: it cannot be discarded.',
    };
    const mayWithdraw: Execution = {
      ...waiting,
      approval: { ...waiting.approval, withdrawable: true },
    };
    render(<Card frame={frameOf(mayWithdraw, MEMBER)} />);
    await click('execution-plan-discard');
    await waitFor(() =>
      expect(toasts).toEqual([
        'Una parte ya llegó a la plataforma: ya no se puede descartar. Lo que falta espera a un administrador.',
      ]),
    );
    expect(stateText()).toBe('Espera a un administrador');
    expect(screen.queryByTestId('execution-plan-discard')).toBeNull();
  });

  it("speaks the brand's language", () => {
    render(<Card frame={frameOf({ ...waiting, language: 'en' }, MEMBER)} />);
    expect(stateText()).toBe('Waiting for an admin');
    expect(box()).toBe(
      "An admin must approve this platform change: it rises 40% and the brand's limit is 30%. Nothing changed in Meta.",
    );
    expect(screen.getByTestId('execution-plan-approved-by').textContent).toMatch(
      /^Approved by Ana · \d{2}:\d{2}\s?[AP]M$/,
    );
  });

  it('a payload without the reason or the name keeps the box and leaves those lines out', () => {
    const bare: Execution = {
      ...plan,
      status: 'scheduled',
      approval: { ...plan.approval, waitingFor: 'admin' },
    };
    render(<Card frame={frameOf(bare, MEMBER)} />);
    expect(box()).toBe('Nada cambió en Meta: lo aprueba un administrador de la marca.');
    expect(screen.queryByTestId('execution-plan-approved-by')).toBeNull();
  });

  it('an admin approves it from the card', async () => {
    render(<Card frame={frameOf(waiting, ADMIN)} />);
    await click('execution-plan-admin-approve');
    await waitFor(() => expect(writes()).toHaveLength(1));
    expect(sent[0]).toMatchObject({
      path: liveExecutionsHttpPath('approve', plan.id),
      body: { execute: true },
    });
    expect(toasts).toEqual([]);
  });

  it("the server's needs_admin refusal (#337) says an admin approves it, and the card stays to approve", async () => {
    refusal = { status: 403, error: 'needs_admin', message: 'An admin of the brand approves this change.' };
    render(<Card frame={frameOf(plan, MEMBER)} />);
    await click('execution-plan-approve-run');
    await waitFor(() =>
      expect(toasts).toEqual([
        'Este cambio lo aprueba un admin de la marca. No se cambió nada; pídele a un admin que lo haga.',
      ]),
    );
    expect(stateText()).toBe('Por aprobar');
  });
});

describe('a task', () => {
  const task = execution({
    title: 'Grabar tres videos nuevos',
    language: 'es',
    steps: [humanTask('Grabar tres videos nuevos', 'Ana', 'team', 3, 'Tres videos de 15 s.')],
  });

  it('says whose it is, never "applying", and "Crear tarea" approves it', async () => {
    reply = { ...task, status: 'running' };
    render(<Card frame={frameOf(task)} />);
    expect(stateText()).toBe('Pendiente de Ana');
    expect(screen.getByTestId('execution-plan-due').textContent).toMatch(/^Para el /);
    expect(screen.getByTestId('execution-plan-approve-run').textContent).toBe('Crear tarea');
    await click('execution-plan-approve-run');
    await waitFor(() => expect(writes()).toHaveLength(1));
    expect(sent[0]?.path).toBe(liveExecutionsHttpPath('approve', task.id));
    await waitFor(() => expect(stateText()).toBe('Pendiente de Ana'));
  });

  it('a done task says "Hecha"', () => {
    render(<Card frame={frameOf({ ...task, status: 'done' })} />);
    expect(stateText()).toBe('Hecha');
  });
});

describe('refusals', () => {
  const REFUSALS: Array<[string, string, string]> = [
    ['needs_exception', 'Exception note required.', 'escribe por qué sigue igual'],
    [
      'insufficient_credits',
      'Faltan 3 créditos: tienes 2.',
      'No alcanzan los créditos para ejecutarlo. Carga créditos y vuelve a intentarlo. Faltan 3 créditos',
    ],
    ['not_yet', 'It is scheduled for later.', 'Está programado para más tarde'],
    [
      'invalid_transition',
      'This execution is done; it cannot approve.',
      'Este plan cambió mientras lo mirabas',
    ],
    [
      'paid_budget_short',
      'Quedan 2 llamadas a la plataforma esta hora; este plan necesita 6.',
      'Quedan 2 llamadas',
    ],
  ];
  for (const [code, message, says] of REFUSALS) {
    it(`a 409 ${code} says what it means`, async () => {
      refusal = { status: 409, error: code, message };
      render(<Card />);
      await click('execution-plan-approve-run');
      await waitFor(() => expect(toasts).toHaveLength(1));
      expect(toasts[0]).toContain(says);
      expect(stateText()).toBe('Por aprobar');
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
