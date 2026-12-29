// A synthetic composed view (no brand's data): a KPI against last week, a daily spend line with a
// note on its peak, a ranking, a comparison, a table and a text citing two figures.

import {
  type LiveComposedFigure,
  type LiveComposedView,
  liveComposedViewSchema,
} from '@continuum/contracts';

const source = {
  tool: 'get_key_metrics',
  argsHash: '0123456789abcdef',
  asOf: '2026-12-09T10:00:00.000Z',
};
const week = { since: '2026-12-02', until: '2026-12-08' };

const money = (id: string, label: string, value: number, entity?: string): LiveComposedFigure => ({
  id,
  label,
  value,
  unit: 'currency',
  currency: 'MXN',
  window: week,
  source,
  ...(entity ? { entity } : {}),
});

const DAYS = ['2026-12-02', '2026-12-03', '2026-12-04', '2026-12-05', '2026-12-06'];
const DAILY = [1800, 2100, 3900, 2000, 2650];

export const VIEW: LiveComposedView = liveComposedViewSchema.parse({
  version: 1,
  title: { es: 'Gasto de la semana', en: 'Spend this week' },
  question: 'How much did we spend this week?',
  columns: 2,
  figures: [
    money('spend', 'Spend', 12450),
    money('spend_prev', 'Spend', 10000),
    { ...money('cpr', 'Cost per result', 42), id: 'cpr' },
    { ...money('cpr_prev', 'Cost per result', 50), id: 'cpr_prev' },
    ...DAYS.map((day, i) => ({
      ...money(`d${i}`, 'Spend', DAILY[i] as number),
      window: { since: day, until: day },
    })),
    money('c_a', 'Spend', 6000, 'Campaign A'),
    money('c_b', 'Spend', 4200, 'Campaign B'),
    money('c_c', 'Spend', 2250, 'Campaign C'),
    { id: 'res_a', label: 'Results', value: 140, unit: 'count', window: week, source },
  ],
  blocks: [
    { id: 'k', kind: 'kpi', figure: 'spend', compareTo: 'spend_prev' },
    {
      id: 'line',
      kind: 'form',
      form: 'timeseries',
      title: 'Daily spend',
      span: 2,
      series: [{ label: 'Spend', points: DAYS.map((x, i) => ({ x, figure: `d${i}` })) }],
    },
    {
      id: 'peak',
      kind: 'annotation',
      target: 'line',
      x: '2026-12-04',
      note: 'Budget raised on the promo',
    },
    {
      id: 'rank',
      kind: 'form',
      form: 'ranked_list',
      title: 'By campaign',
      series: [
        {
          label: 'Spend',
          points: [
            { x: 'Campaign C', figure: 'c_c' },
            { x: 'Campaign A', figure: 'c_a' },
            { x: 'Campaign B', figure: 'c_b' },
          ],
        },
      ],
    },
    {
      id: 'cmp',
      kind: 'compare',
      rows: [
        { label: 'Spend', current: 'spend', previous: 'spend_prev' },
        { label: 'Cost per result', current: 'cpr', previous: 'cpr_prev' },
      ],
    },
    {
      id: 'tbl',
      kind: 'table',
      columns: ['Spend', 'Results'],
      rows: [{ label: 'Campaign A', cells: ['c_a', 'res_a'] }],
    },
    { id: 'txt', kind: 'text', body: 'We spent **{{spend}}**, and each result cost {{cpr}}.' },
  ],
});

const count = (id: string, label: string, value: number, entity?: string): LiveComposedFigure => ({
  id,
  label,
  value,
  unit: 'count',
  window: week,
  source,
  ...(entity ? { entity } : {}),
});

const HOURS = ['Morning', 'Noon', 'Evening', 'Night'];
const REACH: Array<[string, Array<number | null>]> = [
  ['Monday', [120, 340, 610, 90]],
  ['Wednesday', [180, 420, 880, null]],
  ['Friday', [90, 510, 1240, 310]],
];

/** The pieces beyond charts and tables, two of them behind tabs. Synthetic, like the one above. */
export const PIECES_VIEW: LiveComposedView = liveComposedViewSchema.parse({
  version: 1,
  title: { es: 'Cómo va el plan de diciembre', en: 'How the December plan is going' },
  question: 'How is the December plan going?',
  columns: 2,
  figures: [
    money('spent', 'Spend', 18400),
    money('budget', 'Budget', 25000),
    count('got', 'Results', 460),
    count('goal', 'Results goal', 400),
    money('to_meta', 'Spend', 12000, 'Meta'),
    money('to_google', 'Spend', 6400, 'Google'),
    money('to_a', 'Spend', 7500, 'Members'),
    money('to_b', 'Spend', 4500, 'Day passes'),
    ...REACH.flatMap(([day, cells], row) =>
      cells.flatMap((value, column) =>
        value === null ? [] : [count(`h${row}_${column}`, 'Reach', value, day)],
      ),
    ),
  ],
  blocks: [
    {
      id: 'prog',
      kind: 'progress',
      title: 'Against the plan',
      items: [
        { label: 'Budget used', figure: 'spent', goal: 'budget' },
        { label: 'Results', figure: 'got', goal: 'goal' },
      ],
    },
    {
      id: 'find',
      kind: 'findings',
      title: 'What stands out',
      items: [
        {
          label: 'Members is carrying the month',
          tone: 'good',
          figure: 'to_a',
          text: 'Most of the {{to_meta}} on Meta went here.',
        },
        { label: 'Day passes cost more each week', tone: 'bad', figure: 'to_b' },
        { label: 'Google started late', tone: 'watch' },
      ],
    },
    {
      id: 'flow',
      kind: 'flow',
      title: 'Where the money went',
      tab: 'Money',
      span: 2,
      links: [
        { from: 'Budget', to: 'Meta', figure: 'to_meta' },
        { from: 'Budget', to: 'Google', figure: 'to_google' },
        { from: 'Meta', to: 'Members', figure: 'to_a' },
        { from: 'Meta', to: 'Day passes', figure: 'to_b' },
      ],
    },
    {
      id: 'heat',
      kind: 'heat',
      title: 'When people see your posts',
      tab: 'Hours',
      span: 2,
      columns: HOURS,
      rows: REACH.map(([label, cells], row) => ({
        label,
        cells: cells.map((value, column) => (value === null ? null : `h${row}_${column}`)),
      })),
    },
    {
      id: 'steps',
      kind: 'steps',
      title: 'The plan',
      items: [
        { label: 'Review the numbers', state: 'done' },
        { label: 'Move budget to Members', state: 'current', text: 'From {{to_b}} on day passes.' },
        { label: 'Start the Google campaign', state: 'blocked', text: 'Waiting for the account.' },
        { label: 'Check the result', state: 'next' },
      ],
    },
    {
      id: 'next',
      kind: 'choices',
      title: 'What next?',
      items: [
        { label: 'See it by campaign', ask: 'Show me the plan by campaign' },
        { label: 'Compare with November', ask: 'Compare the plan with November' },
      ],
    },
  ],
});
