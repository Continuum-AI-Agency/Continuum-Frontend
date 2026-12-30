import { describe, expect, it } from 'bun:test';
import { parseAskDetail, parseRecipeLine } from './events';
import { jainaAnswer, jainaTurnCount, lastLegOfTranscript, turnModuleIds } from './transcript';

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
      pending: [],
      streaming: true,
    });
    expect(jainaAnswer(jainaMessages, 2, { busy: false, isLastTurn: true })).toBeNull();
  });
});

const route = (legs: string[], mode = legs.length === 2 ? 'mixed' : (legs[0] ?? 'gated')) => ({
  type: 'data-jaina-route',
  id: 'route',
  data: {
    threadId: 't1',
    mode,
    legs,
    gated: legs.length === 0 ? ['organic'] : [],
    reason: { es: 'r', en: 'r' },
    confidence: 1,
    classifierMs: 0,
  },
});
const legPart = (leg: string, status: string, position: string | null = null) => ({
  type: 'data-jaina-leg',
  id: `leg:${leg}`,
  data: { leg, status, sessionId: 't1', position },
});

describe("jainaAnswer — the facade's parts", () => {
  it('carries what the facade said about the turn: its route, its legs, a plan, organic cards', () => {
    const messages = [
      { role: 'user', parts: [{ type: 'text', text: 'q' }] },
      {
        role: 'assistant',
        parts: [
          route(['paid', 'organic']),
          legPart('paid', 'running', 'lead'),
          { type: 'text', text: 'a' },
          legPart('paid', 'done', 'lead'),
          legPart('organic', 'failed', 'append'),
          {
            type: 'data-jaina-organic',
            id: 'organic:e1',
            data: { type: 'ui.plan_card', data: { planId: 'p' } },
          },
        ],
      },
    ];
    const answer = jainaAnswer(messages, 0, { busy: false, isLastTurn: true });
    expect(answer?.text).toBe('a');
    expect(answer?.facts?.route?.legs).toEqual(['paid', 'organic']);
    // A leg part replaced in place: the latest status of each leg.
    expect(answer?.facts?.legs.map((leg) => [leg.leg, leg.status])).toEqual([
      ['paid', 'done'],
      ['organic', 'failed'],
    ]);
    expect(answer?.facts?.organic.map((frame) => [frame.partId, frame.type])).toEqual([
      ['organic:e1', 'ui.plan_card'],
    ]);
  });

  it('has no facts for an answer the facade did not write (a paid reload)', () => {
    const answer = jainaAnswer(jainaMessages, 0, { busy: false, isLastTurn: false });
    expect(answer?.facts).toBeUndefined();
  });
});

describe('jainaAnswer — the calls a turn read', () => {
  const read = (state: string, data: unknown, type = 'tool-call_library') => ({
    type,
    state,
    output: { ok: true, data, meta: {} },
  });

  it('names a call a `call_library` read returned whole, once', () => {
    const call = { call_id: '00000000-0000-4000-8000-000000000005', title: 'Revisión mensual' };
    const messages = [
      { role: 'user', parts: [{ type: 'text', text: 'q' }] },
      {
        role: 'assistant',
        parts: [
          read('output-available', call),
          read('output-available', call),
          {
            type: 'dynamic-tool',
            toolName: 'call_library',
            state: 'output-available',
            output: { ok: true, data: { call_id: 'x', title: 'Kickoff' } },
          },
          { type: 'text', text: 'a' },
        ],
      },
    ];
    const answer = jainaAnswer(messages, 0, { busy: false, isLastTurn: true });
    expect(answer?.callTitles).toEqual(['Revisión mensual', 'Kickoff']);
    expect(answer?.tools).toEqual(['call_library']);
  });

  it('names none for a read still running, a list or search, or another tool', () => {
    const messages = [
      { role: 'user', parts: [{ type: 'text', text: 'q' }] },
      {
        role: 'assistant',
        parts: [
          read('input-available', { call_id: 'c', title: 'Running' }),
          read('output-available', { calls: [{ call_id: 'c', title: 'Listed' }] }),
          read('output-available', { call_id: 'c', title: 'Other' }, 'tool-get_campaigns'),
          { type: 'text', text: 'a' },
        ],
      },
    ];
    expect(jainaAnswer(messages, 0, { busy: false, isLastTurn: true })?.callTitles).toBeUndefined();
  });
});

describe('lastLegOfTranscript', () => {
  it('is the leg that led the last answer, read off the transcript', () => {
    expect(
      lastLegOfTranscript([
        { role: 'user', parts: [{ type: 'text', text: 'q1' }] },
        { role: 'assistant', parts: [route(['organic']), legPart('organic', 'done')] },
        { role: 'user', parts: [{ type: 'text', text: 'q2' }] },
        {
          role: 'assistant',
          parts: [
            route(['paid', 'organic']),
            legPart('organic', 'done', 'append'),
            legPart('paid', 'done', 'lead'),
          ],
        },
      ]),
    ).toBe('paid');
  });

  it('skips answers with no facade part, and is undefined for a new conversation', () => {
    expect(
      lastLegOfTranscript([
        { role: 'assistant', parts: [route(['organic']), legPart('organic', 'done')] },
        { role: 'assistant', parts: [{ type: 'text', text: 'paid reload' }] },
      ]),
    ).toBe('organic');
    expect(lastLegOfTranscript([])).toBeUndefined();
  });
});

