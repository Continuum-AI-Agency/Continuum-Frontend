// Ahora's places for «Anoche», «Ritmo del mes», «Anuncios que se cansan», «Tu estudio» and «Lo que
// mejor funcionó», drawn from the gallery's invented morning and afternoon (../../__gallery__/ahora.ts,
// in the Backend's shapes) through the slot router the canvas uses: what each one says, what its
// buttons run, «En pausa» on the paid ones while the brand waits to pay, and the slot drawing as
// before (no place) when its module has nothing to say.

import { afterEach, describe, expect, it, spyOn } from 'bun:test';
import type { LiveAction, LiveModule } from '@continuum/contracts';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import type { ReactNode } from 'react';
import { ahoraSceneModules } from '../../__gallery__/ahora';
import { ArchetypeActionsProvider } from '../../archetypes/actions';
import { LIVE_OPEN_EXECUTE_EVENT } from '../../execute/events';
import type { LiveStreamSection } from '../../layout/solver';
import { LivePauseProvider } from '../paused';
import { ahoraPlaceOf } from '.';

afterEach(cleanup);

const PAUSE = {
  since: '2026-12-20T15:00:00.000Z',
  paidThrough: '2026-12-26T06:00:00.000Z',
  payer: 'you' as const,
};

function place(
  slot: string,
  types: string[],
  {
    scene = 'morning',
    paused = false,
    today = '2026-12-30',
  }: { scene?: 'morning' | 'afternoon'; paused?: boolean; today?: string } = {},
) {
  const modules = ahoraSceneModules(scene, 'es');
  const members = types.flatMap((type) => modules.find((module) => module.type === type) ?? []);
  const section = {
    key: `ahora:${slot}`,
    kind: 'ahora',
    slot,
    title: {
      overnight: 'Anoche',
      pacing: 'Ritmo del mes',
      fading: 'Anuncios que se cansan',
      studio: 'Tu estudio',
      best: 'Lo que mejor funcionó',
    }[slot],
    placements: members.map((module, index) => ({
      id: module.id,
      row: index + 1,
      col: 1,
      colSpan: 12,
    })),
  } as unknown as LiveStreamSection;
  const node = ahoraPlaceOf({
    section,
    byId: new Map(members.map((module) => [module.id, module])),
    locale: 'es',
    day: { today, timeZone: 'America/Mexico_City' },
    tools: null,
  });
  const ran: { module: LiveModule; action: LiveAction }[] = [];
  const wrap = (children: ReactNode) => (
    <ArchetypeActionsProvider
      value={{ onAction: (module, action) => ran.push({ module, action }) }}
    >
      <LivePauseProvider value={paused ? PAUSE : null}>{children}</LivePauseProvider>
    </ArchetypeActionsProvider>
  );
  if (node) render(wrap(node));
  return { node, ran };
}

describe('«Anoche» on Ahora', () => {
  it('lists what ran between 22:00 and 07:00 with its time, until 12:00, and where it is kept', () => {
    place('overnight', ['home-overnight']);
    const card = screen.getByTestId('live-ahora-overnight');
    expect(card.textContent).toContain('Anochede 22:00 a 7:00');
    expect(within(card).getByText('hasta las 12:00')).toBeTruthy();
    expect(
      screen.getAllByTestId('live-ahora-overnight-item').map((item) => item.textContent),
    ).toEqual([
      '02:00El Optimizer bajó «Remarketing – Video» de $900 a $800 diariosTu regla de costo por clase · se puede deshacer',
      '06:00Salieron 2 de las 3 publicaciones de la mañanaLa de TikTok está en «Lo que espera de ti»',
      '06:40Meta aprobó 2 anuncios nuevos de «Lanzamiento HIIT»Empiezan a gastar hoy a las 9:00',
    ]);
    expect(card.textContent).toContain('Lo hecho queda en Ejecutar › Hecho');
  });

  it('«Ver todo» opens Ejecutar', () => {
    place('overnight', ['home-overnight']);
    const opened: unknown[] = [];
    const spy = spyOn(window, 'dispatchEvent').mockImplementation((event: Event) => {
      if (event.type === LIVE_OPEN_EXECUTE_EVENT) opened.push((event as CustomEvent).detail);
      return true;
    });
    fireEvent.click(screen.getByRole('button', { name: 'Ver todo' }));
    spy.mockRestore();
    expect(opened).toEqual([{ executionId: null }]);
  });

  it('on another day nothing ran last night: the slot draws as before', () => {
    expect(place('overnight', ['home-overnight'], { today: '2026-12-31' }).node).toBeNull();
  });
});

