// The traffic light: items against their mean, a tone from the payload winning, drawn as tiles.

import { afterEach, describe, expect, it } from 'bun:test';
import type { LiveFigure, LiveTone } from '@continuum/contracts';
import { cleanup, render } from '@testing-library/react';
import { type ItemsShape, metricOf, type VisualItem } from '../shape';
import { STATUS_FORMS } from './status';

afterEach(cleanup);

const light = STATUS_FORMS.find((entry) => entry.id === 'traffic-light');
if (!light) throw new Error('traffic-light not registered');

const cost = (value: number): LiveFigure => ({
  label: 'Cost per result',
  value,
  unit: 'currency',
  currency: 'USD',
});
const reach = (value: number): LiveFigure => ({ label: 'Reach', value, unit: 'count' });

function shapeOf(figures: LiveFigure[], tones: (LiveTone | undefined)[] = []): ItemsShape {
  const items: VisualItem[] = figures.map((figure, index) => ({
    key: `k${index}`,
    label: `Group ${index + 1}`,
    value: figure.value,
    figure,
    extra: [],
    ...(tones[index] ? { tone: tones[index] } : {}),
  }));
  const first = figures[0];
  if (!first) throw new Error('empty');
  return { kind: 'items', metric: metricOf(first), items, more: 0 };
}

// mean 100: 80 is good (≤95), 100 and 108 in line, 130 bad (>110).
const COSTS = shapeOf([cost(80), cost(100), cost(108), cost(130)]);

describe('traffic-light', () => {
  it('is a status form for 3 to 12 measured items', () => {
    expect(light.family).toBe('status');
    expect(light.rank).toBe(50);
    expect(light.fits(COSTS)).toBe(true);
    expect(light.fits(shapeOf([cost(1), cost(2)]))).toBe(false);
    expect(light.fits(shapeOf(Array.from({ length: 13 }, (_, index) => cost(index + 1))))).toBe(
      false,
    );
  });

  it('reads a cost against its mean, lower being better', () => {
    expect(light.read(COSTS, 'en').take).toBe('1 doing well, 2 in line and 1 needs attention.');
    expect(light.read(COSTS, 'es').take).toBe('1 va bien, 2 en línea y 1 pide atención.');
  });

  it('reads a count the other way round', () => {
    // mean 100: 120 good (≥105), 98 in line, 82 bad (<90).
    expect(light.read(shapeOf([reach(120), reach(98), reach(82)]), 'en').take).toBe(
      '1 doing well, 1 in line and 1 needs attention.',
    );
  });

  it('lets the payload tone win over the mean', () => {
    const toned = shapeOf([cost(80), cost(100), cost(130)], ['bad', 'good', undefined]);
    const { container } = render(<light.Chart locale="en" shape={toned} size="L" />);
    const states = [...container.querySelectorAll('[data-light]')].map((tile) =>
      tile.getAttribute('data-light'),
    );
    expect(states).toEqual(['bad', 'good', 'bad']);
  });

  it('draws one tile per measured item', () => {
    const { container } = render(<light.Chart locale="es" shape={COSTS} size="L" />);
    expect(container.querySelector('[data-testid="live-form-tiles"]')).not.toBeNull();
    expect(container.querySelectorAll('[data-light]').length).toBe(4);
    expect(container.querySelectorAll('[data-light="good"]').length).toBe(1);
    expect(container.querySelectorAll('[data-light="bad"]').length).toBe(1);
  });
});
