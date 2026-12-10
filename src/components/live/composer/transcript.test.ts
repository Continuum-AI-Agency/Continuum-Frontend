import { describe, expect, it } from 'bun:test';
import { parseAskDetail, parseRecipeLine } from './events';
import {
  type ChatLine,
  canvasBaseline,
  jainaAnswer,
  jainaTurnCount,
  lastAgentOf,
  organicAnswer,
  organicTurnCount,
  turnModuleIds,
} from './transcript';

const jainaMessages = [
  { role: 'user', parts: [{ type: 'text', text: 'q1' }] },
  { role: 'assistant', parts: [{ type: 'tool-get_campaigns' }, { type: 'text', text: 'a1' }] },
  { role: 'user', parts: [{ type: 'text', text: 'approve' }], metadata: { silent: true } },
  {
    role: 'assistant',
    parts: [
      { type: 'dynamic-tool', toolName: 'paid_manage' },
      { type: 'text', text: ' done' },
    ],
  },
  { role: 'user', parts: [{ type: 'text', text: 'q2' }] },
];

describe('jainaAnswer', () => {
  it('reads the answer after the n-th visible user message, through silent approvals', () => {
    const first = jainaAnswer(jainaMessages, 0, { busy: false, isLastTurn: false });
    expect(first).toEqual({
      text: 'a1 done',
      tools: ['get_campaigns', 'paid_manage'],
      streaming: false,
    });
    expect(jainaTurnCount(jainaMessages)).toBe(2);
  });

  it('is empty while the latest turn streams, and null before its user message lands', () => {
    expect(jainaAnswer(jainaMessages, 1, { busy: true, isLastTurn: true })).toEqual({
      text: '',
      tools: [],
      streaming: true,
    });
    expect(jainaAnswer(jainaMessages, 2, { busy: false, isLastTurn: true })).toBeNull();
  });
});

describe('organicAnswer', () => {
  const messages = [
    { id: 'u1', role: 'user', content: 'q1' },
    { id: 'a1', role: 'assistant', content: 'answer', toolCalls: [{ toolName: 'getTopPosts' }] },
    { id: 'u2', role: 'user', content: 'q2' },
    { id: 'a2', role: 'assistant', content: '', error: 'boom' },
  ];
  it('slices per user turn and carries tools, streaming and errors', () => {
    expect(organicAnswer(messages, 0, null)).toEqual({
      text: 'answer',
      tools: ['getTopPosts'],
      streaming: false,
    });
    expect(organicAnswer(messages, 1, 'a2')).toEqual({
      text: '',
      tools: [],
      streaming: true,
      error: 'boom',
    });
    expect(organicTurnCount(messages)).toBe(2);
  });
});

describe('lastAgentOf', () => {
  it('is the last turn that reached an agent', () => {
    const turn = (agent: 'jaina' | 'organic' | null, status: 'sent' | 'failed' | 'asking') => ({
      kind: 'turn' as const,
      id: `${agent}-${status}`,
      text: 'x',
      agent,
      routing: null,
      picked: false,
      status,
      agentIndex: 0,
    });
    const lines: ChatLine[] = [
      turn('jaina', 'sent'),
      turn('organic', 'failed'),
      turn(null, 'asking'),
    ];
    expect(lastAgentOf(lines)).toBe('jaina');
    expect(lastAgentOf([])).toBeUndefined();
  });
});

describe('event details', () => {
  const selection = {
    brandId: '00000000-0000-4000-8000-200000000002',
    moduleId: 'm',
    type: 'paid-top-campaigns',
    title: 'Campañas principales',
    params: {},
    elements: [{ kind: 'row', label: 'NORTE // FEBRERO 2026' }],
    surface: 'web',
  };
  it('takes the typed text, else the selection question, and refuses a bad selection', () => {
    expect(parseAskDetail({ selection, text: ' ¿por qué? ' })?.text).toBe('¿por qué?');
    expect(
      parseAskDetail({ selection: { ...selection, question: 'y esto' }, text: '' })?.text,
    ).toBe('y esto');
    expect(parseAskDetail({ selection, text: '' })).toBeNull();
    expect(parseAskDetail({ selection: { ...selection, elements: [] }, text: 'x' })).toBeNull();
  });
  it('keeps change/undo lines and drops needs-agent hand-offs', () => {
    const note = { es: 'Cambió', en: 'Changed' };
    expect(parseRecipeLine({ moduleId: 'm', brandId: 'b', kind: 'undone', note })).toEqual({
      moduleId: 'm',
      brandId: 'b',
      note,
    });
    expect(parseRecipeLine({ moduleId: 'm', brandId: 'b', kind: 'needs_agent', note })).toBeNull();
    expect(
      parseRecipeLine({ moduleId: 'm', brandId: 'b', kind: 'changed', note: { es: '', en: '' } }),
    ).toBeNull();
  });
});

describe('turnModuleIds', () => {
  const mod = (
    id: string,
    seq: number,
    sessionId: string | null,
    origin: 'jaina' | 'mcp' | 'system' = sessionId ? 'jaina' : 'system',
  ) => ({
    id,
    seq,
    origin,
    state: 'active' as const,
    sessionRef: sessionId ? { agent: 'jaina' as const, sessionId } : null,
    spec: { tool: 't', args: {} },
  });

  it("names what the session's turn placed and what it updated, never another conversation's", () => {
    const baseline = canvasBaseline([
      mod('untouched', 3, 's1'),
      mod('updated', 1, 's1'),
      mod('folded', 7, 'claude', 'mcp'),
      mod('claude', 2, 'claude', 'mcp'),
    ]);
    const now = [
      mod('untouched', 3, 's1'),
      mod('updated', 2, 's1'),
      // A Jaina read folded into a module a Claude conversation had placed: Jaina wrote it last.
      mod('folded', 8, 'claude', 'jaina'),
      mod('new', 1, 's1'),
      mod('claude', 3, 'claude', 'mcp'),
      mod('other', 1, 's2', 'mcp'),
      mod('agentless', 1, null),
    ];
    expect(turnModuleIds(now, 's1', baseline)).toEqual(['updated', 'folded', 'new']);
  });

  it('drops a removed module', () => {
    const removed = { ...mod('gone', 1, 's1'), state: 'removed' as const };
    expect(turnModuleIds([removed], 's1', {})).toEqual([]);
  });
});
