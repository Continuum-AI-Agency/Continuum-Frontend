// The «Armar portafolio» card (cq 2026-W53 portfolio-card, mockups PC1 a, autopilot PC11 a): a plan
// whose step is an Optimizer portfolio draws the portfolio layout inside the plan card — objective,
// mode and daily total, the ad sets with their 7-day spend and cost per result, what stayed out and
// the mode's note — through Por aprobar, Ajustar, Espera a un administrador, Aplicado (only over the
// Optimizer's matched re-read) and No se aplicó. Every other plan keeps today's card. The reads name
// the plan kinds this Frontend draws (`planKinds`), so a server that files them shows them here.
// Stand-ins: the HTTP client and the toast.

import { afterEach, beforeAll, describe, expect, it, mock } from 'bun:test';
import {
  type Execution,
  type LiveExecutionPlanFrame,
  liveExecutionsHttpPath,
  optimizerPortfolioAutopilotRules,
  optimizerPortfolioModeNote,
} from '@continuum/contracts';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { renderToString } from 'react-dom/server';
import { EXECUTE_BRAND_ID, execution, step } from './__fixtures__/executions';
import {
  AUTOPILOT_LIMITS,
  autopilotParams,
  optimizerRead,
  PORTFOLIO_NAME,
  PORTFOLIO_PARAMS,
  portfolioApplied,
  portfolioFailed,
  portfolioPlan,
  waitingAdmin,
} from './__fixtures__/portfolio';

const COLD_IMPORT_TIMEOUT_MS = 30_000;
const AT = '2027-01-02T16:42:00.000Z';

