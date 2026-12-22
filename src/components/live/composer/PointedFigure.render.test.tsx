// The figure beside an answer about a module: the module's own drawing from the canvas the page
// holds, the pointed-at marks lit and the rest dimmed, nothing when the module cannot be drawn.

import { afterEach, describe, expect, it } from 'bun:test';
import type { LiveSelection } from '@continuum/contracts';
import { cleanup, fireEvent, render } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { moduleOf, RECORDED } from '../archetypes/__fixtures__';
import { PointedFigure, pointedDrawing, pointedKeys } from './PointedFigure';

afterEach(cleanup);

const ranked = RECORDED.find(
  (entry) =>
    entry.archetype === 'ranked_list' &&
    entry.envelope.status === 'ready' &&
    entry.type === 'paid-cheapest-placements',
);
const notReady = RECORDED.find((entry) => entry.envelope.status !== 'ready');

function selectionOf(
  module: ReturnType<typeof moduleOf>,
  elements: LiveSelection['elements'],
): LiveSelection {
  return {
    brandId: module.brandId,
    moduleId: module.id,
    type: module.type,
    title: module.title,
    params: module.params,
    elements,
    question: 'Explain this point',
    surface: 'web',
  };
}

function draw(selection: LiveSelection, canvases: Parameters<typeof pointedDrawing>[1]) {
  return render(
    <NextIntlClientProvider locale="es" messages={{}} timeZone="UTC">
      <PointedFigure canvases={canvases} onShowModule={() => undefined} selection={selection} />
    </NextIntlClientProvider>,
  );
}

describe('pointedKeys', () => {
  it('keys the pointed marks and ignores a whole-module question', () => {
    expect([
      ...pointedKeys({
        elements: [
          { kind: 'row', label: 'Feed', key: 'feed' },
          { kind: 'segment', label: 'Stories' },
          { kind: 'module', label: 'Card' },
        ],
      }),
    ]).toEqual(['feed', 'Stories']);
  });
});

describe('pointedDrawing', () => {
  it('finds the module on the first canvas that holds it, and not when it was removed', () => {
    if (!ranked) throw new Error('recorded ranked list missing');
    const module = moduleOf(ranked);
    expect(pointedDrawing(module.id, [[], [module]])?.module.id).toBe(module.id);
    expect(pointedDrawing(module.id, [[{ ...module, state: 'removed' }]])).toBeNull();
    expect(pointedDrawing(module.id, [[]])).toBeNull();
  });
});

describe('PointedFigure', () => {
  it("draws the module's form small, with its title, and lights only the pointed mark", () => {
    if (!ranked) throw new Error('recorded ranked list missing');
    const module = moduleOf(ranked);
    const probe = draw(selectionOf(module, [{ kind: 'module', label: module.title }]), [[module]]);
    const marks = [...probe.container.querySelectorAll('[data-form-item]')];
    expect(marks.length).toBeGreaterThan(1);
    const key = marks[0]?.getAttribute('data-form-item') as string;
    cleanup();

    let shown = '';
    const view = render(
      <NextIntlClientProvider locale="es" messages={{}} timeZone="UTC">
        <PointedFigure
          canvases={[[module]]}
          onShowModule={(id) => {
            shown = id;
          }}
          selection={selectionOf(module, [{ kind: 'row', label: key, key }])}
        />
      </NextIntlClientProvider>,
    );
    const figure = view.getByTestId('live-chat-pointed-figure');
    expect(figure.getAttribute('data-module-id')).toBe(module.id);
    expect(figure.getAttribute('data-live-form')).toBeTruthy();
    const lit = [...view.container.querySelectorAll('[data-form-item]')];
    expect(lit.filter((mark) => mark.getAttribute('data-pointed') === 'true').length).toBe(
      lit.filter((mark) => mark.getAttribute('data-form-item') === key).length,
    );
    expect(lit.some((mark) => mark.getAttribute('data-pointed') === 'false')).toBe(true);

    fireEvent.click(view.getByTestId('live-chat-pointed-show'));
    expect(shown).toBe(module.id);
  });

  it('dims nothing for a whole-module question', () => {
    if (!ranked) throw new Error('recorded ranked list missing');
    const module = moduleOf(ranked);
    const view = draw(selectionOf(module, [{ kind: 'module', label: module.title }]), [[module]]);
    expect(view.container.querySelector('[data-pointed]')).toBeNull();
  });

  it('shows nothing for a module that is not on the canvas or not ready', () => {
    if (!ranked || !notReady) throw new Error('recorded fixtures missing');
    const module = moduleOf(ranked);
    expect(
      draw(selectionOf(module, [{ kind: 'module', label: 'x' }]), [[]]).container.innerHTML,
    ).toBe('');
    cleanup();
    const waiting = moduleOf(notReady);
    expect(
      draw(selectionOf(waiting, [{ kind: 'module', label: 'x' }]), [[waiting]]).container
        .innerHTML,
    ).toBe('');
  });
});
