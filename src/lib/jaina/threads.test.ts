import { describe, expect, it } from 'bun:test';
import type { JainaThreadMessage } from '@continuum/contracts';
import { threadToUiMessages } from './threads';
import { jainaTurnFactsOf } from './turnParts';

const row = (
  id: string,
  leg: 'paid' | 'organic',
  role: 'user' | 'assistant',
  content: string,
  extra: Partial<JainaThreadMessage> = {},
): JainaThreadMessage => ({
  id: `${leg}:${id}`,
  threadId: 'thread-1',
  leg,
  role,
  content,
  createdAt: '2026-12-01T10:00:00Z',
  ...extra,
});

describe('threadToUiMessages', () => {
  it("puts both runtimes' rows back as one conversation, each answer marked with its leg", () => {
    const messages = threadToUiMessages({
      threadId: 'thread-1',
      messages: [
        row('1', 'paid', 'user', '¿Cómo van las campañas?'),
        row('2', 'paid', 'assistant', 'Van según lo previsto.'),
        row('3', 'organic', 'user', '¿Qué publico mañana?'),
        row('4', 'organic', 'assistant', 'Te propongo tres publicaciones.', {
          uiCards: [{ type: 'ui.plan_card', data: { planId: 'plan-1' } }, 'not a frame'],
        }),
        row('5', 'organic', 'user', 'approve', { metadata: { silent: true } }),
      ],
    });
    expect(messages.map((message) => [message.id, message.role])).toEqual([
      ['paid:1', 'user'],
      ['paid:2', 'assistant'],
      ['organic:3', 'user'],
      ['organic:4', 'assistant'],
      ['organic:5', 'user'],
    ]);
    const paidFacts = jainaTurnFactsOf(messages[1]?.parts ?? []);
    expect(paidFacts.route?.legs).toEqual(['paid']);
    const organicFacts = jainaTurnFactsOf(messages[3]?.parts ?? []);
    expect(organicFacts.route?.legs).toEqual(['organic']);
    expect(organicFacts.organic).toEqual([
      { partId: 'organic:organic:4:0', type: 'ui.plan_card', data: { planId: 'plan-1' } },
    ]);
    expect(messages[3]?.parts).toContainEqual({
      type: 'text',
      text: 'Te propongo tres publicaciones.',
    });
    expect(messages[4]?.metadata).toEqual({ silent: true });
  });

  it("lays the paid runtime's own reload over its answers when both hold the same number", () => {
    const thread = {
      threadId: 'thread-1',
      messages: [
        row('1', 'paid', 'user', 'q1'),
        row('2', 'paid', 'assistant', 'texto guardado'),
        row('3', 'organic', 'user', 'q2'),
        row('4', 'organic', 'assistant', 'orgánico'),
      ],
    };
    const rich = [
      { id: 'u', role: 'user', parts: [{ type: 'text', text: 'q1' }] },
      {
        id: 'a',
        role: 'assistant',
        parts: [
          { type: 'tool-get_campaigns', state: 'output-available' },
          { type: 'text', text: 'texto con sus partes' },
        ],
      },
    ];
    const overlaid = threadToUiMessages(thread, rich);
    expect(overlaid[1]?.parts.slice(1)).toEqual(rich[1]?.parts as never);
    expect(overlaid[3]?.parts).toContainEqual({ type: 'text', text: 'orgánico' });

    // A partial reload is never paired with the wrong question: the stored text stays.
    const partial = threadToUiMessages(thread, [...rich, rich[1] as never]);
    expect(partial[1]?.parts).toContainEqual({ type: 'text', text: 'texto guardado' });
  });

  it('keeps who asked a question a teammate asked; the reader’s own questions carry nothing', () => {
    const messages = threadToUiMessages({
      threadId: 'thread-1',
      messages: [
        row('1', 'organic', 'user', '¿Qué reels grabamos?', { author: { name: 'Ana' } }),
        row('2', 'organic', 'assistant', 'Dos reels.'),
        row('3', 'paid', 'user', '¿Y el gasto?'),
        row('4', 'organic', 'user', 'approve', { metadata: { silent: true }, author: { name: null } }),
      ],
    });
    expect(messages.map((message) => message.metadata)).toEqual([
      { author: { name: 'Ana' } },
      undefined,
      undefined,
      { silent: true, author: { name: null } },
    ]);
  });

  it('is empty for an empty thread', () => {
    expect(threadToUiMessages({ threadId: 'thread-1', messages: [] })).toEqual([]);
  });
});
