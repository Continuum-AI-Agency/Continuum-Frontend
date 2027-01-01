'use client';

// The Ejecutar card as the Live chat draws it (ExecutionPlanCard, the real component, its real
// buttons and copy), on invented data in the brand's language. Stand-in: the Backend. The
// executions routes are answered in the page: "Aplicar en Meta" answers after a pause with the
// change applied and read back, "Deshacer" with it undone and read back; nothing leaves the browser.
//
//   ?lang=es|en            the brand's language (the card's words follow it)
//   ?unread=apply,undo     Meta takes the write but nothing reads it back: «Enviado · sin
//                          confirmar» / «Deshacer enviado · sin confirmar» (QE-02)
//   ?server=old            a server without «Por qué:» and the ad account name (P3 a): the card
//                          keeps «Impacto esperado» and names the object alone

import {
  type Execution,
  type ExecutionStep,
  type LiveExecutionPlanFrame,
  liveExecutionsHttpPath,
} from '@continuum/contracts';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useSearchParams } from 'next/navigation';
import { NextIntlClientProvider } from 'next-intl';
import { useMemo } from 'react';
import { EXECUTE_BRAND_ID, execution, step } from '@/components/live/execute/__fixtures__/executions';
import { ExecutionPlanCard } from '@/components/live/execute/ExecutionPlanCard';
import { LiveContextProvider } from '@/components/live/shell/LiveContext';
import { ToastProvider } from '@/components/ui/ToastProvider';
import '@/components/live/tokens.generated.css';

const APPLY_MS = 2_400;
// Fixed ids: the server's render and the browser's must draw the same card.
const PLAN_ID = '00000000-0000-4000-8000-00000000a501';
const STEP_ID = '00000000-0000-4000-8000-00000000a502';
const UNDO_MS = 1_600;

const WORDS = {
  es: {
    ask: '¿Podemos subir el presupuesto de prospección a $500 por día?',
    answer: 'Sí: la campaña de prospección viene con el mejor costo por resultado de la cuenta.',
    title: 'Subir el presupuesto de prospección a $500 por día',
    summary: 'Un paso, en la campaña de prospección.',
    stepTitle: 'Subir el presupuesto diario',
    impact: '+12 resultados por semana',
    why: 'es la que mejor convierte esta semana.',
    account: 'Cuenta de prueba',
  },
  en: {
    ask: 'Can we raise the prospecting budget to $500 a day?',
    answer: 'Yes: the prospecting campaign has the best cost per result in the account.',
    title: 'Raise the prospecting budget to $500 a day',
    summary: 'One step, on the prospecting campaign.',
    stepTitle: 'Raise the daily budget',
    impact: '+12 results a week',
    why: 'it converts best this week.',
    account: 'Test account',
  },
} as const;

function planOf(language: 'es' | 'en', oldServer: boolean): Execution {
  const words = WORDS[language];
  // P3 a: the server says why and names the ad account; an older one sends neither.
  const account = oldServer ? {} : { accountName: words.account };
  return execution({
    id: PLAN_ID,
    title: words.title,
    summary: words.summary,
    ...(oldServer ? {} : { why: words.why }),
    language,
    steps: [
      step({
        id: STEP_ID,
        title: words.stepTitle,
        changeClass: 'reversible',
        undo: { available: true, reason: null },
        diff: {
          // As the Backend sends it: Meta's own field and minor units, with the account currency.
          target: {
            platform: 'meta',
            level: 'campaign',
            id: 'c-1',
            name: 'DEMO_PROSPECTING',
            currency: 'USD',
            ...account,
          },
          rows: [{ field: 'daily_budget', label: 'daily_budget', before: 40000, after: 50000 }],
        },
      }),
    ],
    expectedImpact: { text: words.impact, metric: 'results', better: 'up' },
  });
}

const at = () => new Date().toISOString();

/** Nothing read the platform back: the platform only took the write. */
const sentOnly = () => ({ at: at(), method: 'receipt' as const, matched: false, rows: [] });

