// Invented «Armar portafolio» plans for the render tests and the dev harness (/live-portfolio): a
// demo gym's prospecting ad sets, as the Backend files them (optimizerPortfolio.ts: the rows the
// card reads, the Optimizer as the target, no credits). Nothing here is a real client, id or figure.

import type {
  Execution,
  ExecutionStep,
  ExecutionVerification,
  OptimizerPortfolioParams,
} from '@continuum/contracts';
import { execution, step } from './executions';

export const PORTFOLIO_NAME = 'Prospección · Clases de prueba';

export const PORTFOLIO_PARAMS: OptimizerPortfolioParams = {
  kind: 'optimizer_portfolio',
  adAccountId: 'act_100200300',
  name: PORTFOLIO_NAME,
  objective: 'lead',
  applyMode: 'recommend',
  dailyTotal: 1650,
  adsets: [
    { id: '120000000000000001', name: 'Mujeres 25–40 · Intereses fitness', spend7d: 9800, costPerResult7d: 128, dailyBudget: 380 },
    { id: '120000000000000002', name: 'Lookalike 3% · Clientas', spend7d: 8900, costPerResult7d: 136, dailyBudget: 340 },
    { id: '120000000000000003', name: 'Hombres 25–45 · Cerca del estudio', spend7d: 7200, costPerResult7d: 151, dailyBudget: 280 },
    { id: '120000000000000004', name: 'Advantage+ · Audiencia amplia', spend7d: 6400, costPerResult7d: 149, dailyBudget: 250 },
    { id: '120000000000000005', name: 'Reels · Intereses yoga', spend7d: 5100, costPerResult7d: 162, dailyBudget: 200 },
    { id: '120000000000000006', name: 'Estudiantes 18–24', spend7d: 3900, costPerResult7d: 187, dailyBudget: 200 },
  ],
  leftOut: [
    { name: 'Remarketing 30 días', reason: 'in_portfolio', portfolio: 'Remarketing · CPA' },
    { name: 'Prospección Advantage', reason: 'campaign_budget' },
  ],
};

/** Autopilot's limits as Jaina files them: the brand's raise limit a cycle, today's total a day. */
export const AUTOPILOT_LIMITS = {
  maxChangePct: 0.3,
  maxDailyApply: 1650,
  maxChangeSource: 'brand_raise_limit' as const,
};

/** A card to recommend as Jaina files it now: it carries the brand's limits, unarmed. */
export const withBrandLimits = (
  params: OptimizerPortfolioParams = PORTFOLIO_PARAMS,
): OptimizerPortfolioParams => ({ ...params, autopilot: AUTOPILOT_LIMITS });

const LABELS = {
  es: { portfolio_objective: 'Objetivo', portfolio_mode: 'Modo', portfolio_daily_total: 'Total diario', portfolio_adsets: 'Conjuntos', portfolio_max_change_pct: 'Cambio máximo por ciclo', portfolio_max_daily_apply: 'Tope diario' },
  en: { portfolio_objective: 'Objective', portfolio_mode: 'Mode', portfolio_daily_total: 'Daily total', portfolio_adsets: 'Ad sets', portfolio_max_change_pct: 'Largest change per cycle', portfolio_max_daily_apply: 'Daily cap' },
} as const;

/** The step as the Backend plans it: its rows in the brand's language, the Optimizer as target. */
export function portfolioStep(
  params: OptimizerPortfolioParams = PORTFOLIO_PARAMS,
  language: 'es' | 'en' = 'es',
  init: Partial<ExecutionStep> = {},
): ExecutionStep {
  const labels = LABELS[language];
  const row = (field: keyof typeof labels, after: string | number) => ({
    field,
    label: labels[field],
    before: null,
    after,
  });
  return step({
    title: language === 'es' ? `Crear el portafolio «${params.name}»` : `Create the portfolio “${params.name}”`,
    kind: 'optimizer_portfolio',
    params,
    credits: 0,
    changeClass: params.applyMode === 'autopilot' ? 'needs_admin' : 'reversible',
    undo: { available: true, reason: null },
    diff: {
      target: {
        platform: 'optimizer',
        level: 'portfolio',
        id: params.adAccountId,
        name: params.name,
        currency: 'MXN',
        accountName: language === 'es' ? 'Cuenta principal' : 'Main account',
      },
      rows: [
        row('portfolio_objective', params.objective),
        row('portfolio_mode', params.applyMode),
        row('portfolio_daily_total', params.dailyTotal),
        row('portfolio_adsets', params.adsets.length),
        ...(params.autopilot
          ? [
              row('portfolio_max_change_pct', params.autopilot.maxChangePct),
              row('portfolio_max_daily_apply', params.autopilot.maxDailyApply),
            ]
          : []),
      ],
    },
    ...init,
  });
}

