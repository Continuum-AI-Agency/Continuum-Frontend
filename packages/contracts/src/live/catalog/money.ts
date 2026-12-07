// Continuum Live catalog — V2 lane M (money): F17 the money flow (Sankey), F18 the scenario
// knobs, F19 alerts drawn on the chart.
//
// Mappers: Continuum-Backend/App/live/money/mappers.ts (one per `type`, same read as the source
// names). Routes: Continuum-Backend/App/live/money/routes.ts.
//
//   paid-money-flow   the Optimizer's latest cycle as money moving between ad sets: who gave,
//                     who received, how much, and the cycle's own reason for each move
//                     (optimizer_query performance → latest_items).
//   paid-scenario     per-portfolio linear response of cost per result to daily spend, fitted on
//                     the last 28 days of the Optimizer's own cpa_series (scenario.ts). Applying a
//                     scenario files one budget proposal per moved portfolio in the inbox (the
//                     executable `paid-portfolio-settings` preview), never a direct write.
//   paid-cost-watch   the portfolio's cost per result over time with the brand's Watchman paid
//                     rules drawn as threshold lines (eventMarks) and each fired alert as a mark;
//                     a threshold line is dragged to move the rule.

import type { LiveCatalogEntry } from '../catalog';
import type { LiveSource } from '../envelope';

const PLUS = { plan: 'performance_plus' } as const;
const PERF_MCP: LiveSource = { surface: 'mcp', tool: 'optimizer_query', action: 'performance' };
const CPA_MCP: LiveSource = { surface: 'mcp', tool: 'optimizer_query', action: 'cpa_series' };

export const LIVE_MONEY_FLOW_TYPE = 'paid-money-flow';
export const LIVE_SCENARIO_TYPE = 'paid-scenario';
export const LIVE_COST_WATCH_TYPE = 'paid-cost-watch';

export const LIVE_MONEY_CATALOG: readonly LiveCatalogEntry[] = [
  {
    type: LIVE_MONEY_FLOW_TYPE,
    product: 'performance',
    archetype: 'sankey',
    title: { es: 'Flujo del presupuesto', en: 'Budget flow' },
    question: {
      es: '¿A dónde movió el dinero el Optimizer en el último ciclo, y por qué?',
      en: 'Where did the Optimizer move the money in its last cycle, and why?',
    },
    size: 'L',
    kind: 'read',
    source: PERF_MCP,
    params: ['portfolioId'],
    requires: PLUS,
  },
  {
    type: LIVE_SCENARIO_TYPE,
    product: 'performance',
    archetype: 'scenario',
    title: { es: 'Escenario de presupuesto', en: 'Budget scenario' },
    question: {
      es: '¿Qué pasa con el costo por resultado y los resultados si muevo el presupuesto?',
      en: 'What happens to cost per result and results if I move the budget?',
    },
    size: 'L',
    kind: 'read',
    source: CPA_MCP,
    params: ['portfolioId', 'windowDays', 'metric'],
    requires: PLUS,
  },
  {
    type: LIVE_COST_WATCH_TYPE,
    product: 'performance',
    archetype: 'timeseries',
    title: { es: 'Costo por resultado y alertas', en: 'Cost per result and alerts' },
    question: {
      es: '¿Cómo va el costo por resultado contra mis alertas de Watchman?',
      en: 'How is cost per result tracking against my Watchman alerts?',
    },
    size: 'M',
    kind: 'read',
    source: CPA_MCP,
    params: ['portfolioId'],
    requires: PLUS,
  },
];
