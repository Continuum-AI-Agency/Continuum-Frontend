import { describe, expect, it } from 'bun:test';
import type { JainaUIMessage } from '@continuum/contracts';
import type { OrganicSessionMessage } from '@/lib/organic/agent-sessions';
import { type ChatHistory, turnsOfHistory } from './restore';

const jaina = (role: 'user' | 'assistant', text: string, silent = false) =>
  ({
    id: `${role}:${text}`,
    role,
    parts: [{ type: 'text', text }],
    ...(silent ? { metadata: { silent: true } } : {}),
  }) as unknown as JainaUIMessage;

const organic = (role: 'user' | 'assistant', content: string, createdAt: string) =>
  ({ id: content, sessionId: 's', role, content, createdAt }) as OrganicSessionMessage;

describe('turnsOfHistory', () => {
  it("puts both agents' turns back in the order they were asked, each at its own index", () => {
    const history: ChatHistory = {
      jaina: [
        jaina('user', '¿Cuánto gastamos?'),
        jaina('assistant', 'a1'),
        jaina('user', 'approve', true),
        jaina('user', 'Quita la tendencia'),
      ],
      jainaTimes: ['2026-12-11T10:00:00Z', '2026-12-11T10:05:00Z'],
      organic: [
        organic('user', '¿Qué post funcionó?', '2026-12-11T10:02:00Z'),
        organic('assistant', 'o1', '2026-12-11T10:02:30Z'),
      ],
    };
    const turns = turnsOfHistory(history);
    expect(turns.map((turn) => [turn.agent, turn.agentIndex, turn.text])).toEqual([
      ['jaina', 0, '¿Cuánto gastamos?'],
      ['organic', 0, '¿Qué post funcionó?'],
      ['jaina', 1, 'Quita la tendencia'],
    ]);
    expect(turns.every((turn) => turn.restored && turn.status === 'sent')).toBe(true);
  });

  it("keeps one agent's order when the times are not known", () => {
    const turns = turnsOfHistory({
      jaina: [jaina('user', 'uno'), jaina('assistant', 'x'), jaina('user', 'dos')],
      jainaTimes: [],
      organic: [],
    });
    expect(turns.map((turn) => turn.text)).toEqual(['uno', 'dos']);
  });

  it('is empty for a session nobody answered', () => {
    expect(turnsOfHistory({ jaina: [], jainaTimes: [], organic: [] })).toEqual([]);
  });
});
