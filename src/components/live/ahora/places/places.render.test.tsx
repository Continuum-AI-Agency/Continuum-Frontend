// Ahora's places for «Anoche», «Ritmo del mes», «Anuncios que se cansan», «Tu estudio», «Lo que
// mejor funcionó», «Esta semana en el planner», «Semana orgánica» and «Lo nuevo de tu
// competencia», drawn from the gallery's invented morning and afternoon (../../__gallery__/ahora.ts,
// in the Backend's shapes) through the slot router the canvas uses: what each one says, what its
// buttons run, «En pausa» on the paid ones while the brand waits to pay, and the slot drawing as
// before (no place) when its module has nothing to say. One board found on a real brand
// (the gallery's `lacking`, invented data) checks a week whose reach is not measured yet.

import { afterEach, describe, expect, it, spyOn } from 'bun:test';
import type { KpiStripData, LiveAction, LiveModule } from '@continuum/contracts';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import type { ReactNode } from 'react';
import { type AhoraScene, ahoraSceneModules } from '../../__gallery__/ahora';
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
    edit = (module: LiveModule) => module,
  }: {
    scene?: AhoraScene;
    paused?: boolean;
    today?: string;
    edit?: (module: LiveModule) => LiveModule;
  } = {},
) {
  const modules = ahoraSceneModules(scene, 'es');
  const members = types.flatMap((type) => {
    const module = modules.find((candidate) => candidate.type === type);
    return module ? [edit(module)] : [];
  });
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
      planner: 'Esta semana en el planner',
      organicWeek: 'Semana orgánica',
      competition: 'Lo nuevo de tu competencia',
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
      <NextIntlClientProvider locale="es" messages={{}} timeZone="America/Mexico_City">
        <LivePauseProvider value={paused ? PAUSE : null}>{children}</LivePauseProvider>
      </NextIntlClientProvider>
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
  it("shows the ad's picture and the figures of its case; its buttons run the module's own actions", () => {
    const { ran } = place('fading', ['fading-creative-alert']);
    const card = screen.getByTestId('live-ahora-fading');
    expect(within(card).getByText('«Prospección – Video 15s»')).toBeTruthy();
    expect(within(card).getByRole('img', { name: 'Prospección – Video 15s' })).toBeTruthy();
    expect(
      within(card)
        .getAllByTestId('live-ahora-fading-figure')
        .map((figure) => figure.textContent),
    ).toEqual([
      'Frecuencia4.6veces por persona',
      'Costo por clase de prueba$214 MXN',
      'Activo24 díasvisto desde el 6 dic',
    ]);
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
  it('shows each piece ready with its picture, the one still being made apart, and opens the review', () => {
    const { ran } = place('studio', ['library-review-queue']);
    const card = screen.getByTestId('live-ahora-studio');
    expect(within(card).getByText('· 1 lista para revisar')).toBeTruthy();
    const picture = within(card).getByRole('img', { name: 'Reel «Rutina de 15 min»' });
    // A stored picture that no longer loads gives way to the piece's name.
    fireEvent.error(picture);
    expect(within(card).getByText('Reel «Rutina de 15 min»')).toBeTruthy();
    expect(within(card).getByTestId('live-ahora-studio-making').textContent).toBe(
      'Reel «Reto de enero»Se está haciendo',
    );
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

describe('«Esta semana en el planner» on Ahora', () => {
  it('draws the week by day, today ringed, each post opening the planner on it', () => {
    place('planner', ['planner-week-glance']);
    const card = screen.getByTestId('live-ahora-planner');
    expect(card.textContent).toContain('Esta semana en el planner· lun 28 dic – dom 3 ene');
    const days = screen.getAllByTestId('live-ahora-planner-day');
    expect(days.map((day) => day.querySelector('b')?.textContent)).toEqual([
      'lun 28',
      'mar 29',
      'mié 30',
      'jue 31',
      'vie 1',
      'sáb 2',
      'dom 3',
    ]);
    expect(days.map((day) => day.getAttribute('aria-current'))).toEqual([
      null,
      null,
      'date',
      null,
      null,
      null,
      null,
    ]);
    expect(within(days[2] as HTMLElement).getByText('hoy')).toBeTruthy();
    expect(within(days[5] as HTMLElement).getByText('Sin nada programado')).toBeTruthy();
    const posts = screen.getAllByTestId('live-ahora-planner-post');
    const first = posts[0];
    expect(first?.textContent).toBe('Clases en grupopublicada');
    // A post with a picture shows it; one with none (a video) shows the platform's mark alone, and
    // a stored picture that no longer loads falls back to the mark too.
    expect(posts.map((post) => post.querySelectorAll('img').length)).toEqual([
      1, 1, 0, 1, 1, 1, 1, 1, 0,
    ]);
    const picture = first?.querySelector('img') as HTMLImageElement;
    fireEvent.error(picture);
    expect(first?.querySelectorAll('img').length).toBe(0);
    expect(first?.getAttribute('href')).toContain('draftId=gallery-w-1');
    expect(screen.getByRole('link', { name: 'Abrir el Planner' }).getAttribute('href')).toContain(
      'weekStartId=2026-12-28',
    );
    expect(screen.getByTestId('live-ahora-planner-caption').textContent).toBe(
      'Sábado y domingo no tienen nada programado. El jueves salen 2 borradores que esperan tu aprobación.',
    );
  });

  it('a post that did not go out reads heavier, its state in red', () => {
    place('planner', ['planner-week-glance']);
    const failed = screen
      .getAllByTestId('live-ahora-planner-post')
      .find((post) => post.textContent === 'Reto 15 minno salió');
    expect(failed?.className).toContain('font-semibold');
    expect(failed?.querySelector('small')?.className).toContain('--live-bad-ink');
  });
});

describe('«Semana orgánica» on Ahora', () => {
  it('draws four figures, each with its change when the read has one (the shared comparison said once)', () => {
    place('organicWeek', ['home-organic-week']);
    expect(
      screen.getAllByTestId('live-ahora-organic-figure').map((figure) => figure.textContent),
    ).toEqual([
      'Alcance48,200+9%vs semana anterior',
      'Interacciones3,140+4%',
      // No change for what went out: what it is out of, and what did not go out.
      'Publicadas9 de 156 no salieron',
      // New followers are a gain, signed as the approved mockup draws them; the change says it fell.
      'Seguidores nuevos+212−3%',
    ]);
    expect(screen.queryAllByTestId('live-ahora-organic-left-out')).toEqual([]);
  });

  it('a platform left out: said once by the title, and a line per platform reconnects it', () => {
    const reconnect = (platform: string) => ({
      label: 'Reconectar',
      kind: 'href' as const,
      value: `/settings?section=integrations&platform=${platform}`,
    });
    const leftOut = {
      note: 'sin Plataforma A ni Plataforma B',
      lines: [
        { label: 'Plataforma A desconectado', reason: 'Venció.', action: reconnect('a') },
        { label: 'Plataforma B sin permiso', action: reconnect('b') },
      ],
    };
    const { ran } = place('organicWeek', ['home-organic-week'], {
      edit: (module) => {
        const data = module.envelope.data as KpiStripData;
        const figures = data.figures.map((figure) => ({
          ...figure,
          note: figure.note ? `${figure.note} · ${leftOut.note}` : leftOut.note,
        }));
        return { ...module, envelope: { ...module.envelope, data: { ...data, figures, leftOut } } };
      },
    });
    const card = screen.getByTestId('live-ahora-organic-week');
    expect(within(card).getByTestId('live-canvas-section-label').parentElement?.textContent).toBe(
      'Semana orgánica· sin Plataforma A ni Plataforma B',
    );
    // Each figure keeps its own note only.
    expect(
      screen.getAllByTestId('live-ahora-organic-figure').map((figure) => figure.textContent),
    ).toEqual([
      'Alcance48,200+9%vs semana anterior',
      'Interacciones3,140+4%',
      'Publicadas9 de 156 no salieron',
      'Seguidores nuevos+212−3%',
    ]);
    const lines = screen.getAllByTestId('live-ahora-organic-left-out');
    expect(lines.map((line) => line.textContent)).toEqual([
      'Plataforma A desconectado·Reconectar',
      'Plataforma B sin permiso·Reconectar',
    ]);
    expect(lines[0]?.getAttribute('title')).toBe('Venció.');
    fireEvent.click(within(lines[1] as HTMLElement).getByRole('button', { name: 'Reconectar' }));
    expect(ran.map(({ action }) => [action.kind, action.value])).toEqual([
      ['href', '/settings?section=integrations&platform=b'],
    ]);
  });

  it('a figure not measured yet says so in words, never «—»', () => {
    place('organicWeek', ['home-organic-week'], { scene: 'lacking' });
    const figures = screen.getAllByTestId('live-ahora-organic-figure');
    expect(figures.map((figure) => figure.textContent)).toEqual([
      'AlcanceSin medir todavía',
      'InteraccionesSin medir todavía',
      'Publicadas4 de 12',
      'Programadas6',
    ]);
    expect(figures.some((figure) => figure.textContent?.includes('—'))).toBe(false);
  });
});

describe('«Lo nuevo de tu competencia» on Ahora', () => {
  it('says what a competitor launched today, and «Ver la pared» asks the chat', () => {
    const { ran } = place('competition', ['competitor-new-ads-alert'], { scene: 'afternoon' });
    const card = screen.getByTestId('live-ahora-competition');
    expect(card.textContent).toContain('Lo nuevo de tu competencia· hoy');
    expect(card.textContent).toContain('Un competidor lanzó 2 anuncios');
    expect(card.textContent).toContain('Los dos ofrecen la primera clase gratis, como la tuya.');
    // The newest ads: the picture when stored (else the competitor's name stands in), the
    // competitor and the ad's headline.
    const ads = within(card).getAllByTestId('live-ahora-competition-ad');
    expect(ads.map((ad) => ad.querySelector('figcaption')?.textContent)).toEqual([
      'Un competidor · «Enero sin inscripción»',
      'Un competidor · «Clases en grupo 2×1»',
    ]);
    expect(ads.map((ad) => ad.querySelectorAll('img').length)).toEqual([1, 0]);
    fireEvent.click(within(card).getByRole('button', { name: 'Ver la pared' }));
    expect(ran.map(({ action }) => [action.kind, action.value])).toEqual([
      ['ask', 'Muéstrame la pared de la competencia, ordenada por días activos.'],
    ]);
  });

  it('with nothing launched has no place: the slot folds as before', () => {
    expect(place('competition', ['competitor-new-ads-alert']).node).toBeNull();
  });
});
