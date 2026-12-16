// The flow form: a sankey laid out by hand. Synthetic data only (public repo).

import { afterEach, describe, expect, it } from 'bun:test';
import type { LiveFigure, SankeyData } from '@continuum/contracts';
import { cleanup, fireEvent, render } from '@testing-library/react';
import { flowsShape, shapeOf } from '../shape';
import { ChartBoxProvider } from '../svg';
import { FLOW_FORMS, FlowChart, layoutFlows } from './flow';

afterEach(cleanup);

const usd = (value: number | null): LiveFigure => ({
  label: 'Spend',
  value,
  unit: 'currency',
  currency: 'USD',
});

const DATA: SankeyData = {
  total: { ...usd(1000), label: 'Budget' },
  highlightKey: 'a-x',
  nodes: [
    { key: 'budget', label: 'Budget', kind: 'budget' },
    { key: 'a', label: 'Channel A', kind: 'platform' },
    { key: 'b', label: 'Channel B', kind: 'platform' },
    { key: 'x', label: 'Campaign X', kind: 'campaign' },
    { key: 'y', label: 'Campaign Y', kind: 'campaign' },
    { key: 'left', label: 'Left over', kind: 'unspent' },
  ],
  flows: [
    { key: 'budget-a', from: 'budget', to: 'a', amount: usd(600) },
    { key: 'budget-b', from: 'budget', to: 'b', amount: usd(300) },
    { key: 'budget-left', from: 'budget', to: 'left', amount: usd(100) },
    { key: 'a-x', from: 'a', to: 'x', amount: usd(600), reason: 'Moved up after a cheaper week.' },
    { key: 'b-y', from: 'b', to: 'y', amount: usd(300) },
    { key: 'y-unmeasured', from: 'y', to: 'left', amount: usd(null) },
    { key: 'x-loop', from: 'x', to: 'budget', amount: usd(50) },
  ],
};

const shape = flowsShape(DATA);
if (!shape) throw new Error('the fixture draws');

describe('flow shape', () => {
  it('keeps only measured, acyclic flows', () => {
    expect(shape.links.map((link) => link.key)).toEqual([
      'budget-a',
      'budget-b',
      'budget-left',
      'a-x',
      'b-y',
    ]);
  });

  it('is null when no flow is measured', () => {
    expect(
      shapeOf('sankey', {
        nodes: DATA.nodes,
        flows: [{ key: 'z', from: 'budget', to: 'a', amount: usd(null) }],
      }),
    ).toBeNull();
  });
});

describe('layoutFlows', () => {
  const { nodes, links, columns } = layoutFlows(shape, 400, 200);
  const node = (key: string) => nodes.find((candidate) => candidate.key === key);

  it('puts a node at its longest path from a source and every sink in the last column', () => {
    expect(columns).toBe(3);
    expect(node('budget')?.column).toBe(0);
    expect(node('a')?.column).toBe(1);
    expect(node('x')?.column).toBe(2);
    expect(node('left')?.column).toBe(2);
    expect(node('x')?.source).toBe(false);
    expect(node('budget')?.source).toBe(true);
  });

  it('draws heights and band widths on one value scale', () => {
    const budget = node('budget');
    const a = node('a');
    // The fullest column (three nodes, two gaps) sets the scale: 180 units for the 1000.
    expect(budget?.height).toBeCloseTo(180, 0);
    expect((a?.height ?? 0) / (budget?.height ?? 1)).toBeCloseTo(0.6, 2);
    const band = (key: string) => links.find((link) => link.key === key)?.width ?? 0;
    expect(band('budget-a') / band('budget-b')).toBeCloseTo(2, 2);
  });

  it('stacks the bands leaving a node without overlap', () => {
    const leaving = links.filter((link) => link.from === 'budget').sort((p, q) => p.sy - q.sy);
    for (let i = 1; i < leaving.length; i += 1) {
      const previous = leaving[i - 1];
      const current = leaving[i];
      if (!previous || !current) continue;
      expect(current.sy - current.width / 2).toBeGreaterThanOrEqual(
        previous.sy + previous.width / 2 - 0.01,
      );
    }
  });
});

describe('the sankey-flow form', () => {
  const form = FLOW_FORMS.find((candidate) => candidate.id === 'sankey-flow');
  if (!form) throw new Error('registered');

  it('reads the total and the highlighted flow with its share', () => {
    const reading = form.read(shape, 'en');
    expect(reading.hero?.caption).toBe('Budget');
    expect(reading.take).toBe('Channel A → Campaign X carries $600, 60% of the total.');
    expect(form.read(shape, 'es').take).toContain('el 60% del total');
  });

  it('wants a wide, tall cell', () => {
    expect(form.prefers?.(shape)).toEqual({ minCols: 6, idealCols: 8, grows: 'both', tall: true });
  });

  it('draws one pointable band per flow, one tab stop, arrows walking them, a readout with the reason', () => {
    const { container } = render(
      <ChartBoxProvider value={{ w: 400, h: 0 }}>
        <FlowChart locale="en" shape={shape} size="L" />
      </ChartBoxProvider>,
    );
    const bands = [...container.querySelectorAll<SVGElement>('[data-sankey-link]')];
    expect(bands.length).toBe(5);
    expect(container.querySelectorAll('[data-sankey-node]').length).toBe(6);
    expect(bands.filter((band) => band.getAttribute('tabindex') === '0').length).toBe(1);
    fireEvent.focus(bands[0] as SVGElement);
    expect(container.querySelector('[data-testid="live-form-readout"]')?.textContent).toContain(
      'Budget → Channel A',
    );
    const highlighted = container.querySelector('[data-sankey-link="a-x"]');
    fireEvent.keyDown(bands[0] as SVGElement, { key: 'ArrowRight' });
    fireEvent.focus(highlighted as SVGElement);
    expect(container.querySelector('[data-testid="live-form-readout"]')?.textContent).toContain(
      'Moved up after a cheaper week.',
    );
    expect(Number(highlighted?.getAttribute('stroke-opacity'))).toBeGreaterThan(
      Number(container.querySelector('[data-sankey-link="b-y"]')?.getAttribute('stroke-opacity')),
    );
  });

  it('as a data view picture it offers no tab stop', () => {
    const { container } = render(<FlowChart decorative locale="en" shape={shape} size="L" />);
    expect(container.querySelectorAll('[tabindex]').length).toBe(0);
  });
});