/** A portfolio plan to approve, as Jaina files it. */
export function portfolioPlan(
  options: {
    params?: OptimizerPortfolioParams;
    language?: 'es' | 'en';
    id?: string;
    stepId?: string;
  } = {},
): Execution {
  const params = options.params ?? PORTFOLIO_PARAMS;
  const language = options.language ?? 'es';
  const planned = portfolioStep(params, language, options.stepId ? { id: options.stepId } : {});
  return execution({
    ...(options.id ? { id: options.id } : {}),
    title: planned.title,
    language,
    why:
      language === 'es'
        ? '6 conjuntos de Meta que buscan leads gastaron $41,300 MXN en 7 días; el Optimizador propondrá cómo repartir $1,650 MXN diarios entre ellos según su costo por resultado.'
        : '6 ad sets in Meta that buy leads spent $41,300 MXN in 7 days; the Optimizer will propose how to share $1,650 MXN a day among them by their cost per result.',
    steps: [planned],
    credits: {
      perStep: [{ stepId: planned.id, kind: 'optimizer_portfolio', credits: 0 }],
      total: 0,
      balance: 1200,
      billingLive: true,
      unmetered: false,
      affordable: true,
      charged: 0,
    },
  });
}

export const autopilotParams = (
  params: OptimizerPortfolioParams = PORTFOLIO_PARAMS,
): OptimizerPortfolioParams => ({ ...params, applyMode: 'autopilot', autopilot: AUTOPILOT_LIMITS });

/** The Optimizer read again after the step: the portfolio held `held` of its ad sets. */
export function optimizerRead(
  params: OptimizerPortfolioParams,
  at: string,
  held = params.adsets.length,
): ExecutionVerification {
  return {
    at,
    method: 'optimizer_read',
    matched: held === params.adsets.length,
    rows: [
      { field: 'portfolio_name', label: 'Nombre', expected: params.name, actual: params.name },
      { field: 'portfolio_mode', label: 'Modo', expected: params.applyMode, actual: params.applyMode },
      { field: 'portfolio_adsets', label: 'Conjuntos', expected: params.adsets.length, actual: held },
    ],
  };
}

const approvedBy = (name: string, role: 'operator' | 'admin', at: string) => ({
  rule: 'any_member' as const,
  reasons: [],
  approvedBy: '00000000-0000-4000-8000-00000000e002',
  approvedByName: name,
  approvedByRole: role,
  approvedAt: at,
  note: null,
  exceptionNote: null,
});

/** Approved by a member, waiting for an admin (the brand's rule, or autopilot). */
export function waitingAdmin(plan: Execution, at: string, name = 'Diego'): Execution {
  return {
    ...plan,
    status: 'scheduled',
    approval: { ...approvedBy(name, 'operator', at), waitingFor: 'admin', withdrawable: true },
  };
}

/**
 * Created and read back (or only created, `read` null). `nextCycleAt` is the Optimizer's first
 * cycle read back with it (enrolling seeds it to now): a few seconds after `at` unless given.
 */
export function portfolioApplied(
  plan: Execution,
  at: string,
  read: ExecutionVerification | null,
  name = 'Ana',
  role: 'operator' | 'admin' = 'operator',
  nextCycleAt: string | null = new Date(new Date(at).getTime() + 5_000).toISOString(),
): Execution {
  return {
    ...plan,
    status: 'done',
    approval: approvedBy(name, role, at),
    steps: plan.steps.map((s) => ({
      ...s,
      status: 'done',
      attempts: 1,
      result: { summary: 'Creado.', platformRef: 'portfolio-1', at, verified: read, nextCycleAt },
      finishedAt: at,
    })),
  };
}

/**
 * The run failed: the step carries the Backend's reason in both languages and, when the re-read
 * found fewer ad sets (`held` of them), that re-read.
 */
export function portfolioFailed(
  plan: Execution,
  at: string,
  reason: { es: string; en: string },
  held?: number,
): Execution {
  return {
    ...plan,
    status: 'failed',
    approval: approvedBy('Ana', 'operator', at),
    steps: plan.steps.map((s) => ({
      ...s,
      status: 'failed',
      attempts: 1,
      error: {
        code: 'not_confirmed',
        message: reason.en,
        at,
        reason,
        ...(held === undefined
          ? {}
          : { verified: optimizerRead(s.params as OptimizerPortfolioParams, at, held) }),
      },
      finishedAt: at,
    })),
  };
}
