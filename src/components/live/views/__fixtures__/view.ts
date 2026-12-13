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
