// The two-beat answer in the chat (5A): under the first conclusion, "Sigo con N partes" with a
// bar, one row per part (what it is doing, how long it should take), and the note; done, it folds
// into "Listo en N s". A conclusion rewritten from every part replaces the first one.

import { afterEach, beforeAll, describe, expect, it } from 'bun:test';
import type { JainaProgressPart } from '@continuum/contracts';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';

const COLD_IMPORT_TIMEOUT_MS = 30_000;

let mod: typeof import('./TurnProgress');
beforeAll(async () => {
  mod = await import('./TurnProgress');
}, COLD_IMPORT_TIMEOUT_MS);
afterEach(cleanup);

const working: JainaProgressPart = {
  atMs: 6_200,
  firstBeatMs: 5_100,
  items: [
    {
      id: 'module:kpis',
      kind: 'module',
      type: 'kpis',
      label: 'Resumen de la cuenta',
      status: 'ready',
      startedMs: 0,
      etaMs: 2_500,
      readyMs: 2_300,
    },
    {
      id: 'analysis:paid',
      kind: 'analysis',
      leg: 'paid',
      label: 'El análisis de tu pauta',
      status: 'working',
      tool: 'get_top_meta_campaigns',
      startedMs: 0,
      etaMs: 46_000,
    },
    {
      id: 'module:top-ads',
      kind: 'module',
      leg: 'paid',
      type: 'top-ads',
      label: 'Mejores anuncios',
      status: 'working',
      startedMs: 4_000,
      etaMs: 15_000,
    },
  ],
};

function draw(progress: JainaProgressPart, live: boolean) {
  render(
    <NextIntlClientProvider locale="es" messages={{}} timeZone="UTC">
      <mod.TurnProgress progress={progress} working={live} />
    </NextIntlClientProvider>,
  );
}

describe('TurnProgress', () => {
  it('says what is still on its way, what each part is doing and how long it should take', () => {
    draw(working, true);
    expect(screen.getByTestId('live-chat-progress').dataset.state).toBe('working');
    expect(screen.getByTestId('live-chat-progress-left').textContent).toBe('Sigo con 2 partes');
    expect(screen.getByRole('progressbar').getAttribute('aria-valuenow')).toBe('33');
    const rows = screen.getAllByTestId('live-chat-progress-row');
    expect(rows.map((row) => row.dataset.status)).toEqual(['ready', 'working', 'working']);
    expect(rows[0]?.textContent).toContain('listo');
    expect(rows[1]?.textContent).toContain('Leyendo campañas de Meta');
    expect(rows[1]?.textContent).toContain('~40 s');
    expect(rows[2]?.textContent).toContain('~9 s');
    expect(
      screen.getByText('Te aviso aquí cuando termine. Puedes seguir preguntando.'),
    ).toBeTruthy();
    expect(screen.queryByTestId('live-chat-progress-built')).toBeNull();
  });

  it('says how many modules are built and how many are on their way, over the conclusion', () => {
    render(
      <NextIntlClientProvider locale="es" messages={{}} timeZone="UTC">
        <mod.ProgressBuilt progress={working} />
      </NextIntlClientProvider>,
    );
    expect(screen.getByTestId('live-chat-progress-built').textContent).toBe(
      'Jaina armó 1 módulo y está armando 1 más',
    );
  });

  it('folds into one line when everything is in, and opens the rows again on demand', () => {
    const done: JainaProgressPart = {
      ...working,
      atMs: 41_300,
      doneMs: 41_300,
      items: working.items.map((item) => ({ ...item, status: 'ready' as const })),
    };
    draw(done, false);
    expect(screen.getByTestId('live-chat-progress').dataset.state).toBe('done');
    expect(screen.getByTestId('live-chat-progress-done').textContent).toBe('Listo en 41 s');
    expect(screen.queryByTestId('live-chat-progress-rows')).toBeNull();
    fireEvent.click(screen.getByTestId('live-chat-progress-done'));
    expect(screen.getAllByTestId('live-chat-progress-row')).toHaveLength(3);
  });
});

describe('progressShows', () => {
  it('waits for the first beat: the conclusion, a part landed, or 6 s', () => {
    const early: JainaProgressPart = {
      atMs: 3_000,
      items: [{ ...(working.items[1] as JainaProgressPart['items'][number]) }],
    };
    expect(mod.progressShows(early)).toBe(false);
    expect(mod.progressShows({ ...early, atMs: 6_000 })).toBe(true);
    expect(mod.progressShows({ ...early, firstBeatMs: 2_800 })).toBe(true);
    expect(mod.progressShows({ atMs: 9_000, items: [] })).toBe(false);
  });
});

describe('withConclusion', () => {
  it('puts the rewritten conclusion in the first one’s place and says it was updated', () => {
    const progress: JainaProgressPart = {
      ...working,
      conclusion: { text: '**Google** rinde más.', replaces: '**Meta** rinde más.', atMs: 40_000 },
    };
    expect(mod.withConclusion('**Meta** rinde más.\n\nDetalle.', progress)).toEqual({
      text: '**Google** rinde más.\n\nDetalle.',
      updated: true,
    });
    expect(mod.withConclusion('Otra cosa.', progress)).toEqual({
      text: 'Otra cosa.',
      updated: false,
    });
    expect(mod.withConclusion('Sin cambios.', null)).toEqual({
      text: 'Sin cambios.',
      updated: false,
    });
  });
});
