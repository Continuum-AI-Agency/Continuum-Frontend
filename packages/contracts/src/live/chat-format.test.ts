import { describe, expect, test } from 'bun:test';
import { parseProseMarks, stripProseMarks } from '../streaming/jaina-report';
import {
  CHAT_ACTION_MAX,
  figureChangeDirection,
  parseChatActionLine,
  splitChatActions,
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
    });
  });

  test('an action with no impact, behind a bullet or a number', () => {
    expect(parseChatActionLine('- [action low: Probar un creativo nuevo]')).toEqual({
      priority: 'low',
      text: 'Probar un creativo nuevo',
      impact: null,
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
