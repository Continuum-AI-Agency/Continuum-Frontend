// A ready module draws as a visual form (figure, drawing, one line) and "Ver datos" turns it over
// to the archetype's own renderer and back. Drawn through ArchetypeBody with recorded payloads,
// the way the canvas draws it.

import { afterEach, beforeAll, describe, expect, it } from 'bun:test';
import { cleanup, fireEvent, render } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import type { ReactNode } from 'react';
import { moduleOf, RECORDED } from '../archetypes/__fixtures__';
import { ArchetypeBody } from '../archetypes/ArchetypeBody';
import { preloadArchetypes } from '../archetypes/registry';
import { LiveSelectionProvider } from '../ask/LiveSelectionProvider';
import { FormsProvider } from './FormsProvider';

// Data views load by archetype (archetypes/registry.tsx): load them so a flip draws at once.
beforeAll(() => preloadArchetypes());
afterEach(cleanup);

function Provider({ locale, children }: { locale: string; children: ReactNode }) {
  return (
    <NextIntlClientProvider locale={locale} messages={{}} timeZone="UTC">
      {children}
    </NextIntlClientProvider>
  );
}

const placements = RECORDED.find(
  (entry) =>
    entry.archetype === 'ranked_list' &&
    entry.envelope.status === 'ready' &&
    entry.type === 'paid-cheapest-placements',
);

describe('VisualCard', () => {
  it('draws a ranked list as a form and flips to the data view and back', () => {
    if (!placements) throw new Error('recorded ranked list missing');
    const module = moduleOf(placements);
    const view = render(
      <Provider locale="es">
        <ArchetypeBody module={module} />
      </Provider>,
    );
    const card = view.container.querySelector('[data-live-form]');
    expect(card).not.toBeNull();
    expect(card?.getAttribute('data-live-form-view')).toBe('chart');
    expect(view.getByTestId('live-form-take').textContent?.length).toBeGreaterThan(0);
    expect(view.container.querySelector('[data-archetype="ranked_list"]')).toBeNull();

    fireEvent.click(view.getByTestId('live-form-flip'));
    expect(card?.getAttribute('data-live-form-view')).toBe('data');
    expect(view.container.querySelector('[data-archetype="ranked_list"]')).not.toBeNull();
    expect(view.getByTestId('live-form-flip').textContent).toBe('Ver gráfico');

    fireEvent.click(view.getByTestId('live-form-flip'));
    expect(card?.getAttribute('data-live-form-view')).toBe('chart');
  });

  it('says "View data" in English', () => {
    if (!placements) throw new Error('recorded ranked list missing');
    const view = render(
      <Provider locale="en">
        <ArchetypeBody module={moduleOf(placements)} />
      </Provider>,
    );
    expect(view.getByTestId('live-form-flip').textContent).toBe('View data');
  });

  it('keeps prose on its own renderer', () => {
    const narrative = RECORDED.find(
      (entry) => entry.archetype === 'narrative' && entry.envelope.status === 'ready',
    );
    if (!narrative) throw new Error('recorded narrative missing');
    const view = render(
      <Provider locale="es">
        <ArchetypeBody module={moduleOf(narrative)} />
      </Provider>,
    );
    expect(view.container.querySelector('[data-live-form]')).toBeNull();
    expect(view.container.querySelector('[data-archetype="narrative"]')).not.toBeNull();
  });

  it('draws two rankings on one canvas two different ways', () => {
    const lists = RECORDED.filter(
      (entry) => entry.archetype === 'ranked_list' && entry.envelope.status === 'ready',
    ).map((entry) => moduleOf(entry));
    const view = render(
      <Provider locale="es">
        <FormsProvider modules={lists}>
          {lists.map((module) => (
            <ArchetypeBody key={module.id} module={module} />
          ))}
        </FormsProvider>
      </Provider>,
    );
    const forms = [...view.container.querySelectorAll('[data-live-form]')].map((node) =>
      node.getAttribute('data-live-form'),
    );
    expect(forms.length).toBeGreaterThanOrEqual(2);
    expect(new Set(forms).size).toBe(forms.length);
  });

  it('points at a drawn item the way the data view points at a row', () => {
    if (!placements) throw new Error('recorded ranked list missing');
    const view = render(
      <Provider locale="es">
        <LiveSelectionProvider locale="es">
          <ArchetypeBody module={moduleOf(placements)} />
        </LiveSelectionProvider>
      </Provider>,
    );
    const mark = view.container.querySelector<HTMLElement>('[data-live-form] [data-live-select]');
    expect(mark).not.toBeNull();
    expect(mark?.getAttribute('data-live-select')).toBe('row');
    fireEvent.click(mark as HTMLElement);
    expect(view.getByTestId('live-ask-field')).toBeTruthy();
    expect(view.container.querySelector('[data-live-form] [data-live-selected]')).not.toBeNull();
  });
});
