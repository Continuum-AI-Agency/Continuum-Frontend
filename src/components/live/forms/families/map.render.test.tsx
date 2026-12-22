// The map form: angles placed on two axes, sized by a third figure. Synthetic data only.

import { afterEach, describe, expect, it } from 'bun:test';
import type { BubbleMapData, LiveFigure } from '@continuum/contracts';
import { cleanup, fireEvent, render } from '@testing-library/react';
import { bubblesShape, shapeOf } from '../shape';
import { ChartBoxProvider } from '../svg';
import { BubbleChart, MAP_FORMS, niceTicks } from './map';

afterEach(cleanup);

const score = (label: string, value: number | null): LiveFigure => ({
  label,
  value,
  unit: 'score',
});
const ads = (value: number): LiveFigure => ({ label: 'Ads running', value, unit: 'count' });

const DATA: BubbleMapData = {
  x: { label: 'Rational ↔ Emotional', unit: 'score', lowLabel: 'Rational', highLabel: 'Emotional' },
  y: { label: 'Price ↔ Value', unit: 'score', lowLabel: 'Price', highLabel: 'Value' },
  sizeLabel: 'Ads running',
  quadrants: { topRight: 'Open space', bottomLeft: 'Crowded' },
  bubbles: [
    {
      key: 'own-1',
      label: 'Change',
      owner: 'own',
      x: score('x', 80),
      y: score('y', 70),
      size: ads(12),
    },
    {
      key: 'own-2',
      label: 'Low price',
      owner: 'own',
      x: score('x', 30),
      y: score('y', 20),
      size: ads(4),
    },
    {
      key: 'c-1',
      label: 'Warranty',
      owner: 'competitor',
      ownerName: 'Rival One',
      x: score('x', 40),
      y: score('y', 60),
      size: ads(20),
    },
    {
      key: 'c-2',
      label: 'Community',
      owner: 'competitor',
      x: score('x', 50),
      y: score('y', null),
      size: ads(9),
    },
  ],
};

const shape = bubblesShape(DATA);

describe('bubbles shape', () => {
  it('places measured bubbles, competitors under the brand, and never the unmeasured one', () => {
    expect(shape.placed.map((placed) => placed.bubble.key)).toEqual(['c-1', 'own-1', 'own-2']);
    expect(shape.unplaced.map((bubble) => bubble.key)).toEqual(['c-2']);
  });

  it('is no form shape with fewer than two placed bubbles', () => {
    expect(shapeOf('bubble_map', { ...DATA, bubbles: DATA.bubbles.slice(0, 1) })).toBeNull();
    expect(shapeOf('bubble_map', DATA)?.kind).toBe('bubbles');
  });
});

describe('niceTicks', () => {
  it('covers the range with round steps', () => {
    expect(niceTicks(20, 80)).toEqual([20, 40, 60, 80]);
    expect(niceTicks(0.3, 4.6)).toEqual([0, 2, 4, 6]);
  });
});

describe('the bubble-map form', () => {
  const form = MAP_FORMS.find((candidate) => candidate.id === 'bubble-map');
  if (!form) throw new Error('registered');

  it('reads how many angles are the brand own and who holds the largest', () => {
    const reading = form.read(shape, 'en');
    expect(reading.hero).toEqual({ value: '2', caption: 'own angles of 3' });
    expect(reading.take).toBe('Warranty (Rival One) has the most ads running.');
    expect(form.read(shape, 'es').hero?.caption).toBe('ángulos propios de 3');
  });

  it('draws each placed bubble by area, the corners, one tab stop and a readout', () => {
    const { container } = render(
      <ChartBoxProvider value={{ w: 420, h: 0 }}>
        <BubbleChart locale="en" shape={shape} size="L" />
      </ChartBoxProvider>,
    );
    const bubbles = [...container.querySelectorAll<SVGElement>('[data-bubble]')];
    expect(bubbles.length).toBe(3);
    const r = (key: string) =>
      Number(container.querySelector(`[data-bubble="${key}"]`)?.getAttribute('r'));
    // Area ∝ size: 20 ads against 4 is √5 times the radius.
    expect(r('c-1') / r('own-2')).toBeCloseTo(Math.sqrt(5), 1);
    expect(container.querySelector('[data-quadrant="topRight"]')?.textContent).toBe('Open space');
    expect(container.querySelector('[data-quadrant="topLeft"]')).toBeNull();
    expect(bubbles.filter((bubble) => bubble.getAttribute('tabindex') === '0').length).toBe(1);
    fireEvent.focus(bubbles[0] as SVGElement);
    const readout = container.querySelector('[data-testid="live-form-readout"]')?.textContent ?? '';
    expect(readout).toContain('Warranty');
    expect(readout).toContain('Rival One');
    // Higher on the value axis is drawn higher up.
    const cy = (key: string) =>
      Number(container.querySelector(`[data-bubble="${key}"]`)?.getAttribute('cy'));
    expect(cy('own-1')).toBeLessThan(cy('own-2'));
  });

  it('as a data view picture it offers no tab stop', () => {
    const { container } = render(<BubbleChart decorative locale="en" shape={shape} size="L" />);
    expect(container.querySelectorAll('[tabindex]').length).toBe(0);
  });
});
