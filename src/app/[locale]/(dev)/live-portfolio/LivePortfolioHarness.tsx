'use client';

// The «Armar portafolio» card as the chat draws it (ExecutionPlanCard → PortfolioPlanCard, the real
// components, their real buttons and copy), on invented data, one state of the approved mockups per
// URL. Stand-in: the Backend. The executions routes are answered in the page (create, adjust,
// approve, discard, retry, undo); nothing leaves the browser.
//
//   ?state=1-propone | 2-ajustar | 3-admin | 4-aplicado | 5-no-aplicado | 6-modo | 7-auto-admin
//          | 8-auto-activo        (2 starts as 1 and 6 as the autopilot card Jaina files for an
//                                  autopilot ask: «Ajustar» opens the editor)
//   ?lang=es|en                   the brand's language (the card's words follow it)
//   ?access=unknown|member|admin  what the server says of the reader (unknown: no canApproveAdmin)

import {
  type Execution,
  type ExecutionEditRequest,
  type ExecutionProposal,
  type LiveExecutionPlanFrame,
  type OptimizerPortfolioParams,
} from '@continuum/contracts';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useSearchParams } from 'next/navigation';
import { NextIntlClientProvider } from 'next-intl';
import { useMemo } from 'react';
import { Sparkles } from '@/components/icons';
import { EXECUTE_BRAND_ID } from '@/components/live/execute/__fixtures__/executions';
import {
  autopilotParams,
  optimizerRead,
  PORTFOLIO_PARAMS,
  portfolioApplied,
  portfolioFailed,
  portfolioPlan,
  waitingAdmin,
  withBrandLimits,
} from '@/components/live/execute/__fixtures__/portfolio';
import { ExecutionPlanCard } from '@/components/live/execute/ExecutionPlanCard';
import { LiveContextProvider } from '@/components/live/shell/LiveContext';
import { ToastProvider } from '@/components/ui/ToastProvider';
import '@/components/live/tokens.generated.css';

// Fixed ids and time: the server's render and the browser's must draw the same card.
const PLAN_ID = '00000000-0000-4000-8000-00000000b501';
const STEP_ID = '00000000-0000-4000-8000-00000000b502';
const REFILED_ID = '00000000-0000-4000-8000-00000000b503';
const AT = '2027-01-02T16:40:00.000Z';

/** The Optimizer's first pass, today 20 minutes after the approval's clock time (mockups 4 and 8). */
const firstCycleToday = () => {
  const at = new Date(AT);
  const when = new Date();
  when.setHours(at.getHours(), at.getMinutes() + 20, 0, 0);
  return when.toISOString();
};
const APPLY_MS = 1_800;

const STATES = [
  '1-propone',
  '2-ajustar',
  '3-admin',
  '4-aplicado',
  '5-no-aplicado',
  '6-modo',
  '7-auto-admin',
  '8-auto-activo',
] as const;
type State = (typeof STATES)[number];

const WORDS = {
  es: {
    ask: 'Arma un portafolio con los conjuntos de Prospección',
    askAuto: 'Arma un portafolio en piloto automático con los conjuntos de Prospección',
    lead: 'Te propongo crear el portafolio «Prospección · Clases de prueba» con los 6 conjuntos activos que coinciden: gastaron $41,300 MXN en 7 días.',
    anyone: 'Lo crea cualquiera del equipo con «Crear portafolio».',
    brandAdmin: 'Esta marca pide un admin para cada cambio: nada se crea hasta que un admin lo apruebe.',
    autoAdmin: 'El piloto automático lo activa un admin: nada se crea hasta que un admin lo apruebe.',
    failed: {
      es: 'Al releer el Optimizador, 2 de los 6 conjuntos no quedaron dentro: «Reels · Intereses yoga» y «Estudiantes 18–24». Deshice lo creado: no quedó ningún portafolio. Meta no cambió.',
      en: 'Reading the Optimizer back, 2 of the 6 ad sets were not in: “Reels · Yoga interests” and “Students 18–24”. I undid what was created: no portfolio was left. Nothing changed in Meta.',
    },
  },
  en: {
    ask: 'Build a portfolio with the Prospecting ad sets',
    askAuto: 'Build an autopilot portfolio with the Prospecting ad sets',
    lead: 'I suggest creating the portfolio “Prospección · Clases de prueba” with the 6 active ad sets that match: they spent $41,300 MXN in 7 days.',
    anyone: 'Anyone on the team creates it with “Create portfolio”.',
    brandAdmin: 'This brand asks an admin for every change: nothing is created until an admin approves it.',
    autoAdmin: 'Autopilot is turned on by an admin: nothing is created until an admin approves it.',
    failed: {
      es: 'Al releer el Optimizador, 2 de los 6 conjuntos no quedaron dentro: «Reels · Intereses yoga» y «Estudiantes 18–24». Deshice lo creado: no quedó ningún portafolio. Meta no cambió.',
      en: 'Reading the Optimizer back, 2 of the 6 ad sets were not in: “Reels · Yoga interests” and “Students 18–24”. I undid what was created: no portfolio was left. Nothing changed in Meta.',
    },
  },
} as const;