function appliedOf(plan: Execution, read: boolean): Execution {
  const field = plan.steps[0]?.diff.rows[0]?.label ?? 'daily_budget';
  return {
    ...plan,
    status: 'done',
    steps: plan.steps.map(
      (s): ExecutionStep => ({
        ...s,
        status: 'done',
        attempts: 1,
        result: {
          summary: 'Applied.',
          platformRef: 'c-1',
          at: at(),
          verified: read
            ? {
                at: at(),
                method: 'platform_read',
                matched: true,
                rows: [{ field: 'daily_budget', label: field, expected: 50000, actual: 50000 }],
              }
            : sentOnly(),
        },
        finishedAt: at(),
      }),
    ),
  };
}

function undoneOf(applied: Execution, read: boolean): Execution {
  const field = applied.steps[0]?.diff.rows[0]?.label ?? 'daily_budget';
  return {
    ...applied,
    status: 'undone',
    steps: applied.steps.map(
      (s): ExecutionStep => ({
        ...s,
        status: 'undone',
        result: s.result && {
          ...s.result,
          undoVerified: read
            ? {
                at: at(),
                method: 'platform_read',
                matched: true,
                rows: [{ field: 'daily_budget', label: field, expected: 40000, actual: 40000 }],
              }
            : sentOnly(),
        },
      }),
    ),
  };
}

/** The executions routes, answered in the page from the plan's own state. */
function installStandInBackend(plan: Execution, unread: ReadonlySet<string>) {
  let current = plan;
  const approve = liveExecutionsHttpPath('approve', plan.id);
  const undo = liveExecutionsHttpPath('undo', plan.id);
  const one = liveExecutionsHttpPath('one', plan.id);
  const real = window.fetch.bind(window);
  const answer = (body: unknown) =>
    new Response(JSON.stringify(body), { headers: { 'content-type': 'application/json' } });
  const reply = () =>
    answer({ execution: current, events: [], access: { canApprove: true, canPropose: true } });
  const standIn = async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const href = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    const url = new URL(href, window.location.href);
    if (url.pathname === approve) {
      await new Promise((resolve) => setTimeout(resolve, APPLY_MS));
      current = appliedOf(current, !unread.has('apply'));
      return reply();
    }
    if (url.pathname === undo) {
      await new Promise((resolve) => setTimeout(resolve, UNDO_MS));
      current = undoneOf(current, !unread.has('undo'));
      return reply();
    }
    if (url.pathname === one) return reply();
    return real(input, init);
  };
  window.fetch = Object.assign(standIn, { preconnect: window.fetch.preconnect }) as typeof fetch;
}

export function LiveApproveHarness() {
  const params = useSearchParams();
  const language = params.get('lang') === 'en' ? 'en' : 'es';
  const unread = params.get('unread') ?? '';
  const oldServer = params.get('server') === 'old';
  const words = WORDS[language];
  const { client, frame } = useMemo(() => {
    const plan = planOf(language, oldServer);
    if (typeof window !== 'undefined') installStandInBackend(plan, new Set(unread.split(',')));
    const frame: LiveExecutionPlanFrame = {
      partId: `execution:${plan.id}`,
      execution: plan,
      actions: ['approve_and_execute', 'edit', 'discard'],
      access: { canApprove: true, canPropose: true, canApproveAdmin: false },
    };
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    return { client, frame };
  }, [language, unread, oldServer]);

  return (
    <NextIntlClientProvider locale={language} messages={{}} timeZone="UTC">
      <ToastProvider>
        <QueryClientProvider client={client}>
          <LiveContextProvider
            value={{ brandId: EXECUTE_BRAND_ID, canvasId: null, canvasLocked: false }}
          >
            <main
              className="min-h-screen bg-[var(--live-chrome-side)] p-[16px]"
              data-testid="live-approve-harness"
            >
              <div className="mx-auto grid w-full max-w-[440px] gap-[10px]">
                <p className="m-0 justify-self-end rounded-[10px] bg-[var(--live-chrome-accent)] px-[10px] py-[7px] text-[12.5px] text-white">
                  {words.ask}
                </p>
                <p className="m-0 text-[12.5px] text-[var(--live-chrome-ink)]">{words.answer}</p>
                <ExecutionPlanCard data={frame} />
              </div>
            </main>
          </LiveContextProvider>
        </QueryClientProvider>
      </ToastProvider>
    </NextIntlClientProvider>
  );
}