describe('event details', () => {
  const selection = {
    brandId: '00000000-0000-4000-8000-00000000b001',
    moduleId: 'm',
    type: 'paid-top-campaigns',
    title: 'Campañas principales',
    params: {},
    elements: [{ kind: 'row', label: 'Campaign A' }],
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
    extra: { turn?: number; params?: Record<string, string> } = {},
  ) =>
    ({
      id,
      seq,
      origin,
      type: 'paid-top-campaigns',
      params: extra.params ?? {},
      envelope: { status: 'missing', reasonCode: 'no_integration', source: { surface: 'mcp' } },
      turn: extra.turn ?? 1,
      state: 'active' as const,
      sessionRef: sessionId ? { agent: 'jaina' as const, sessionId } : null,
      spec: { tool: 't', args: {} },
    }) as never;

  it("names what the session's turn placed and what it updated, never another conversation's", () => {
    const before = [
      mod('untouched', 3, 's1'),
      mod('updated', 1, 's1'),
      mod('folded', 7, 'claude', 'mcp'),
      mod('claude', 2, 'claude', 'mcp'),
      mod('aged', 4, 's1'),
    ];
    const now = [
      mod('untouched', 3, 's1'),
      mod('updated', 2, 's1', 'jaina', { turn: 2 }),
      // A Jaina read folded into a module a Claude conversation had placed: Jaina wrote it last.
      mod('folded', 8, 'claude', 'jaina', { params: { range: 'last_14d' } }),
      mod('new', 1, 's1'),
      mod('claude', 3, 'claude', 'mcp'),
      mod('other', 1, 's2', 'mcp'),
      mod('agentless', 1, null),
      // The layout rewrote it (a new turn aged it): the same turn, the same read.
      mod('aged', 9, 's1'),
    ];
    expect(turnModuleIds(now, 's1', before)).toEqual(['updated', 'folded', 'new']);
  });

  it('drops a removed module', () => {
    const removed = { ...(mod('gone', 1, 's1') as object), state: 'removed' as const } as never;
    expect(turnModuleIds([removed], 's1', [])).toEqual([]);
  });
});

describe('jainaAnswer — a reloaded report answer', () => {
  it('reads its prose from the report when no text streamed', () => {
    const messages = [
      { role: 'user', parts: [{ type: 'text', text: 'q' }] },
      {
        role: 'assistant',
        parts: [
          { type: 'data-jaina-report-meta', data: { executive_summary: 'Gastamos lo previsto.' } },
          {
            type: 'data-jaina-report-block',
            data: {
              category: 'live_module',
              canvas_module_id: '00000000-0000-4000-8000-0000000000a1',
            },
          },
        ],
      },
    ];
    expect(jainaAnswer(messages, 0, { busy: false, isLastTurn: true })).toMatchObject({
      text: 'Gastamos lo previsto.',
      placed: ['00000000-0000-4000-8000-0000000000a1'],
    });
  });
});

// A question Jaina asked back reached the Live chat as nothing: the chat read only the text, and
// the campaign builder's question travels as a clarification part.
describe('jainaAnswer — a question asked back', () => {
  const asked = (parts: unknown[]) => [
    { role: 'user', parts: [{ type: 'text', text: 'Armemos una campaña de mensajes' }] },
    { role: 'assistant', parts },
  ];

  it("reads the builder's question and its answers off the clarification part", () => {
    const messages = asked([
      { type: 'text', text: 'Antes de proponerla necesito un dato.' },
      {
        type: 'data-jaina-clarification',
        id: 'run-1:clarification',
        data: {
          clarification: {
            id: 'clar_scaffold_1',
            question: '¿Qué presupuesto diario le damos a la campaña?',
            requested_at: '2026-12-01T00:00:00.000Z',
            source_scope: 'core',
            source_agent: 'Jaina_scaffold_planner',
            choices: ['Decide tú lo que falte'],
          },
        },
      },
    ]);
    expect(jainaAnswer(messages, 0, { busy: false, isLastTurn: true })?.clarification).toEqual({
      question: '¿Qué presupuesto diario le damos a la campaña?',
      options: ['Decide tú lo que falte'],
    });
  });

  it("reads a report's follow-ups only when they ask for input", () => {
    const followUps = ['¿Cuál es el presupuesto total?', '¿Qué creativos usamos?'];
    const marked = asked([
      {
        type: 'data-jaina-report-meta',
        data: {
          executive_summary: 'Para armarla me faltan dos datos.',
          follow_up_questions: followUps,
          follow_ups_ask_for_input: true,
        },
      },
    ]);
    expect(jainaAnswer(marked, 0, { busy: false, isLastTurn: true })?.clarification).toEqual({
      question: null,
      options: followUps,
    });
    const suggestions = asked([
      {
        type: 'data-jaina-report-meta',
        data: { executive_summary: 'Vamos bien.', follow_up_questions: followUps },
      },
    ]);
    expect(
      jainaAnswer(suggestions, 0, { busy: false, isLastTurn: true })?.clarification,
    ).toBeUndefined();
  });
});