const planWith = (params: OptimizerPortfolioParams, language: 'es' | 'en', id = PLAN_ID) =>
  portfolioPlan({ params, language, id, stepId: id === PLAN_ID ? STEP_ID : `${id.slice(0, -1)}4` });

function planOf(state: State, language: 'es' | 'en'): Execution {
  // As Jaina files them now: a card to recommend carries the brand's limits, unarmed.
  const recommend = planWith(withBrandLimits(PORTFOLIO_PARAMS), language);
  const autopilot = planWith(autopilotParams(), language);
  switch (state) {
    case '3-admin':
      return waitingAdmin(recommend, AT);
    case '4-aplicado':
      return portfolioApplied(
        recommend,
        AT,
        optimizerRead(PORTFOLIO_PARAMS, AT),
        'Ana',
        'operator',
        firstCycleToday(),
      );
    case '5-no-aplicado':
      // The re-read found 4 of the 6 ad sets: «6 pedidos · 4 quedaron dentro al releer».
      return portfolioFailed(recommend, AT, WORDS[language].failed, 4);
    case '6-modo':
      return autopilot;
    case '7-auto-admin':
      return waitingAdmin(autopilot, AT);
    case '8-auto-activo':
      return portfolioApplied(
        autopilot,
        AT,
        optimizerRead(autopilotParams(), AT),
        'Ana',
        'admin',
        firstCycleToday(),
      );
    default:
      return recommend;
  }
}

const paramsOf = (plan: Execution) => plan.steps[0]?.params as OptimizerPortfolioParams;

/** The executions routes, answered in the page from the plan's own state. */
function installStandInBackend(first: Execution, admin: boolean) {
  const plans = new Map<string, Execution>([[first.id, first]]);
  const real = window.fetch.bind(window);
  const reply = (execution: Execution) =>
    new Response(
      JSON.stringify({
        execution,
        events: [],
        access: { canApprove: true, canPropose: true, canApproveAdmin: admin },
      }),
      { headers: { 'content-type': 'application/json' } },
    );
  const keep = (execution: Execution) => {
    plans.set(execution.id, execution);
    return reply(execution);
  };
  const standIn = async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const href = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    const url = new URL(href, window.location.href);
    const route = url.pathname.match(/^\/api\/live\/execute\/executions(?:\/([^/]+))?(\/.*)?$/);
    if (!route) return real(input, init);
    const method = (init?.method ?? 'GET').toUpperCase();
    const body = init?.body ? JSON.parse(String(init.body)) : {};
    const [, id, rest = ''] = route;
    if (!id && method === 'POST') {
      // PC2: the same data filed again as a new card, still to approve.
      const proposal = body.proposal as ExecutionProposal;
      const params = proposal.steps[0]?.params as OptimizerPortfolioParams;
      return keep({
        ...planWith(params, first.language ?? 'es', REFILED_ID),
        title: proposal.title,
      });
    }
    const current = id ? plans.get(id) : undefined;
    if (!current) return real(input, init);
    const params = paramsOf(current);
    if (rest === '' && method === 'PATCH') {
      const patch = body as ExecutionEditRequest;
      const next = (patch.steps?.[0]?.params as OptimizerPortfolioParams | undefined) ?? params;
      return keep({
        ...planWith(next, current.language ?? 'es', current.id),
        title: patch.title ?? current.title,
      });
    }
    if (rest === '/approve' || rest.endsWith('/retry')) {
      await new Promise((resolve) => setTimeout(resolve, APPLY_MS));
      if (current.status === 'pending_approval' && params.applyMode === 'autopilot' && !admin)
        return keep(waitingAdmin(current, new Date().toISOString(), 'Tú'));
      const at = new Date().toISOString();
      return keep(portfolioApplied(current, at, optimizerRead(params, at), 'Tú', admin ? 'admin' : 'operator'));
    }
    if (rest === '/discard')
      // Set aside where it stands (to approve, or failed): the card says «Descartado».
      return keep({
        ...current,
        approval: { ...current.approval, discardedAt: new Date().toISOString() },
      });
    if (rest === '/undo')
      return keep({
        ...current,
        status: 'undone',
        steps: current.steps.map((s) => ({
          ...s,
          status: 'undone' as const,
          result: s.result && { ...s.result, undoVerified: optimizerRead(params, new Date().toISOString(), 0) },
        })),
      });
    return reply(current);
  };
  window.fetch = Object.assign(standIn, { preconnect: window.fetch.preconnect }) as typeof fetch;
}

