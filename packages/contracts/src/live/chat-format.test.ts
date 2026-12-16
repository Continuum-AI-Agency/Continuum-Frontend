import { describe, expect, test } from 'bun:test';
import { parseProseMarks, stripProseMarks } from '../streaming/jaina-report';
import {
  CHAT_ACTION_MAX,
  CHAT_OPTION_MAX,
  dropProcessOpener,
  chatSectionOf,
  figureChangeDirection,
  parseChatActionLine,
  parseChatNoticeLine,
  parseChatOptionLine,
  parseChatPostLine,
  splitChatActions,
  splitChatAnswer,
  splitChatDetail,
  stripChatActions,
} from './chat-format';

describe('parseChatActionLine', () => {
  test('reads priority, text and impact', () => {
    expect(
      parseChatActionLine('[action high: Pausar los 2 anuncios | −$11 MXN por resultado]'),
    ).toEqual({
      priority: 'high',
      text: 'Pausar los 2 anuncios',
      impact: '−$11 MXN por resultado',
      why: null,
    });
  });

  test('a labelled reason is the why, wherever it sits', () => {
    expect(
      parseChatActionLine('[action high: Pausar A | −$11 | why: Llevan 3 semanas y su CTR cayó]'),
    ).toEqual({
      priority: 'high',
      text: 'Pausar A',
      impact: '−$11',
      why: 'Llevan 3 semanas y su CTR cayó',
    });
    expect(parseChatActionLine('[action low: Probar B | por qué: El último bajó $7]')).toEqual({
      priority: 'low',
      text: 'Probar B',
      impact: null,
      why: 'El último bajó $7',
    });
  });

  test('an action with no impact, behind a bullet or a number', () => {
    expect(parseChatActionLine('- [action low: Probar un creativo nuevo]')).toEqual({
      priority: 'low',
      text: 'Probar un creativo nuevo',
      impact: null,
      why: null,
    });
    expect(parseChatActionLine('2. [action medium: Mover 20% a `Marca`]')?.priority).toBe('medium');
  });

  test('an action may carry a prose mark inside it', () => {
    expect(
      parseChatActionLine('[action high: Bajar el costo de [risk: $201 MXN] | +38 resultados]'),
    ).toEqual({
      priority: 'high',
      text: 'Bajar el costo de [risk: $201 MXN]',
      impact: '+38 resultados',
      why: null,
    });
  });

  test('anything else on the line, an unknown priority or an empty action is no action', () => {
    expect(parseChatActionLine('Te propongo [action high: Pausar]')).toBeNull();
    expect(parseChatActionLine('[action urgent: Pausar]')).toBeNull();
    expect(parseChatActionLine('[action high:   ]')).toBeNull();
    expect(parseChatActionLine('[risk: $168 MXN]')).toBeNull();
  });
});

describe('splitChatActions', () => {
  test('lifts the action lines out and keeps the prose around them', () => {
    const { body, actions } = splitChatActions(
      'Subió 18%.\n\nTe propongo:\n- [action high: Pausar A | −$11]\n- [action low: Probar B]\n\nDetalle final.',
    );
    expect(actions.map((action) => action.text)).toEqual(['Pausar A', 'Probar B']);
    expect(body).toBe('Subió 18%.\n\nTe propongo:\n\nDetalle final.');
  });

  test(`keeps at most ${CHAT_ACTION_MAX} rows; the rest read as plain bullets`, () => {
    const lines = ['a', 'b', 'c', 'd'].map((name) => `[action medium: Hacer ${name} | efecto]`);
    const { body, actions } = splitChatActions(lines.join('\n'));
    expect(actions).toHaveLength(CHAT_ACTION_MAX);
    expect(body).toBe('- Hacer d (efecto)');
  });

  test('an answer with no actions is returned as written', () => {
    expect(splitChatActions('Sin acciones.\n\n- uno\n- dos')).toEqual({
      body: 'Sin acciones.\n\n- uno\n- dos',
      actions: [],
    });
  });
});

describe('stripChatActions', () => {
  test('writes every action line as a plain bullet', () => {
    expect(stripChatActions('Hola\n[action high: Pausar | −$11]')).toBe('Hola\n- Pausar (−$11)');
  });

  test('writes options, notices and posts as plain text too', () => {
    expect(
      stripChatActions(
        [
          '[option: Las dos]',
          '[notice reconnect instagram: Instagram necesita reconectarse.]',
          '[post reel instagram: Un día en Centro | why: TikTok lleva 30 días | when: vie 26]',
        ].join('\n'),
      ),
    ).toBe(
      '- Las dos\n> Instagram necesita reconectarse.\n- Un día en Centro (reel, Instagram, vie 26): TikTok lleva 30 días',
    );
  });
});

