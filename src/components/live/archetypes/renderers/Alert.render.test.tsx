// An alert draws what it carries (QA 2026-12-31, QE-23): the picture of what it is about beside its
// headline, the figures that tell the case, and each case it lists with its own picture, words and
// button, as Ahora's approved places draw the tiring ad and a competitor's new ads. A picture link
// the platform let expire shows the placeholder, never a broken image. Invented rows and text-free
// data-URI images.

import { afterEach, describe, expect, it } from 'bun:test';
import type { AlertData, LiveModule } from '@continuum/contracts';
import { cleanup, fireEvent, render, within } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { ArchetypeActionsProvider } from '../actions';
import type { ArchetypeSize } from '../types';
import { AlertView } from './Alert';

afterEach(cleanup);

const picture = (hue: number) =>
  `data:image/svg+xml,${encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" width="8" height="8"><rect width="8" height="8" fill="hsl(${hue} 60% 60%)"/></svg>`,
  )}`;

const EXPIRED = 'https://scontent.example.fbcdn.net/v/t1/1.jpg?oe=5F5E1000&oh=x';

const MODULE = {
  id: '00000000-0000-4000-8000-0000000000a1',
  archetype: 'alert',
} as LiveModule;

const TIRING: AlertData = {
  severity: 'warning',
  headline: '1 anuncio en caída sigue gastando',
  body: 'Frecuencia alta y costo por clase más alto en 7 días.',
  observed: { label: 'Inversión en Video A', value: 6240, unit: 'currency', currency: 'MXN' },
  entity: { level: 'ad', id: 'ad-1', name: 'Video A', platform: 'meta' },
  thumbnailUrl: picture(150),
  figures: [
    { label: 'Frecuencia', value: 4.6, unit: 'count', note: 'veces por persona' },
    { label: 'Costo por clase de prueba', value: 214, unit: 'currency', currency: 'MXN' },
    { label: 'Activo', value: 24, unit: 'days' },
  ],
  actions: [{ label: 'Cambiar el creativo', kind: 'execute', value: 'swap-ad-creative' }],
};

const NEW_ADS: AlertData = {
  severity: 'info',
  headline: '2 competidores lanzaron 3 anuncios nuevos en los últimos 7 días',
  observed: { label: 'Anuncios nuevos', value: 3, unit: 'count' },
  items: [
    {
      id: 'c1',
      title: 'Competidor Uno',
      when: '29 dic',
      body: 'Tu primera clase gratis esta semana',
      tone: 'neutral',
      thumbnailUrl: picture(30),
      action: { label: 'Ver anuncio', kind: 'href', value: 'https://ads.example/c1' },
    },
    { id: 'c2', title: 'Competidor Dos', body: 'Nuevo horario de mañana', tone: 'neutral' },
    {
      id: 'c3',
      title: 'Competidor Uno',
      body: 'Reto de enero',
      tone: 'info',
      thumbnailUrl: EXPIRED,
    },
  ],
};

function draw(
  data: AlertData,
  size: ArchetypeSize = 'M',
  onAction?: (action: unknown) => void,
  locale = 'es',
) {
  const view = <AlertView data={data} module={MODULE} size={size} />;
  return render(
    <NextIntlClientProvider locale={locale} messages={{}} timeZone="UTC">
      {onAction ? (
        <ArchetypeActionsProvider value={{ onAction: (_, action) => onAction(action) }}>
          {view}
        </ArchetypeActionsProvider>
      ) : (
        view
      )}
    </NextIntlClientProvider>,
  );
}

describe('AlertView picture', () => {
  it('draws the picture of what it is about beside the headline, in a fixed box', () => {
    const { container } = draw(TIRING);
    const box = container.querySelector('[data-alert-picture]');
    expect(box?.querySelector('img')?.getAttribute('src')).toBe(picture(150));
    expect(box?.className).toContain('shrink-0');
    expect(box?.className).toContain('aspect-[4/5]');
    // Beside the headline: in the same row.
    const headline = [...container.querySelectorAll('p')].find(
      (node) => node.textContent === TIRING.headline,
    );
    expect(headline?.closest('[data-alert-head]')?.contains(box ?? null)).toBe(true);
  });

  it('keeps its box with the placeholder when the platform let the link expire', () => {
    const { container } = draw({ ...TIRING, thumbnailUrl: EXPIRED });
    const box = container.querySelector('[data-alert-picture]');
    expect(box?.querySelector('img')).toBeNull();
    expect(box?.querySelector('[data-no-thumbnail]')).not.toBeNull();
  });

  it('draws no picture box for an alert with none', () => {
    const { thumbnailUrl: _picture, ...bare } = TIRING;
    const { container } = draw(bare);
    expect(container.querySelector('[data-alert-picture]')).toBeNull();
  });
});

describe('AlertView figures', () => {
  it('draws the figures that tell the case, each with its label, value and note', () => {
    const { getByTestId, queryByTestId } = draw(TIRING);
    const figures = within(getByTestId('live-alert-figures'));
    const terms = figures.getAllByRole('term').map((node) => node.textContent);
    expect(terms).toEqual(['Frecuencia', 'Costo por clase de prueba', 'Activo']);
    const values = [
      ...getByTestId('live-alert-figures').querySelectorAll('[data-live-figure]'),
    ].map((node) => node.textContent);
    expect(values).toEqual(['4.6', '$214 MXN', '24 días']);
    expect(getByTestId('live-alert-figures').textContent).toContain('veces por persona');
    // The figures tell the case in place of the observed figure alone (as Ahora's S1 draws it).
    expect(queryByTestId('live-alert-evidence')).toBeNull();
  });

  it('keeps the observed figure for an alert that carries no figures', () => {
    const { figures: _figures, ...older } = TIRING;
    const { getByTestId, queryByTestId } = draw(older);
    expect(queryByTestId('live-alert-figures')).toBeNull();
    expect(getByTestId('live-alert-evidence').textContent).toContain('Inversión en Video A');
  });

  it('shows two figures in one row, without their notes, at the smallest size', () => {
    const four = {
      ...TIRING,
      figures: [...(TIRING.figures ?? []), { label: 'Clics', value: 90, unit: 'count' as const }],
    };
    const small = draw(four, 'S');
    expect(small.getByTestId('live-alert-figures').querySelectorAll('dt')).toHaveLength(2);
    expect(small.getByTestId('live-alert-figures').textContent).not.toContain('veces por persona');
    cleanup();
    const medium = draw(four, 'M');
    expect(medium.getByTestId('live-alert-figures').querySelectorAll('dt')).toHaveLength(4);
  });
});

describe('AlertView cases', () => {
  const rows = (container: HTMLElement) => [...container.querySelectorAll('[data-alert-item]')];

  it('lists each case with its title, when, words and picture', () => {
    const { container } = draw(NEW_ADS);
    const [first, second, third] = rows(container);
    expect(rows(container)).toHaveLength(3);
    expect(first?.textContent).toContain('Competidor Uno');
    expect(first?.textContent).toContain('29 dic');
    expect(first?.textContent).toContain('Tu primera clase gratis esta semana');
    expect(first?.getAttribute('data-tone')).toBe('neutral');
    expect(first?.querySelector('[data-alert-picture] img')?.getAttribute('src')).toBe(picture(30));
    // A case with no picture, or one that expired, keeps the column straight with a placeholder.
    expect(second?.querySelector('[data-alert-picture] [data-no-thumbnail]')).not.toBeNull();
    expect(third?.querySelector('[data-alert-picture] img')).toBeNull();
    expect(third?.querySelector('[data-alert-picture] [data-no-thumbnail]')).not.toBeNull();
  });

  it("hands a case's own button to the shell", () => {
    const calls: unknown[] = [];
    const { container } = draw(NEW_ADS, 'M', (action) => calls.push(action));
    const button = rows(container)[0]?.querySelector('[data-action-kind]');
    if (!button) throw new Error('the case drew no button');
    fireEvent.click(button);
    expect(calls).toEqual([NEW_ADS.items?.[0]?.action]);
    expect(rows(container)[1]?.querySelector('[data-action-kind]')).toBeNull();
  });

  it('draws no picture column when no case has a picture', () => {
    const items = (NEW_ADS.items ?? []).map(({ thumbnailUrl: _picture, ...item }) => item);
    const { container } = draw({ ...NEW_ADS, items });
    expect(rows(container)).toHaveLength(3);
    expect(container.querySelector('[data-alert-picture]')).toBeNull();
  });

  it('stays compact at the smallest size: titles only, no pictures, the rest counted', () => {
    const many = {
      ...NEW_ADS,
      items: [1, 2, 3, 4, 5].map((index) => ({
        id: `c${index}`,
        title: `Competidor ${index}`,
        body: `Anuncio ${index}`,
        tone: 'neutral' as const,
        thumbnailUrl: picture(index * 40),
      })),
    };
    const { container } = draw(many, 'S');
    expect(rows(container)).toHaveLength(3);
    expect(container.querySelector('[data-alert-picture]')).toBeNull();
    expect(container.textContent).not.toContain('Anuncio 1');
    expect(container.querySelector('[data-more]')?.getAttribute('data-more')).toBe('2');
  });
});

describe('AlertView level words', () => {
  const context = (container: HTMLElement) =>
    container.querySelector('[data-entity-id] span:last-child')?.textContent;

  it('says what the alert is about in the page language, never the level key', () => {
    expect(context(draw(TIRING).container)).toBe('Meta · anuncio');
    cleanup();
    expect(context(draw(TIRING, 'M', undefined, 'en').container)).toBe('Meta · ad');
    cleanup();
    expect(context(draw(TIRING, 'M', undefined, 'pt-BR').container)).toBe('Meta · anúncio');
  });

  it('says an ad set, a campaign and a competitor in Spanish', () => {
    const at = (level: string) =>
      context(draw({ ...TIRING, entity: { ...TIRING.entity!, level } }).container);
    expect(at('adset')).toBe('Meta · conjunto');
    cleanup();
    expect(at('campaign')).toBe('Meta · campaña');
    cleanup();
    const { container } = draw({
      ...NEW_ADS,
      entity: { level: 'competitor', id: 'comp-1', name: 'Competidor Uno' },
    });
    expect(context(container)).toBe('competidor');
  });
});