describe('«Ritmo del mes» on Ahora', () => {
  it('says what was spent of the plan, that the month closes tomorrow and where it closes', () => {
    place('pacing', ['paid-budget-pacing']);
    const card = screen.getByTestId('live-ahora-pacing');
    expect(within(card).getByText('cierra mañana')).toBeTruthy();
    expect(screen.getByTestId('live-ahora-pacing-spent').textContent).toBe('$174,600');
    expect(card.textContent).toContain('MXN de $186,000 MXN del plan · diciembre');
    expect(screen.getByTestId('live-ahora-pacing-say').textContent).toBe(
      'Vas 3% abajo del plan: a este ritmo cierras en $180,400 MXN.',
    );
  });

  it("by the afternoon reads the afternoon's spend", () => {
    place('pacing', ['paid-budget-pacing'], { scene: 'afternoon' });
    expect(screen.getByTestId('live-ahora-pacing-say').textContent).toBe(
      'Vas 2% abajo del plan: a este ritmo cierras en $182,300 MXN.',
    );
  });
});

describe('«Anuncios que se cansan» on Ahora', () => {
  it("names the ad, what it spent and why; its buttons run the module's own actions", () => {
    const { ran } = place('fading', ['fading-creative-alert']);
    const card = screen.getByTestId('live-ahora-fading');
    expect(within(card).getByText('«Prospección – Video 15s»')).toBeTruthy();
    expect(within(card).getByText('$6,240 MXN')).toBeTruthy();
    fireEvent.click(within(card).getByText('Cambiar el creativo'));
    fireEvent.click(within(card).getByText('Preguntar a Jaina'));
    expect(ran.map(({ action }) => [action.kind, action.value])).toEqual([
      ['execute', 'swap-ad-creative'],
      ['ask', '¿Debería pausar Prospección – Video 15s?'],
    ]);
  });

  it('while the brand waits to pay, both buttons say «En pausa» and run nothing', () => {
    const { ran } = place('fading', ['fading-creative-alert'], { paused: true });
    const paused = screen
      .getAllByTestId('live-ahora-paused-button')
      .map((button) => button.textContent);
    expect(paused).toEqual(['Cambiar el creativoEn pausa', 'Preguntar a JainaEn pausa']);
    fireEvent.click(screen.getAllByTestId('live-ahora-paused-button')[0] as HTMLElement);
    expect(ran).toEqual([]);
  });

  it('with no ad tiring has no place: the slot draws as before', () => {
    expect(place('fading', ['fading-creative-alert'], { scene: 'afternoon' }).node).toBeNull();
  });
});

describe('«Tu estudio» on Ahora', () => {
  it('shows each piece waiting for review and opens the review', () => {
    const { ran } = place('studio', ['library-review-queue']);
    const card = screen.getByTestId('live-ahora-studio');
    expect(within(card).getByText('· 1 lista para revisar')).toBeTruthy();
    expect(within(card).getByText('Reel «Reto de enero»')).toBeTruthy();
    fireEvent.click(within(card).getByText('Revisar'));
    expect(ran.map(({ action }) => [action.kind, action.value])).toEqual([
      ['execute', 'review-decision'],
    ]);
  });

  it('by the afternoon three wait, and the link reviews them all', () => {
    place('studio', ['library-review-queue'], { scene: 'afternoon' });
    expect(screen.getByText('· 3 listas para revisar')).toBeTruthy();
    expect(screen.getByText('Revisar las 3')).toBeTruthy();
  });
});

describe('«Lo que mejor funcionó» on Ahora', () => {
  it('draws the best ads and posts under what they are ranked on, three tiles each', () => {
    place('best', ['home-creative', 'organic-top-posts']);
    const card = screen.getByTestId('live-ahora-best');
    expect(within(card).getByText('· 7 días')).toBeTruthy();
    const ads = within(card).getByRole('region', { name: 'Anuncios' });
    const posts = within(card).getByRole('region', { name: 'Publicaciones' });
    expect(within(ads).getByText('· clases de prueba')).toBeTruthy();
    expect(within(posts).getByText('· alcance')).toBeTruthy();
    expect(
      within(ads)
        .getAllByText(/^\d/)
        .map((badge) => badge.textContent),
    ).toEqual(['186 · nuevo 1.º', '142', '96']);
    expect(
      within(posts)
        .getAllByText(/^\d/)
        .map((badge) => badge.textContent),
    ).toEqual(['12,400', '8,900', '6,100']);
  });
});