describe('option, notice and post lines', () => {
  test('an option is its text', () => {
    expect(parseChatOptionLine('[option: Meta · Tienda en línea]')).toBe('Meta · Tienda en línea');
    expect(parseChatOptionLine('- [option: Las dos]')).toBe('Las dos');
    expect(parseChatOptionLine('Elige [option: una]')).toBeNull();
    expect(parseChatOptionLine('[option:   ]')).toBeNull();
  });

  test('a notice may name the platform to reconnect', () => {
    expect(parseChatNoticeLine('[notice reconnect Instagram: No pude leer Instagram.]')).toEqual({
      text: 'No pude leer Instagram.',
      reconnect: 'instagram',
    });
    expect(parseChatNoticeLine('[notice: Sin datos en diciembre.]')).toEqual({
      text: 'Sin datos en diciembre.',
      reconnect: null,
    });
    expect(parseChatNoticeLine('[notice reconnect myspace: Algo.]')).toEqual({
      text: 'Algo.',
      reconnect: null,
    });
  });

  test('a post reads format, platform, hook, why and when', () => {
    expect(
      parseChatPostLine(
        '[post carrusel instagram: "5 razones" | why: Repite tu mejor Reel | when: lun 22 · 7 pm]',
      ),
    ).toEqual({
      format: 'carousel',
      platform: 'instagram',
      hook: '"5 razones"',
      why: 'Repite tu mejor Reel',
      when: 'lun 22 · 7 pm',
    });
    expect(parseChatPostLine('[post reel tiktok: Un día en Centro | Lleva 30 días]')).toEqual({
      format: 'reel',
      platform: 'tiktok',
      hook: 'Un día en Centro',
      why: 'Lleva 30 días',
      when: null,
    });
    expect(parseChatPostLine('[post meme instagram: Algo]')).toBeNull();
  });
});

describe('splitChatAnswer', () => {
  test('lifts each kind of line in order and keeps the prose', () => {
    const parts = splitChatAnswer(
      [
        '¿De qué cuenta?',
        '',
        '[option: Meta]',
        '[option: Google]',
        '[notice: Uso 7 días.]',
        '[action high: Pausar A | why: Se cansó]',
        '[post reel instagram: Idea]',
      ].join('\n'),
    );
    expect(parts.body).toBe('¿De qué cuenta?');
    expect(parts.options).toEqual(['Meta', 'Google']);
    expect(parts.notices).toEqual([{ text: 'Uso 7 días.', reconnect: null }]);
    expect(parts.actions.map((action) => action.why)).toEqual(['Se cansó']);
    expect(parts.posts.map((post) => post.hook)).toEqual(['Idea']);
  });

  test(`keeps at most ${CHAT_OPTION_MAX} options; the rest read as plain bullets`, () => {
    const lines = ['a', 'b', 'c', 'd', 'e'].map((name) => `[option: ${name}]`);
    const parts = splitChatAnswer(lines.join('\n'));
    expect(parts.options).toHaveLength(CHAT_OPTION_MAX);
    expect(parts.body).toBe('- e');
  });
});

describe('sections', () => {
  test('a heading names a section in either language', () => {
    expect(chatSectionOf('Lo bueno')).toBe('good');
    expect(chatSectionOf('**Qué sigue:**')).toBe('next');
    expect(chatSectionOf('Next steps')).toBe('next');
    expect(chatSectionOf('Detalle')).toBe('detail');
    expect(chatSectionOf('Resumen')).toBeNull();
  });

  test('the detail heading folds what follows it', () => {
    expect(splitChatDetail('Semana mixta.\n\n## Lo bueno\nA\n\n## Detalle\nB\nC')).toEqual({
      open: 'Semana mixta.\n\n## Lo bueno\nA',
      detail: 'B\nC',
    });
    expect(splitChatDetail('Sin detalle.')).toEqual({ open: 'Sin detalle.', detail: '' });
  });
});

describe('figureChangeDirection', () => {
  test.each([
    ['+18%', 'up'],
    ['▲ 18%', 'up'],
    ['-0.7 pp', 'down'],
    ['−4%', 'down'],
    ['0%', 'flat'],
    ['= 0%', 'flat'],
    ['sin dato', null],
  ] as const)('%s → %s', (change, direction) => {
    expect(figureChangeDirection(change)).toBe(direction);
  });
});

describe('prose marks with a change', () => {
  test('a judged figure carries its change after a spaced bar', () => {
    expect(parseProseMarks('Pasó a [risk: $168 MXN | +18%] hoy.')).toEqual([
      { kind: 'text', value: 'Pasó a ' },
      { kind: 'mark', tone: 'risk', value: '$168 MXN', change: '+18%' },
      { kind: 'text', value: ' hoy.' },
    ]);
  });

  test('a mark without a change has no change key; a window never splits', () => {
    expect(parseProseMarks('[positive: $98 MXN]')).toEqual([
      { kind: 'mark', tone: 'positive', value: '$98 MXN' },
    ]);
    expect(parseProseMarks('[window: 8 | 14 dic]')).toEqual([
      { kind: 'mark', tone: 'window', value: '8 | 14 dic' },
    ]);
  });

  test('stripping keeps the change in parentheses', () => {
    expect(stripProseMarks('Pasó a [risk: $168 MXN | +18%] en [window: 7 días].')).toBe(
      'Pasó a $168 MXN (+18%) en 7 días.',
    );
  });
});

describe('dropProcessOpener', () => {
  test('drops a first sentence that only announces a step', () => {
    expect(dropProcessOpener('Voy a revisar tus publicaciones de este mes. Tu mejor post fue A.')).toBe(
      'Tu mejor post fue A.',
    );
    expect(dropProcessOpener("Let me check the campaigns. CPA rose 18%.")).toBe('CPA rose 18%.');
    expect(dropProcessOpener('Reviso el rendimiento.\n\nSubió 18%.')).toBe('Subió 18%.');
  });

  test('keeps an answer that opens with the answer, or that is only the step', () => {
    expect(dropProcessOpener('Subió 18% por un video cansado.')).toBe('Subió 18% por un video cansado.');
    expect(dropProcessOpener('Revisores: 3 personas aprobaron.')).toBe('Revisores: 3 personas aprobaron.');
    expect(dropProcessOpener('Voy a revisarlo.')).toBe('Voy a revisarlo.');
  });
});