type Sent = { path: string; method: string; body: unknown };
const sent: Sent[] = [];
let respond: (call: Sent) => Execution = () => plan;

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
    const call = { path, method, body };
    sent.push(call);
    return {
      execution: respond(call),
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
let executeApi: typeof import('./api').executeApi;
beforeAll(async () => {
  ({ ExecutionPlanCard } = await import('./ExecutionPlanCard'));
  ({ LiveContextProvider } = await import('../shell/LiveContext'));
  ({ executeApi } = await import('./api'));
}, COLD_IMPORT_TIMEOUT_MS);

const plan = portfolioPlan();
afterEach(() => {
  cleanup();
  sent.length = 0;
  toasts.length = 0;
  respond = () => plan;
});

const MEMBER = { canApprove: true, canPropose: true, canApproveAdmin: false };
const ADMIN = { ...MEMBER, canApproveAdmin: true };
/** A server that does not say whether the reader is an admin. */
const UNKNOWN = { canApprove: true, canPropose: true };

const frameOf = (
  e: Execution = plan,
  access: LiveExecutionPlanFrame['access'] = UNKNOWN,
): LiveExecutionPlanFrame => ({
  partId: `execution:${e.id}`,
  execution: e,
  actions: ['approve_and_execute', 'edit', 'discard'],
  access,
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
const text = (testId: string) => screen.getByTestId(testId).textContent;
const kv = () =>
  screen.getAllByTestId('portfolio-kv-row').map((row) => [row.dataset.field, row.textContent]);
const sets = () => screen.getAllByTestId('portfolio-set').map((row) => row.textContent);
const writes = () => sent.filter((s) => s.method !== 'GET');
/** «Primer análisis · hoy, 10:42» as the kv row reads it: a label, a day, a time. */
const FIRST_RUN = (label: string) =>
  new RegExp(`^${label}(hoy|mañana|\\d{1,2} \\S+), \\d{2}:\\d{2}$`);
const portfolioParamsOf = (body: unknown) =>
  (body as { steps: Array<{ title: string; params: typeof PORTFOLIO_PARAMS }> }).steps[0];

describe('which plans draw the portfolio layout', () => {
  it('only a plan whose step is an Optimizer portfolio; any other keeps today’s card', () => {
    const budget = execution({
      title: 'Subir el presupuesto',
      language: 'es',
      steps: [
        step({
          title: 'Subir',
          changeClass: 'reversible',
          diff: {
            target: { platform: 'meta', level: 'campaign', id: 'c-1', name: 'DEMO', currency: 'USD' },
            rows: [{ field: 'daily_budget', label: 'daily_budget', before: '40000', after: 50000 }],
          },
        }),
      ],
    });
    render(<Card frame={frameOf(budget)} />);
    expect(screen.getByTestId('execution-plan-card').dataset.kind).toBeUndefined();
    expect(screen.queryByTestId('portfolio-kv-row')).toBeNull();
    expect(screen.getByTestId('execution-plan-diff-row')).toBeTruthy();
    cleanup();
    render(<Card />);
    expect(screen.getByTestId('execution-plan-card').dataset.kind).toBe('optimizer_portfolio');
    // The plan's raw rows are the layout's, never a before → after list.
    expect(screen.queryByTestId('execution-plan-diff-row')).toBeNull();
  });
});

describe('Por aprobar', () => {
  it('draws the objective, mode and total, the ad sets, what stayed out, the note and why', () => {
    render(<Card />);
    const card = screen.getByTestId('execution-plan-card');
    expect(card.dataset.cardState).toBe('to_approve');
    expect(text('portfolio-eyebrow')).toBe('Portafolio del Optimizador');
    expect(text('execution-plan-state')).toBe('Por aprobar');
    expect(text('portfolio-title')).toBe(`Crear el portafolio «${PORTFOLIO_NAME}»`);
    expect(text('portfolio-where')).toBe('OptimizadorMetaCuenta principal·Jaina');
    expect(kv()).toEqual([
      ['portfolio_objective', 'ObjetivoLeadscosto por lead'],
      ['portfolio_mode', 'ModoRecomendarte propone, tú apruebas'],
      ['portfolio_daily_total', 'Total diario$1,650la suma de hoy'],
    ]);
    expect(text('portfolio-sets-head')).toBe('6 conjuntos · gasto y costo por lead, 7 días');
    expect(sets()).toEqual([
      'Mujeres 25–40 · Intereses fitness$9,800$128 por lead',
      'Lookalike 3% · Clientas$8,900$136 por lead',
      'Hombres 25–45 · Cerca del estudio$7,200$151 por lead',
      'Advantage+ · Audiencia amplia$6,400$149 por lead',
      'Reels · Intereses yoga$5,100$162 por lead',
      'Estudiantes 18–24$3,900$187 por lead',
    ]);
    // The cheapest result is marked, as the mockup's green figure.
    const best = screen.getAllByTestId('portfolio-set').filter((row) => row.dataset.best === 'true');
    expect(best.map((row) => row.textContent)).toEqual([
      'Mujeres 25–40 · Intereses fitness$9,800$128 por lead',
    ]);
    expect(text('portfolio-left-out')).toBe(
      'Quedan fuera: «Remarketing 30 días» ya está en el portafolio «Remarketing · CPA» · «Prospección Advantage» tiene presupuesto de campaña.',
    );
    expect(text('portfolio-mode-note')).toBe(optimizerPortfolioModeNote('recommend').es);
    expect(text('execution-plan-why')).toBe(`Por qué: ${plan.why}`);
    expect(text('portfolio-facts')).toBe('Sin costo en créditosSe puede deshacer');
    expect(text('portfolio-create')).toBe('Crear portafolio');
    expect(text('execution-plan-edit')).toBe('Ajustar');
    expect(text('execution-plan-discard')).toBe('Descartar');
    expect(screen.queryByTestId('portfolio-limits')).toBeNull();
    expect(screen.queryByTestId('execution-plan-see-execute')).toBeNull();
  });

  it('names an ad set left out for its lifetime budget, in Spanish and in English', () => {
    const leftOut = [{ name: 'Verano · Presupuesto total', reason: 'lifetime_budget' as const }];
    render(<Card frame={frameOf(portfolioPlan({ params: { ...PORTFOLIO_PARAMS, leftOut } }))} />);
    expect(text('portfolio-left-out')).toBe(
      'Quedan fuera: «Verano · Presupuesto total» tiene presupuesto total, no diario.',
    );
    cleanup();
    render(
      <Card
        frame={frameOf(portfolioPlan({ params: { ...PORTFOLIO_PARAMS, leftOut }, language: 'en' }))}
      />,
    );
    expect(text('portfolio-left-out')).toBe(
      'Left out: “Verano · Presupuesto total” has a lifetime budget, not a daily one.',
    );
  });

  it('says an ad set with no result, an unread spend, and no «Quedan fuera» when none stayed out', () => {
    const [first, second] = PORTFOLIO_PARAMS.adsets;
    const bare = portfolioPlan({
      params: {
        ...PORTFOLIO_PARAMS,
        leftOut: undefined,
        adsets: [
          { ...first!, costPerResult7d: null },
          { ...second!, spend7d: null },
        ],
      },
    });
    render(<Card frame={frameOf(bare)} />);
    expect(sets()).toEqual([
      'Mujeres 25–40 · Intereses fitness$9,800sin resultados',
      'Lookalike 3% · Clientas—$136 por lead',
    ]);
    expect(screen.queryByTestId('portfolio-left-out')).toBeNull();
  });

  it('an English brand reads the same card in English', () => {
    render(<Card frame={frameOf(portfolioPlan({ language: 'en' }))} />);
    expect(text('portfolio-eyebrow')).toBe('Optimizer portfolio');
    expect(text('execution-plan-state')).toBe('To approve');
    expect(kv()[1]).toEqual(['portfolio_mode', 'ModeRecommendit proposes, you approve']);
    expect(text('portfolio-mode-note')).toBe(optimizerPortfolioModeNote('recommend').en);
    expect(text('portfolio-facts')).toBe('No credit costCan be undone');
    expect(text('portfolio-create')).toBe('Create portfolio');
  });

  it('«Crear portafolio» approves and runs it', async () => {
    respond = () => portfolioApplied(plan, AT, optimizerRead(PORTFOLIO_PARAMS, AT));
    render(<Card />);
    await click('portfolio-create');
    expect(writes().map((s) => [s.method, s.path])).toEqual([
      ['POST', liveExecutionsHttpPath('approve', plan.id)],
    ]);
    expect(writes()[0]?.body).toMatchObject({ execute: true });
    await waitFor(() => expect(text('execution-plan-state')).toBe('Aplicado'));
  });

  it('on autopilot it carries the Optimizer’s limits, and a reader not known as admin is told an admin turns it on', () => {
    render(<Card frame={frameOf(portfolioPlan({ params: autopilotParams() }), MEMBER)} />);
    const limits = within(screen.getByTestId('portfolio-limits'));
    expect(limits.getByText('Límites del Optimizador')).toBeTruthy();
    expect(
      screen.getAllByTestId('portfolio-limit').map((row) => row.textContent),
    ).toEqual([
      'Cambio máximo por ciclo30%el límite de subida de la marca',
      'Tope diario$1,650el total de hoy',
    ]);
    expect(limits.getByText(optimizerPortfolioAutopilotRules('es'))).toBeTruthy();
    expect(text('portfolio-mode-note')).toBe(optimizerPortfolioModeNote('autopilot').es);
    expect(text('portfolio-facts')).toBe('Lo activa un adminSin costo en créditosSe puede deshacer');
    expect(text('portfolio-create')).toBe('Crear en piloto automático');
    cleanup();
    render(<Card frame={frameOf(portfolioPlan({ params: autopilotParams() }), ADMIN)} />);
    expect(text('portfolio-facts')).toBe('Sin costo en créditosSe puede deshacer');
  });

  it('a red check stops «Crear portafolio» until the exception says why', async () => {
    const claimed = portfolioPlan();
    const red = {
      key: 'optimizer_claims' as const,
      status: 'red' as const,
      reason: {
        es: '«Reels · Intereses yoga» ya está en el portafolio «Remarketing · CPA»: sumarlo lo sacaría de ahí. No moví nada.',
        en: '“Reels · Intereses yoga” is already in the portfolio “Remarketing · CPA”.',
      },
      stepId: null,
    };
    const withRed = { ...claimed, checks: [red], steps: claimed.steps.map((s) => ({ ...s, checks: [red] })) };
    render(<Card frame={frameOf(withRed)} />);
    expect(text('portfolio-reds')).toBe(red.reason.es);
    await click('portfolio-create');
    expect(writes()).toEqual([]);
    expect(screen.getByTestId('execution-plan-exception')).toBeTruthy();
  });
});

/** A mode's name: the words of the label that holds its radio. */
const modeName = (radio: HTMLElement) => radio.closest('label')?.textContent ?? '';

describe('Ajustar', () => {
  it('edits the name, the mode and the ad sets; the total follows the ad sets it keeps', async () => {
    render(<Card />);
    await click('execution-plan-edit');
    expect((screen.getByTestId('portfolio-edit-name') as HTMLInputElement).value).toBe(PORTFOLIO_NAME);
    const modes = () =>
      (screen.getAllByRole('radio') as HTMLInputElement[]).map((radio) => [modeName(radio), radio.checked]);
    expect(modes()).toEqual([
      ['Recomendar', true],
      ['Solo observar', false],
      ['Piloto automático', false],
    ]);
    // A server that does not say whether the reader is an admin: autopilot shows who turns it on.
    expect(text('portfolio-mode-hint')).toBe(
      'Solo observar: mide y no propone movimientos. Piloto automático: lo activa un admin.',
    );
    const checks = screen.getAllByTestId('portfolio-set-check') as HTMLInputElement[];
    expect(checks.map((box) => box.checked)).toEqual([true, true, true, true, true, true]);
    expect(text('portfolio-total')).toBe('Total diario$1,650· la suma de hoy de 6 conjuntos');
    await act(async () => {
      fireEvent.click(checks[5]!);
    });
    expect(text('portfolio-total')).toBe('Total diario$1,450· la suma de hoy de 5 conjuntos');
    expect(text('portfolio-save')).toBe('Crear con 5 conjuntos');
    expect(text('portfolio-cancel')).toBe('Cancelar ajustes');
    // No ad set left: nothing to create.
    for (const box of checks.slice(0, 5))
      await act(async () => {
        fireEvent.click(box);
      });
    expect((screen.getByTestId('portfolio-save') as HTMLButtonElement).disabled).toBe(true);
  });

  // Mockups 2-ajustar and 6-modo (PC1 a), owner PC11 a: a member picks autopilot too, is told an
  // admin turns it on, and the request waits for one (the server holds it: «Espera a un admin»).
  it('offers autopilot to an admin and to a member, who is told an admin turns it on', async () => {
    render(<Card frame={frameOf(plan, ADMIN)} />);
    await click('execution-plan-edit');
    expect(screen.getAllByRole('radio').map(modeName)).toEqual([
      'Recomendar',
      'Solo observar',
      'Piloto automático',
    ]);
    expect(text('portfolio-mode-hint')).toBe(
      'Solo observar: mide y no propone movimientos. Piloto automático: aplica los movimientos por sí solo, dentro de sus límites.',
    );
    cleanup();
    render(<Card frame={frameOf(plan, MEMBER)} />);
    await click('execution-plan-edit');
    expect(screen.getAllByRole('radio').map(modeName)).toEqual([
      'Recomendar',
      'Solo observar',
      'Piloto automático',
    ]);
    expect(text('portfolio-mode-hint')).toBe(
      'Solo observar: mide y no propone movimientos. Piloto automático: lo activa un admin.',
    );
  });

  it('a member who picks autopilot sends it to wait for an admin, with its limits', async () => {
    const edited = portfolioPlan({ id: plan.id, params: autopilotParams() });
    respond = (call) => (call.method === 'PATCH' ? edited : waitingAdmin(edited, AT));
    render(<Card frame={frameOf(plan, MEMBER)} />);
    await click('execution-plan-edit');
    await act(async () => {
      fireEvent.click(screen.getByRole('radio', { name: 'Piloto automático' }));
    });
    expect(text('portfolio-facts')).toContain('Lo activa un admin');
    expect(text('portfolio-save')).toBe('Crear en piloto automático');
    await click('portfolio-save');
    const saved = portfolioParamsOf(writes()[0]?.body)?.params;
    expect(saved?.applyMode).toBe('autopilot');
    expect(saved?.autopilot).toEqual({
      maxChangePct: 0.3,
      maxDailyApply: 1650,
      maxChangeSource: 'default',
    });
    expect(writes().map((s) => s.method)).toEqual(['PATCH', 'POST']);
    expect(text('execution-plan-state')).toBe('Espera a un administrador');
  });

  it('«Crear con 5 conjuntos» saves the plan with its new step, then creates it', async () => {
    const edited = portfolioPlan({
      id: plan.id,
      params: { ...PORTFOLIO_PARAMS, name: 'Prospección · Enero', adsets: PORTFOLIO_PARAMS.adsets.slice(0, 5), dailyTotal: 1450 },
    });
    respond = (call) =>
      call.method === 'PATCH'
        ? edited
        : portfolioApplied(edited, AT, optimizerRead(edited.steps[0]!.params as typeof PORTFOLIO_PARAMS, AT));
    render(<Card />);
    await click('execution-plan-edit');
    await act(async () => {
      fireEvent.change(screen.getByTestId('portfolio-edit-name'), {
        target: { value: 'Prospección · Enero' },
      });
      fireEvent.click((screen.getAllByTestId('portfolio-set-check') as HTMLInputElement[])[5]!);
    });
    await click('portfolio-save');
    expect(writes().map((s) => [s.method, s.path])).toEqual([
      ['PATCH', liveExecutionsHttpPath('one', plan.id)],
      ['POST', liveExecutionsHttpPath('approve', plan.id)],
    ]);
    const patch = writes()[0]?.body as { title: string };
    expect(patch.title).toBe('Crear el portafolio «Prospección · Enero»');
    const saved = portfolioParamsOf(patch);
    expect(saved?.title).toBe('Crear el portafolio «Prospección · Enero»');
    expect(saved?.params).toEqual({
      ...PORTFOLIO_PARAMS,
      name: 'Prospección · Enero',
      adsets: PORTFOLIO_PARAMS.adsets.slice(0, 5),
      dailyTotal: 1450,
    });
    await waitFor(() => expect(text('execution-plan-state')).toBe('Aplicado'));
  });

  it('switching to autopilot takes the default limits: 30% a cycle, the day’s total as the cap', async () => {
    respond = (call) => (call.method === 'PATCH' ? plan : plan);
    render(<Card frame={frameOf(plan, ADMIN)} />);
    await click('execution-plan-edit');
    await act(async () => {
      fireEvent.click((screen.getAllByTestId('portfolio-set-check') as HTMLInputElement[])[5]!);
    });
    await act(async () => {
      fireEvent.click(screen.getByRole('radio', { name: 'Piloto automático' }));
    });
    expect(text('portfolio-mode-note')).toBe(optimizerPortfolioModeNote('autopilot').es);
    expect(screen.getAllByTestId('portfolio-limit').map((row) => row.textContent)).toEqual([
      'Cambio máximo por ciclo30%el límite por defecto',
      'Tope diario$1,450el total de hoy',
    ]);
    expect(text('portfolio-save')).toBe('Crear en piloto automático');
    await click('portfolio-save');
    expect(portfolioParamsOf(writes()[0]?.body)?.params).toMatchObject({
      applyMode: 'autopilot',
      autopilot: { maxChangePct: 0.3, maxDailyApply: 1450, maxChangeSource: 'default' },
      dailyTotal: 1450,
    });
  });

  // Mockup 6-modo: on autopilot the editor lists the ad sets as the card does (no boxes, the best
  // cost in green) and the limits box carries the daily cap; «Total diario» is the other modes'.
  it('on autopilot the ad sets are listed without boxes and no «Total diario» row; the limits carry it', async () => {
    const auto = portfolioPlan({ params: autopilotParams() });
    render(<Card frame={frameOf(auto, MEMBER)} />);
    await click('execution-plan-edit');
    expect(screen.queryAllByTestId('portfolio-set-check')).toHaveLength(0);
    expect(screen.queryByTestId('portfolio-total')).toBeNull();
    expect(sets()).toHaveLength(6);
    const best = screen.getAllByTestId('portfolio-set').filter((row) => row.dataset.best === 'true');
    expect(best.map((row) => row.textContent)).toEqual([
      'Mujeres 25–40 · Intereses fitness$9,800$128 por lead',
    ]);
    expect(screen.getAllByTestId('portfolio-limit').map((row) => row.textContent)).toEqual([
      'Cambio máximo por ciclo30%el límite de subida de la marca',
      'Tope diario$1,650el total de hoy',
    ]);
    expect(text('portfolio-facts')).toBe('Lo activa un adminSin costo en créditosSe puede deshacer');
    // Back on Recomendar, the boxes and the total come back.
    await act(async () => {
      fireEvent.click(screen.getByRole('radio', { name: 'Recomendar' }));
    });
    expect(screen.getAllByTestId('portfolio-set-check')).toHaveLength(6);
    expect(text('portfolio-total')).toBe('Total diario$1,650· la suma de hoy de 6 conjuntos');
  });

  it('a card that carries the brand’s limits switches to autopilot with them', async () => {
    const carried = portfolioPlan({
      params: {
        ...PORTFOLIO_PARAMS,
        autopilot: { maxChangePct: 0.2, maxDailyApply: 1650, maxChangeSource: 'brand_raise_limit' },
      },
    });
    render(<Card frame={frameOf(carried, ADMIN)} />);
    // A card to recommend never shows the limits it carries.
    expect(screen.queryByTestId('portfolio-limits')).toBeNull();
    await click('execution-plan-edit');
    await act(async () => {
      fireEvent.click(screen.getByRole('radio', { name: 'Piloto automático' }));
    });
    expect(screen.getAllByTestId('portfolio-limit').map((row) => row.textContent)).toEqual([
      'Cambio máximo por ciclo20%el límite de subida de la marca',
      'Tope diario$1,650el total de hoy',
    ]);
  });

  it('an autopilot card keeps its own limits when adjusted, and leaving autopilot keeps them unarmed', async () => {
    const auto = portfolioPlan({ params: { ...autopilotParams(), autopilot: { maxChangePct: 0.2, maxDailyApply: 1500 } } });
    respond = () => auto;
    render(<Card frame={frameOf(auto, ADMIN)} />);
    await click('execution-plan-edit');
    expect(screen.getAllByTestId('portfolio-limit').map((row) => row.textContent)).toEqual([
      'Cambio máximo por ciclo20%',
      'Tope diario$1,500',
    ]);
    await click('portfolio-save');
    expect(portfolioParamsOf(writes()[0]?.body)?.params.autopilot).toEqual({
      maxChangePct: 0.2,
      maxDailyApply: 1500,
    });
    cleanup();
    sent.length = 0;
    render(<Card frame={frameOf(auto, ADMIN)} />);
    await click('execution-plan-edit');
    await act(async () => {
      fireEvent.click(screen.getByRole('radio', { name: 'Recomendar' }));
    });
    await click('portfolio-save');
    const saved = portfolioParamsOf(writes()[0]?.body)?.params;
    expect(saved?.applyMode).toBe('recommend');
    // Carried, not armed: only an autopilot card sends them to the Optimizer.
    expect(saved?.autopilot).toEqual({ maxChangePct: 0.2, maxDailyApply: 1500 });
  });

  it('a daily cap that was today’s total follows the ad sets kept', async () => {
    const auto = portfolioPlan({ params: autopilotParams() });
    render(<Card frame={frameOf(auto, ADMIN)} />);
    await click('execution-plan-edit');
    await act(async () => {
      fireEvent.click(screen.getByRole('radio', { name: 'Recomendar' }));
    });
    await act(async () => {
      fireEvent.click((screen.getAllByTestId('portfolio-set-check') as HTMLInputElement[])[5]!);
    });
    await act(async () => {
      fireEvent.click(screen.getByRole('radio', { name: 'Piloto automático' }));
    });
    expect(sets()).toHaveLength(5);
    expect(screen.getAllByTestId('portfolio-limit').map((row) => row.textContent)).toEqual([
      'Cambio máximo por ciclo30%el límite de subida de la marca',
      'Tope diario$1,450el total de hoy',
    ]);
  });

  it('a reader who cannot approve saves the adjustments only', async () => {
    render(<Card frame={frameOf(plan, { canApprove: false, canPropose: true })} />);
    expect(screen.queryByTestId('portfolio-create')).toBeNull();
    await click('execution-plan-edit');
    expect(text('portfolio-save')).toBe('Guardar ajustes');
    await click('portfolio-save');
    expect(writes().map((s) => s.method)).toEqual(['PATCH']);
  });

  it('«Cancelar ajustes» goes back to the card without writing', async () => {
    render(<Card />);
    await click('execution-plan-edit');
    await click('portfolio-cancel');
    expect(writes()).toEqual([]);
    expect(text('portfolio-create')).toBe('Crear portafolio');
  });
});

describe('Espera a un administrador', () => {
  it('the brand asks an admin for every change: nothing was created, who approved it, the way to Ejecutar', async () => {
    render(<Card frame={frameOf(waitingAdmin(plan, AT), MEMBER)} />);
    expect(text('execution-plan-state')).toBe('Espera a un administrador');
    expect(kv()).toEqual([
      ['portfolio_mode', 'ModoRecomendar'],
      ['portfolio_daily_total', 'Total diario$1,650la suma de hoy'],
      ['portfolio_adsets', 'Conjuntos6 conjuntos · Ver'],
    ]);
    expect(text('portfolio-waiting')).toBe(
      'Esta marca pide que un administrador apruebe cada cambio. No se creó nada todavía.',
    );
    expect(text('execution-plan-approved-by')).toMatch(/^Lo aprobó Diego \(operador\) · \d{2}:\d{2}$/);
    expect(text('portfolio-facts')).toContain('Sin costo en créditos');
    expect(text('execution-plan-discard')).toBe('Descartar');
    expect(text('execution-plan-see-execute')).toBe('Ver en Ejecutar');
    expect(screen.queryByTestId('execution-plan-admin-approve')).toBeNull();
    expect(screen.queryByTestId('portfolio-set')).toBeNull();
    // «Ver» opens the ad sets in place.
    await click('portfolio-see-sets');
    expect(sets()).toHaveLength(6);
  });

  it('autopilot waits for an admin with its limits, and says who asked for it', () => {
    render(
      <Card frame={frameOf(waitingAdmin(portfolioPlan({ params: autopilotParams() }), AT), MEMBER)} />,
    );
    expect(kv()[0]).toEqual(['portfolio_mode', 'ModoPiloto automático']);
    expect(screen.getByTestId('portfolio-limits')).toBeTruthy();
    expect(text('portfolio-waiting')).toBe(
      'El piloto automático lo activa un administrador. No se creó nada todavía.',
    );
    expect(text('execution-plan-approved-by')).toMatch(/^Lo pidió Diego \(operador\) · \d{2}:\d{2}$/);
  });

  it('an admin approves it as admin', async () => {
    const waiting = waitingAdmin(plan, AT);
    respond = () => portfolioApplied(plan, AT, optimizerRead(PORTFOLIO_PARAMS, AT));
    render(<Card frame={frameOf(waiting, ADMIN)} />);
    await click('execution-plan-admin-approve');
    expect(writes().map((s) => [s.method, s.path])).toEqual([
      ['POST', liveExecutionsHttpPath('approve', plan.id)],
    ]);
  });
});

describe('Aplicado', () => {
  it('only over the Optimizer’s matched re-read: created, how many held, when, who, the way back', () => {
    render(<Card frame={frameOf(portfolioApplied(plan, AT, optimizerRead(PORTFOLIO_PARAMS, AT)))} />);
    expect(text('execution-plan-state')).toBe('Aplicado');
    expect(text('portfolio-title')).toBe(`Portafolio «${PORTFOLIO_NAME}» creado`);
    expect(kv().slice(0, 2)).toEqual([
      ['portfolio_mode', 'ModoRecomendar'],
      ['portfolio_adsets', 'Conjuntos6 de 6 dentro'],
    ]);
    // When the Optimizer runs its first analysis, read back with the portfolio.
    const [field, first] = kv()[2] ?? [];
    expect(field).toBe('portfolio_next_cycle');
    expect(first).toMatch(FIRST_RUN('Primer análisis'));
    expect(text('portfolio-confirmed')).toMatch(
      /^Creado en Continuum · confirmado al releer el Optimizador · \d{2}:\d{2}$/,
    );
    expect(text('execution-plan-approved-by')).toBe('Lo aprobó Ana (operador)');
    expect(text('portfolio-applied-note')).toBe(
      'Crearlo no tocó Meta. Cada movimiento que apruebes se aplica en Meta y se relee.',
    );
    expect(text('execution-plan-undo')).toBe('Deshacer');
    const open = screen.getByTestId('portfolio-open-optimizer');
    expect(open.textContent).toBe('Abrir en Optimizador');
    expect(open.getAttribute('href')).toContain('/scale?tab=performance');
  });

  it('says the day of the first analysis: today, tomorrow, or its date', () => {
    const now = new Date();
    const at = (days: number) => {
      const when = new Date(now);
      when.setDate(now.getDate() + days);
      return when.toISOString();
    };
    const first = (days: number) =>
      portfolioApplied(plan, AT, optimizerRead(PORTFOLIO_PARAMS, AT), 'Ana', 'operator', at(days));
    render(<Card frame={frameOf(first(0))} />);
    expect(kv()[2]?.[1]).toMatch(/^Primer análisishoy, \d{2}:\d{2}$/);
    cleanup();
    render(<Card frame={frameOf(first(1))} />);
    expect(kv()[2]?.[1]).toMatch(/^Primer análisismañana, \d{2}:\d{2}$/);
    cleanup();
    render(<Card frame={frameOf(first(5))} />);
    expect(kv()[2]?.[1]).toMatch(/^Primer análisis\d{1,2} \S+, \d{2}:\d{2}$/);
    cleanup();
    // A read that did not say when leaves the row out.
    render(<Card frame={frameOf(portfolioApplied(plan, AT, optimizerRead(PORTFOLIO_PARAMS, AT), 'Ana', 'operator', null))} />);
    expect(kv().map(([row]) => row)).toEqual(['portfolio_mode', 'portfolio_adsets']);
  });

  it('never says «Aplicado» or «creado» when nothing read the Optimizer back', () => {
    render(<Card frame={frameOf(portfolioApplied(plan, AT, null))} />);
    expect(text('execution-plan-state')).toBe('Enviado · sin confirmar');
    expect(text('portfolio-title')).toBe(`Crear el portafolio «${PORTFOLIO_NAME}»`);
    expect(screen.queryByTestId('portfolio-confirmed')).toBeNull();
    expect(text('portfolio-unconfirmed')).toBe(
      'Se pidió crear el portafolio, pero al releer el Optimizador no se pudo confirmar. Revísalo en el Optimizador o deshazlo.',
    );
    expect(text('execution-plan-undo')).toBe('Deshacer');
  });

  it('on autopilot: created in autopilot, its limits, who turned it on', () => {
    const auto = portfolioPlan({ params: autopilotParams() });
    render(
      <Card frame={frameOf(portfolioApplied(auto, AT, optimizerRead(autopilotParams(), AT), 'Ana', 'admin'))} />,
    );
    expect(text('portfolio-title')).toBe(`Portafolio «${PORTFOLIO_NAME}» creado en piloto automático`);
    expect(screen.getAllByTestId('portfolio-limit').map((row) => row.textContent)).toEqual([
      'Cambio máximo por ciclo30%el límite de subida de la marca',
      `Tope diario$1,650el total de hoy`,
    ]);
    expect(kv()[2]?.[1]).toMatch(FIRST_RUN('Primer ciclo'));
    // The mockup's role word: «(admin)»; a teammate stays «(operador)».
    expect(text('execution-plan-approved-by')).toBe('Lo activó Ana (admin)');
    expect(text('portfolio-applied-note')).toBe(
      'Crearlo no tocó Meta. Desde ahora el Optimizador aplica los movimientos en Meta por sí solo, dentro de estos límites.',
    );
    expect(AUTOPILOT_LIMITS.maxChangePct).toBe(0.3);
  });
});

describe('drawn on the server', () => {
  // The server draws in its own time zone and the browser in the reader's, so a clock time drawn
  // on both differs («10:40» / «11:40») and React throws the server's tree away. The server leaves
  // the times out; the render right after hydration adds them on the reader's clock.
  const onServer = (frame: LiveExecutionPlanFrame) => {
    const host = document.createElement('div');
    host.innerHTML = renderToString(<Card frame={frame} />);
    return (testId: string) =>
      [...host.querySelectorAll(`[data-testid="${testId}"]`)].map((node) => ({
        field: (node as HTMLElement).dataset.field,
        text: node.textContent,
      }));
  };

  it('says who approved it, or asked for it, without the time', () => {
    const waiting = onServer(frameOf(waitingAdmin(plan, AT), MEMBER));
    expect(waiting('execution-plan-approved-by')[0]?.text).toBe('Lo aprobó Diego (operador)');
    const asked = onServer(
      frameOf(waitingAdmin(portfolioPlan({ params: autopilotParams() }), AT), MEMBER),
    );
    expect(asked('execution-plan-approved-by')[0]?.text).toBe('Lo pidió Diego (operador)');
    const failed = onServer(frameOf(portfolioFailed(plan, AT, { es: 'No.', en: 'No.' }, 4)));
    expect(failed('execution-plan-approved-by')[0]?.text).toBe('Lo aprobó Ana (operador)');
  });

  it('an applied card says it was confirmed and names the first analysis, without a clock time', () => {
    const applied = onServer(
      frameOf(portfolioApplied(plan, AT, optimizerRead(PORTFOLIO_PARAMS, AT))),
    );
    expect(applied('portfolio-confirmed')[0]?.text).toBe(
      'Creado en Continuum · confirmado al releer el Optimizador',
    );
    const firstRun = applied('portfolio-kv-row').find(
      (row) => row.field === 'portfolio_next_cycle',
    );
    expect(firstRun?.text).toBe('Primer análisis');
  });
});

describe('No se aplicó', () => {
  const reason = {
    es: 'Al releer el Optimizador, 2 de los 6 conjuntos no quedaron dentro: «Reels · Intereses yoga» y «Estudiantes 18–24». Deshice lo creado: no quedó ningún portafolio. Meta no cambió.',
    en: 'Reading the Optimizer again, 2 of the 6 ad sets were not in it. I undid what was created: no portfolio is left. Nothing changed in Meta.',
  };
  const failed = portfolioFailed(plan, AT, reason, 4);

  it('says the Optimizer’s reason in the brand language, and offers Reintentar, Ajustar and Descartar', async () => {
    respond = () => failed;
    render(<Card frame={frameOf(failed)} />);
    expect(text('execution-plan-state')).toBe('No se aplicó');
    expect(kv()).toEqual([
      ['portfolio_mode', 'ModoRecomendar'],
      ['portfolio_adsets', 'Conjuntos6 pedidos · 4 quedaron dentro al releer'],
    ]);
    expect(text('execution-plan-reason')).toBe(reason.es);
    expect(text('execution-plan-approved-by')).toMatch(/^Lo aprobó Ana \(operador\) · \d{2}:\d{2}$/);
    expect(text('execution-plan-retry')).toBe('Reintentar');
    expect(text('execution-plan-edit')).toBe('Ajustar');
    expect(text('execution-plan-discard')).toBe('Descartar');
    await click('execution-plan-retry');
    expect(writes()[0]?.path).toBe(
      liveExecutionsHttpPath('retry', failed.id, failed.steps[0]?.id ?? ''),
    );
  });

  it('without the re-read it says only how many were asked for', () => {
    render(<Card frame={frameOf(portfolioFailed(plan, AT, reason))} />);
    expect(kv()[1]).toEqual(['portfolio_adsets', 'Conjuntos6 pedidos']);
  });

  it('«Descartar» sets the failed card aside', async () => {
    respond = () => ({
      ...failed,
      approval: { ...failed.approval, discardedAt: AT, discardedBy: failed.approval.approvedBy },
    });
    render(<Card frame={frameOf(failed)} />);
    await click('execution-plan-discard');
    expect(writes().map((s) => [s.method, s.path])).toEqual([
      ['POST', liveExecutionsHttpPath('discard', failed.id)],
    ]);
    await waitFor(() => expect(text('execution-plan-state')).toBe('Descartado'));
  });

  it('«Ajustar» files a new card with the same data and opens it to adjust (PC2)', async () => {
    const again = portfolioPlan();
    respond = () => again;
    render(<Card frame={frameOf(failed)} />);
    await click('execution-plan-edit');
    expect(writes().map((s) => [s.method, s.path])).toEqual([['POST', liveExecutionsHttpPath('list')]]);
    const body = writes()[0]?.body as {
      brandId: string;
      submit: boolean;
      proposal: Record<string, unknown>;
    };
    expect(body.brandId).toBe(EXECUTE_BRAND_ID);
    expect(body.submit).toBe(true);
    expect(body.proposal).toEqual({
      title: failed.title,
      source: failed.source,
      category: failed.category,
      why: failed.why,
      steps: [{ title: failed.steps[0]?.title, params: failed.steps[0]?.params }],
      idempotencyKey: `portfolio-adjust-${failed.id}`,
    });
    await waitFor(() => expect(text('execution-plan-state')).toBe('Por aprobar'));
    expect(screen.getByTestId('execution-plan-card').dataset.executionId).toBe(again.id);
    expect((screen.getByTestId('portfolio-edit-name') as HTMLInputElement).value).toBe(PORTFOLIO_NAME);
  });
});

describe('the reads name the plan kinds this Frontend draws', () => {
  it('the list, one plan, and the card that follows a run', async () => {
    await executeApi.list(EXECUTE_BRAND_ID, 'active');
    await executeApi.get(EXECUTE_BRAND_ID, plan.id);
    expect(sent.map((s) => new URL(s.path, 'http://x').searchParams.get('planKinds'))).toEqual([
      'optimizer_portfolio',
      'optimizer_portfolio',
    ]);
    sent.length = 0;
    const running = { ...plan, status: 'running' as const };
    respond = () => running;
    render(<Card frame={frameOf(running)} />);
    await waitFor(() => expect(sent.some((s) => s.method === 'GET')).toBe(true));
    const read = sent.find((s) => s.method === 'GET');
    expect(read?.path).toContain(liveExecutionsHttpPath('one', plan.id));
    expect(new URL(read?.path ?? '', 'http://x').searchParams.get('planKinds')).toBe(
      'optimizer_portfolio',
    );
    expect(text('portfolio-applying')).toBe('Creando el portafolio y releyendo el Optimizador…');
  });
});
