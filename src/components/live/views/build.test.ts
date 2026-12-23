import { describe, expect, it } from 'bun:test';
import { VIEW } from './__fixtures__/view';
import {
  annotationsByTarget,
  cellBlocks,
  deltaBetween,
  drawnFormOf,
  type FormBlock,
  figuresById,
  formPayloadOf,
  spanOf,
  textSegmentsOf,
  windowLabel,
} from './build';

const figures = figuresById(VIEW);
const block = (id: string) => VIEW.blocks.find((candidate) => candidate.id === id) as FormBlock;

describe('the grid', () => {
  it('an annotation takes no cell when its target is in the view', () => {
    expect(cellBlocks(VIEW).map((b) => b.id)).toEqual(['k', 'line', 'rank', 'cmp', 'tbl', 'txt']);
    const orphan = { ...VIEW, blocks: VIEW.blocks.filter((b) => b.id !== 'line') };
    expect(cellBlocks(orphan).map((b) => b.id)).toContain('peak');
    expect([...annotationsByTarget(VIEW).keys()]).toEqual(['line']);
  });

  it('a span never exceeds the grid', () => {
    expect(spanOf({ span: 3 }, 2)).toBe(2);
    expect(spanOf({}, 3)).toBe(1);
  });
});

describe('form payloads', () => {
  it('a timeseries carries its days and the annotation as a marked point on its series', () => {
    const payload = formPayloadOf(block('line'), figures, annotationsByTarget(VIEW).get('line'));
    expect(payload?.archetype).toBe('timeseries');
    if (payload?.archetype !== 'timeseries') return;
    expect(payload.data.granularity).toBe('day');
    expect(payload.data.currency).toBe('MXN');
    expect(payload.data.series[0]?.points.map((p) => p.value)).toEqual([
      1800, 2100, 3900, 2000, 2650,
    ]);
    expect(payload.data.anomalies).toEqual([
      {
        t: '2026-12-04',
        value: 3900,
        direction: 'up',
        severity: 'medium',
        reason: { es: 'Budget raised on the promo', en: 'Budget raised on the promo' },
        series: 's0',
        good: null,
      },
    ]);
  });

  it('a ranking leads with the largest unless asked ascending', () => {
    const desc = formPayloadOf(block('rank'), figures);
    expect(desc?.archetype === 'ranked_list' && desc.data.items.map((i) => i.label)).toEqual([
      'Campaign A',
      'Campaign B',
      'Campaign C',
    ]);
    const asc = formPayloadOf({ ...block('rank'), order: 'asc' }, figures);
    expect(asc?.archetype === 'ranked_list' && asc.data.items[0]?.label).toBe('Campaign C');
  });

  it('a breakdown shares out its whole; a funnel reads conversion from the stage before', () => {
    const parts = formPayloadOf({ ...block('rank'), form: 'breakdown', whole: 'spend' }, figures);
    expect(parts?.archetype === 'breakdown' && parts.data.slices.map((s) => s.share)).toEqual([
      2250 / 12450,
      6000 / 12450,
      4200 / 12450,
    ]);
    const funnel = formPayloadOf({ ...block('rank'), form: 'funnel' }, figures);
    expect(funnel?.archetype === 'funnel' && funnel.data.stages.map((s) => s.fromPrevious)).toEqual(
      [null, 6000 / 2250, 4200 / 6000],
    );
  });

  it('a block citing a figure the table does not hold draws nothing', () => {
    const broken = {
      ...block('rank'),
      series: [{ label: 'Spend', points: [{ x: 'Ghost', figure: 'nope' }] }],
    };
    expect(formPayloadOf(broken, figures)).toBeNull();
  });

  it('picks the shape and form the canvas would pick', () => {
    const drawn = drawnFormOf(block('line'), figures);
    expect(drawn?.shape?.kind).toBe('series');
    expect(drawn?.form?.kind).toBe('series');
    expect(drawnFormOf(block('rank'), figures)?.shape?.kind).toBe('items');
  });
});

describe('deltas and windows', () => {
  it('a cost going down is good, spend going up is neither', () => {
    const cpr = figures.get('cpr');
    const cprPrev = figures.get('cpr_prev');
    const spend = figures.get('spend');
    const spendPrev = figures.get('spend_prev');
    if (!cpr || !cprPrev || !spend || !spendPrev) throw new Error('fixture');
    expect(deltaBetween(cpr, cprPrev)).toEqual({
      value: -16,
      kind: 'percent',
      direction: 'down',
      good: true,
    });
    expect(deltaBetween(spend, spendPrev)?.good).toBeNull();
    expect(deltaBetween(spend, { value: 0 })).toBeNull();
  });

  it('a window reads as its days', () => {
    const spend = figures.get('spend');
    if (!spend) throw new Error('fixture');
    expect(windowLabel(spend, 'en')).toBe('Dec 2 – Dec 8');
    expect(windowLabel({ window: null }, 'en')).toBeNull();
  });
});

describe('text', () => {
  it('cuts words, emphasis and cited figures', () => {
    expect(textSegmentsOf('We spent **{{spend}}**, and *each* cost {{ cpr }}.')).toEqual([
      { kind: 'words', text: 'We spent ', emphasis: null },
      { kind: 'figure', ref: 'spend', emphasis: 'strong' },
      { kind: 'words', text: ', and ', emphasis: null },
      { kind: 'words', text: 'each', emphasis: 'em' },
      { kind: 'words', text: ' cost ', emphasis: null },
      { kind: 'figure', ref: 'cpr', emphasis: null },
      { kind: 'words', text: '.', emphasis: null },
    ]);
  });
});
