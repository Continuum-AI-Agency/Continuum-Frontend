import { describe, expect, it } from 'bun:test';
import type { JainaTurnUIMessage } from '@/hooks/useJainaTurnChat';
import { type ChatHistory, turnsOfHistory } from './restore';

const message = (role: 'user' | 'assistant', text: string, silent = false) =>
  ({
    id: `${role}:${text}`,
    role,
    parts: [{ type: 'text', text }],
    ...(silent ? { metadata: { silent: true } } : {}),
  }) as unknown as JainaTurnUIMessage;

describe('turnsOfHistory', () => {
  it("puts a thread's questions back in the order they were asked, each at its own index", () => {
    // One thread holds both runtimes' turns, already in the order they were written.
    const history: ChatHistory = {
      messages: [
        message('user', '¿Cuánto gastamos?'),
        message('assistant', 'a1'),
        message('user', '¿Qué post funcionó?'),
        message('assistant', 'o1'),
        message('user', 'approve', true),
        message('assistant', 'done'),
        message('user', 'Quita la tendencia'),
      ],
    };
    const turns = turnsOfHistory(history);
    expect(turns.map((turn) => [turn.index, turn.text])).toEqual([
      [0, '¿Cuánto gastamos?'],
      [1, '¿Qué post funcionó?'],
      [2, 'Quita la tendencia'],
    ]);
    expect(turns.every((turn) => turn.restored && turn.status === 'sent')).toBe(true);
    expect(turns.some((turn) => 'agent' in turn)).toBe(false);
  });

  it('says who asked a question a teammate asked in the shared thread', () => {
    const asked = (text: string, metadata?: unknown) =>
      ({ ...message('user', text), ...(metadata ? { metadata } : {}) }) as JainaTurnUIMessage;
    const turns = turnsOfHistory({
      messages: [
        asked('¿Qué reels grabamos?', { author: { name: 'Ana' } }),
        message('assistant', 'Dos reels.'),
        asked('¿Quién más?', { author: { name: null } }),
        asked('¿Y el gasto?'),
      ],
    });
    expect(turns.map((turn) => turn.author)).toEqual([{ name: 'Ana' }, { name: null }, undefined]);
    expect('author' in turns[2]!).toBe(false);
  });

  it('is empty for a thread nobody wrote in', () => {
    expect(turnsOfHistory({ messages: [] })).toEqual([]);
  });
});
