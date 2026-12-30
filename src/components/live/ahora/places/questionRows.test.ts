// «Tus preguntas» on Ahora as approved S1/S2 list them, read from the gallery's invented morning and
// afternoon: the reader's questions (one row per question, as the tab's index counts them), who
// answered, the conclusion as the title, the question under it, where its conversation stands with
// the inbox, and how long ago.

import { describe, expect, it } from 'bun:test';
import { liveModuleLayerOf } from '@continuum/contracts';
import {
  AHORA_SCENE_NOW,
  ahoraSceneHistory,
  ahoraSceneInbox,
  ahoraSceneModules,
} from '../../__gallery__/ahora';
import { ahoraQuestions, questionWhen } from './questionRows';

const TZ = 'America/Mexico_City';

function read(scene: 'morning' | 'afternoon', { inbox = true } = {}) {
  const modules = ahoraSceneModules(scene, 'es').filter(
    (module) => liveModuleLayerOf(module) === 'personal',
  );
  return ahoraQuestions({
    modules,
    pending: inbox ? ahoraSceneInbox(scene, 'es').actions : null,
    history: inbox ? ahoraSceneHistory(scene, 'es').actions : null,
    locale: 'es',
  });
}

describe('ahoraQuestions', () => {
  it('lists the morning’s questions newest first, with who answered and where each stands', () => {
    const rows = read('morning');
    expect(rows).toHaveLength(12);
    expect(
      rows
        .slice(0, 4)
        .map((row) => [row.agent, row.title, row.question, row.state?.tone, row.state?.label]),
    ).toEqual([
      [
        'claude',
        'Un anuncio cansado encarece toda la campaña',
        '¿Por qué subió el costo por clase de prueba esta semana?',
        'wait',
        'Espera tu aprobación',
      ],
      [
        'jaina',
        'Remarketing – Carrusel, por mucho',
        '¿Qué campaña trae más clases de prueba?',
        'none',
        'Sin cambios',
      ],
      ['jaina', 'Va 3% abajo del plan', '¿Cómo viene el gasto del mes?', 'none', 'Sin cambios'],
      [
        'claude',
        'Google cuesta 10% menos por clase',
        'Compara Meta y Google en diciembre',
        'ok',
        'Aplicado en Meta',
      ],
    ]);
    expect(rows[0]?.session).toEqual({ agent: 'mcp', sessionId: 'gallery-session-rule' });
  });

  it('by the afternoon the rule Claude asked for is applied, and the row moves to when it was', () => {
    const [first] = read('afternoon');
    expect(first?.state).toEqual({ tone: 'ok', label: 'Aplicado en Meta' });
    expect(first?.at).toBe('2026-12-30T15:12:00.000Z');
  });

  it('says nothing of a state until the inbox has been read', () => {
    expect(read('morning', { inbox: false }).every((row) => row.state === null)).toBe(true);
  });

  it('keys each row as the tab’s index does: by the question, on its first module', () => {
    const [first] = read('morning');
    expect(first?.key).toBe('question:¿Por qué subió el costo por clase de prueba esta semana?');
    expect(first?.anchor).toBe(
      ahoraSceneModules('morning', 'es').find((m) => m.spec.asked?.startsWith('¿Por qué subió'))
        ?.id,
    );
  });

  it('leaves out a question taken off the page', () => {
    const modules = ahoraSceneModules('morning', 'es')
      .filter((module) => liveModuleLayerOf(module) === 'personal')
      .map((module, index) => (index === 0 ? { ...module, state: 'removed' as const } : module));
    expect(ahoraQuestions({ modules, pending: [], history: [], locale: 'es' })).toHaveLength(11);
  });
});

describe('questionWhen', () => {
  const now = AHORA_SCENE_NOW.morning;
  it('says minutes, then an hour, then the time of day, «ayer», then the date', () => {
    expect(questionWhen('2026-12-30T14:40:00.000Z', now, TZ, 'es')).toBe('ahora');
    expect(questionWhen('2026-12-30T14:37:00.000Z', now, TZ, 'es')).toBe('hace 3 min');
    expect(questionWhen('2026-12-30T13:40:00.000Z', now, TZ, 'es')).toBe('hace 1 h');
    expect(questionWhen('2026-12-30T12:05:00.000Z', now, TZ, 'es')).toBe('6:05');
    expect(questionWhen('2026-12-29T18:00:00.000Z', now, TZ, 'es')).toBe('ayer');
    expect(questionWhen('2026-12-27T19:10:00.000Z', now, TZ, 'es')).toBe('27 dic');
    expect(questionWhen('2026-12-29T18:00:00.000Z', now, TZ, 'en')).toBe('yesterday');
    const afternoon = AHORA_SCENE_NOW.afternoon;
    expect(questionWhen('2026-12-30T15:12:00.000Z', afternoon, TZ, 'es')).toBe('9:12');
    expect(questionWhen('2026-12-30T19:05:00.000Z', afternoon, TZ, 'es')).toBe('13:05');
  });
});