export function LivePortfolioHarness() {
  const params = useSearchParams();
  const language = params.get('lang') === 'en' ? 'en' : 'es';
  const asked = params.get('state');
  const state: State = STATES.find((one) => one === asked) ?? '1-propone';
  const access = params.get('access') ?? 'unknown';
  const words = WORDS[language];
  const autopilot = state === '6-modo' || state === '7-auto-admin' || state === '8-auto-activo';
  const closing =
    state === '3-admin' ? words.brandAdmin : autopilot ? words.autoAdmin : words.anyone;
  const { client, frame } = useMemo(() => {
    const plan = planOf(state, language);
    if (typeof window !== 'undefined') installStandInBackend(plan, access === 'admin');
    const frame: LiveExecutionPlanFrame = {
      partId: `execution:${plan.id}`,
      execution: plan,
      actions: ['approve_and_execute', 'edit', 'discard'],
      access: {
        canApprove: true,
        canPropose: true,
        ...(access === 'unknown' ? {} : { canApproveAdmin: access === 'admin' }),
      },
    };
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    return { client, frame };
  }, [state, language, access]);

  return (
    <NextIntlClientProvider locale={language} messages={{}} timeZone="America/Mexico_City">
      <ToastProvider>
        <QueryClientProvider client={client}>
          <LiveContextProvider
            value={{ brandId: EXECUTE_BRAND_ID, canvasId: null, canvasLocked: false }}
          >
            <main
              className="min-h-screen bg-[var(--live-chrome-app)] px-[14px] py-[24px] text-[var(--live-chrome-ink)] sm:px-[16px]"
              data-testid="live-portfolio-harness"
              data-state={state}
            >
              <div className="mx-auto grid w-full max-w-[700px] gap-[12px]">
                <p className="m-0 max-w-[85%] justify-self-end rounded-[14px] bg-[var(--live-chrome-accent)] px-[13px] py-[8px] text-[13.5px] text-[var(--live-chrome-on-accent)]">
                  {autopilot ? words.askAuto : words.ask}
                </p>
                <div className="grid gap-[8px] sm:max-w-[600px]">
                  <p className="m-0 flex items-center gap-[5px] text-[12.5px] font-semibold text-[var(--live-chrome-accent-ink)] [&_svg]:size-[13px]">
                    <Sparkles aria-hidden="true" />
                    Jaina
                  </p>
                  <p className="m-0 text-[14px] leading-[1.5] font-semibold">{words.lead}</p>
                  <div data-testid="live-portfolio-card">
                    <ExecutionPlanCard data={frame} />
                  </div>
                  <p className="m-0 text-[14px] leading-[1.5]">{closing}</p>
                </div>
              </div>
            </main>
          </LiveContextProvider>
        </QueryClientProvider>
      </ToastProvider>
    </NextIntlClientProvider>
  );
}
