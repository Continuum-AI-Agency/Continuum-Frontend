// «Tus preguntas» on Ahora (approved S1/S5), drawn from the gallery's invented morning: the list's
// header and rows, «Ver las 12», a row opening its conversation, «solo lectura» while the brand
// waits to pay, no state before the inbox is read, and the layer's part of the tab's index landing
// on the rows.

import { afterEach, describe, expect, it } from 'bun:test';
import { type LiveSessionRef, liveModuleLayerOf } from '@continuum/contracts';
import { QueryClient } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import {
  AHORA_PAUSE,
  AHORA_SCENE_NOW,
  AHORA_TIME_ZONE,
  ahoraSceneHistory,
  ahoraSceneInbox,
  ahoraSceneModules,
} from '../../__gallery__/ahora';
import { inboxQueryKeys } from '../../inbox/api';
import { buildCanvasIndex } from '../../index/model';
import { readTabIndexEntry, resetTabIndexStore, tabIndexKey } from '../../index/store';
import { LIVE_HARNESS_BRAND_ID, LiveFrameHarness } from '../../shell/LiveFrameHarness';
import { LivePauseProvider } from '../paused';
import { AhoraQuestions } from './Questions';

afterEach(() => {
  cleanup();
  resetTabIndexStore();
});

function draw({ paused = false, inbox = true } = {}) {
  const client = new QueryClient({
    defaultOptions: { queries: { enabled: false, retry: false, staleTime: Infinity } },
  });
  if (inbox) {
    client.setQueryData(
      inboxQueryKeys.list(LIVE_HARNESS_BRAND_ID, 'pending'),
      ahoraSceneInbox('morning', 'es'),
    );
    client.setQueryData(
      inboxQueryKeys.list(LIVE_HARNESS_BRAND_ID, 'history'),
      ahoraSceneHistory('morning', 'es'),
    );
  }
  const modules = ahoraSceneModules('morning', 'es').filter(
    (module) => liveModuleLayerOf(module) === 'personal',
  );
  const opened: LiveSessionRef[] = [];
  render(
    <LiveFrameHarness client={client} onOpenSession={(ref) => opened.push(ref)}>
      <LivePauseProvider value={paused ? { ...AHORA_PAUSE, payer: 'you' } : null}>
        <AhoraQuestions
          at={AHORA_SCENE_NOW.morning}
          index={{ brandId: LIVE_HARNESS_BRAND_ID, tab: 'now', label: 'Tus preguntas' }}
          locale="es"
          modules={modules}
          timeZone={AHORA_TIME_ZONE}
        />
      </LivePauseProvider>
    </LiveFrameHarness>,
  );
  return { opened };
}

const rowsText = () => screen.getAllByTestId('live-ahora-question').map((row) => row.textContent);

describe('«Tus preguntas» on Ahora', () => {
  it('lists four of the twelve questions as S1 does, newest first', () => {
    draw();
    const list = screen.getByTestId('live-now-personal-layer');
    expect(list.textContent).toContain(
      '12 conversaciones · solo tú las ves · cada una abre su tablero',
    );
    expect(rowsText()).toEqual([
      'ClaudeUn anuncio cansado encarece toda la campaña¿Por qué subió el costo por clase de prueba esta semana?Espera tu aprobaciónhace 3 min',
      'JainaRemarketing – Carrusel, por mucho¿Qué campaña trae más clases de prueba?Sin cambioshace 20 min',
      'JainaVa 3% abajo del plan¿Cómo viene el gasto del mes?Sin cambioshace 1 h',
      'ClaudeGoogle cuesta 10% menos por claseCompara Meta y Google en diciembreAplicado en Metaayer',
    ]);
    expect(within(list).queryByTestId('live-ahora-questions-readonly')).toBeNull();
  });

  it('«Ver las 12» opens the rest in place, and «Ver menos» folds them again', () => {
    draw();
    fireEvent.click(screen.getByText('Ver las 12'));
    expect(screen.getAllByTestId('live-ahora-question')).toHaveLength(12);
    fireEvent.click(screen.getByText('Ver menos'));
    expect(screen.getAllByTestId('live-ahora-question')).toHaveLength(4);
  });

  it('a row opens its conversation', () => {
    const { opened } = draw();
    fireEvent.click(
      screen.getByRole('button', {
        name: 'Abrir la conversación: Un anuncio cansado encarece toda la campaña',
      }),
    );
    expect(opened).toEqual([{ agent: 'mcp', sessionId: 'gallery-session-rule' }]);
  });

  it('while the brand waits to pay the list stays readable, and still opens', () => {
    const { opened } = draw({ paused: true });
    expect(screen.getByTestId('live-ahora-questions-readonly').textContent).toBe('solo lectura');
    fireEvent.click(
      screen.getAllByRole('button', { name: /^Abrir la conversación/ })[1] as HTMLElement,
    );
    expect(opened).toEqual([{ agent: 'jaina', sessionId: 'gallery-session-top' }]);
  });

  it('says no state before the inbox is read', () => {
    draw({ inbox: false });
    expect(screen.queryAllByTestId('live-ahora-question-state')).toHaveLength(0);
  });

  it('publishes the layer to the tab’s index, and each index row lands on its list row', () => {
    draw();
    const entry = readTabIndexEntry(tabIndexKey(LIVE_HARNESS_BRAND_ID, 'now'));
    const index = buildCanvasIndex({ base: null, personal: entry?.personal ?? null });
    expect(index.questions).toBe(12);
    fireEvent.click(screen.getByText('Ver las 12'));
    const anchors = new Set(
      screen.getAllByTestId('live-ahora-question').map((row) => row.getAttribute('data-module-id')),
    );
    const targets = index.groups
      .flatMap((group) => group.rows)
      .map((row) => (row.target.kind === 'module' ? row.target.id : null));
    expect(targets.every((id) => id !== null && anchors.has(id))).toBe(true);
  });
});
