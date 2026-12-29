import { describe, expect, test } from 'bun:test';
import { creativeProposalSchema } from '../organic/creative-workspace';
import {
  CREATIVE_PROPOSAL_FRAME_STATUSES,
  creativeProposalFrameDataSchema,
  organicStreamFrameSchema,
} from '../streaming/organic';
import { jainaChatContextSchema } from './jaina-chat';
import {
  JAINA_LEAD_TEXT_PART_ID,
  JAINA_ORGANIC_CARD_FRAME_TYPES,
  JAINA_ORGANIC_STUDIO_FRAME_TYPES,
  JAINA_LEG_PLAN,
  JAINA_STUDIO_TURN_QUERY_MAX,
  JAINA_TURN_QUERY_MAX,
  jainaLegPartSchema,
  jainaPlanRequiredPartSchema,
  jainaRoutePartSchema,
  jainaSubscribeHref,
  jainaThreadMessagesPath,
  jainaThreadMessagesResponseSchema,
  jainaTurnRequestSchema,
  pinnedJainaLeg,
} from './jaina-turn';

const BRAND = '00000000-0000-4000-8000-0000000000b1';

describe('jainaTurnRequestSchema', () => {
  test('a brand-level turn needs no ad account', () => {
    const parsed = jainaTurnRequestSchema.parse({
      query: '¿cómo vamos esta semana?',
      context: { brandId: BRAND, dataScope: { level: 'brand' } },
    });
    expect(parsed.context.adAccountId).toBeUndefined();
    expect(pinnedJainaLeg(parsed)).toBeNull();
  });

  test('an account scope may name organic platforms (the paid-only refine does not apply)', () => {
    const parsed = jainaTurnRequestSchema.safeParse({
      query: 'posts de instagram',
      context: {
        brandId: BRAND,
        dataScope: {
          schemaVersion: 1,
          accounts: [
            { platform: 'instagram', accountId: '1789' },
            { platform: 'meta', accountId: 'act_1' },
          ],
        },
      },
    });
    expect(parsed.success).toBe(true);
  });

  test('protocol fields pin the leg', () => {
    const paid = jainaTurnRequestSchema.parse({
      query: 'ok',
      context: { brandId: BRAND },
      tool_action: { decision: 'approve', approval_id: 'a1', tool_call_id: 't1' },
    });
    expect(pinnedJainaLeg(paid)).toBe('paid');
    const organic = jainaTurnRequestSchema.parse({
      query: 'ok',
      context: { brandId: BRAND },
      approvals: [{ id: 'ap1', approved: true }],
    });
    expect(pinnedJainaLeg(organic)).toBe('organic');
  });

  test('a turn cannot answer both legs, nor contradict its own pin', () => {
    expect(
      jainaTurnRequestSchema.safeParse({
        query: 'ok',
        context: { brandId: BRAND },
        tool_action: { decision: 'approve', approval_id: 'a1', tool_call_id: 't1' },
        approvals: [{ id: 'ap1', approved: true }],
      }).success,
    ).toBe(false);
    expect(
      jainaTurnRequestSchema.safeParse({
        query: 'ok',
        context: { brandId: BRAND },
        leg: 'organic',
        tool_action: { decision: 'approve', approval_id: 'a1', tool_call_id: 't1' },
      }).success,
    ).toBe(false);
  });
});

describe('the Organic studio on the facade', () => {
  const ROOM = '00000000-0000-4000-8000-0000000000c1';

  test('a turn carries the Canvas room on screen and the studio account scopes', () => {
    const parsed = jainaTurnRequestSchema.parse({
      query: 'hazme tres variaciones',
      context: {
        brandId: BRAND,
        sessionId: 's1',
        canvasRoom: { roomId: ROOM, selection: ['node-1'] },
        organic: {
          platformAccountIds: { instagram: 'ig-1' },
          postingAccountIds: {},
          accountLabels: { 'ig-1': '@brand · Instagram' },
          selectedDates: ['2026-12-31'],
          documentScopeKey: 'scope-1',
        },
      },
    });
    expect(parsed.context.canvasRoom).toEqual({ roomId: ROOM, selection: ['node-1'] });
    expect(parsed.context.organic?.postingAccountIds).toEqual({});
    expect(pinnedJainaLeg(parsed)).toBeNull();
  });

  test('a room with no selection reads as none selected; a room id must be a room id', () => {
    const parsed = jainaTurnRequestSchema.parse({
      query: 'ok',
      context: { brandId: BRAND, canvasRoom: { roomId: ROOM } },
    });
    expect(parsed.context.canvasRoom?.selection).toEqual([]);
    expect(
      jainaTurnRequestSchema.safeParse({
        query: 'ok',
        context: { brandId: BRAND, canvasRoom: { roomId: 'room one' } },
      }).success,
    ).toBe(false);
    expect(
      jainaTurnRequestSchema.safeParse({
        query: 'ok',
        context: { brandId: BRAND, organic: { postingAccountIds: {}, unknownField: true } },
      }).success,
    ).toBe(false);
  });

  test('a Canvas proposal and a video review cross to every chat; the studio’s own frames only to it', () => {
    const cards: readonly string[] = JAINA_ORGANIC_CARD_FRAME_TYPES;
    const studio: readonly string[] = JAINA_ORGANIC_STUDIO_FRAME_TYPES;
    expect(cards).toContain('ui.creative_proposal');
    expect(cards).toContain('ui.video_review');
    for (const type of ['agent.chat_started', 'agent.run_started', 'ui.media_strip', 'media.search_results']) {
      expect(studio).toContain(type);
      expect(cards).not.toContain(type);
    }
  });

  test('ui.creative_proposal names a proposal and parses as an organic frame', () => {
    const data = {
      sessionId: 's1',
      roomId: ROOM,
      proposalId: '00000000-0000-4000-8000-0000000000d1',
      revision: 1,
      status: 'proposed',
      title: 'Three posts for Thursday',
      slots: 3,
      worstCaseMinor: 120,
      currency: 'USD',
    };
    expect(creativeProposalFrameDataSchema.parse(data).revision).toBe(1);
    expect(organicStreamFrameSchema.safeParse({ type: 'ui.creative_proposal', data }).success).toBe(
      true,
    );
    expect(
      creativeProposalFrameDataSchema.safeParse({ ...data, revision: 0 }).success,
    ).toBe(false);
  });

  test('a studio turn may carry up to 32,000 characters; any other chat keeps 8,000', () => {
    const long = 'a'.repeat(JAINA_TURN_QUERY_MAX + 1);
    expect(jainaTurnRequestSchema.safeParse({ query: long, context: { brandId: BRAND } }).success).toBe(
      false,
    );
    expect(
      jainaTurnRequestSchema.safeParse({ query: long, context: { brandId: BRAND, organic: {} } })
        .success,
    ).toBe(true);
    expect(
      jainaTurnRequestSchema.safeParse({
        query: 'a'.repeat(JAINA_STUDIO_TURN_QUERY_MAX + 1),
        context: { brandId: BRAND, organic: {} },
      }).success,
    ).toBe(false);
    const refused = jainaTurnRequestSchema.safeParse({ query: long, context: { brandId: BRAND } });
    expect(refused.success ? [] : refused.error.issues.map((issue) => issue.path.join('.'))).toEqual(
      ['query'],
    );
  });

  test('a thread page names the cursor of the older page; an older reader ignores it', () => {
    const page = {
      threadId: 't1',
      title: null,
      legs: ['organic', 'paid'],
      messages: [],
    };
    expect(jainaThreadMessagesResponseSchema.parse(page).nextCursor).toBeUndefined();
    expect(
      jainaThreadMessagesResponseSchema.parse({ ...page, nextCursor: '2026-12-28T10:00:00Z' })
        .nextCursor,
    ).toBe('2026-12-28T10:00:00Z');
    expect(jainaThreadMessagesResponseSchema.parse({ ...page, nextCursor: null }).nextCursor).toBeNull();
  });

  test("another person's question names who asked; the reader's own carries no author", () => {
    const row = {
      id: 'organic:1',
      threadId: 't1',
      leg: 'organic',
      role: 'user',
      content: 'q',
      createdAt: '2026-12-28T10:00:00Z',
    };
    const page = { threadId: 't1', title: null, legs: ['organic'] };
    const read = jainaThreadMessagesResponseSchema.parse({
      ...page,
      messages: [row, { ...row, id: 'organic:2', author: { name: 'Ana' } }, { ...row, id: 'organic:3', author: { name: null } }],
    });
    expect(read.messages.map((message) => message.author)).toEqual([
      undefined,
      { name: 'Ana' },
      { name: null },
    ]);
    expect(
      jainaThreadMessagesResponseSchema.safeParse({ ...page, messages: [{ ...row, author: { name: '' } }] })
        .success,
    ).toBe(false);
  });

  test('the frame statuses are the proposal statuses', () => {
    expect([...CREATIVE_PROPOSAL_FRAME_STATUSES]).toEqual([
      ...creativeProposalSchema.shape.status.options,
    ]);
  });
});

describe('stream parts', () => {
  test('route, leg and plan parts parse', () => {
    expect(
      jainaRoutePartSchema.parse({
        threadId: 't1',
        mode: 'mixed',
        legs: ['paid', 'organic'],
        gated: [],
        reason: { es: 'Pauta y orgánico', en: 'Paid and organic' },
        confidence: 0.8,
        classifierMs: 0.4,
      }).mode,
    ).toBe('mixed');
    expect(
      jainaLegPartSchema.parse({
        leg: 'organic',
        status: 'done',
        sessionId: 't1',
        position: 'lead',
      }).position,
    ).toBe('lead');
    const plan = jainaPlanRequiredPartSchema.parse({
      leg: 'organic',
      product: 'organic_agent',
      planCode: JAINA_LEG_PLAN.organic.code,
      planName: JAINA_LEG_PLAN.organic.name,
      locale: 'es',
      text: 'Eso lo responde Organic Plus.',
      action: { kind: 'subscribe', href: jainaSubscribeHref('organic_agent') },
    });
    expect(plan.action.href).toBe('/settings?section=billing&need=organic_agent');
  });

  test('the route part carries the modules the facade places (speed S2)', () => {
    const route = jainaRoutePartSchema.parse({
      threadId: 't1',
      mode: 'paid',
      legs: ['paid'],
      gated: [],
      reason: { es: 'Pregunta de pauta.', en: 'A paid question.' },
      confidence: 0.9,
      classifierMs: 0.3,
      placed: [{ type: 'paid-meta-account-kpis', from: 'prior' }],
    });
    expect(route.placed?.[0]?.from).toBe('prior');
    expect(JAINA_LEAD_TEXT_PART_ID).toBe('lead');
    expect(() =>
      jainaRoutePartSchema.parse({ ...route, placed: [{ type: 'x', from: 'guess' }] }),
    ).toThrow();
  });

  test('thread paths are encoded', () => {
    expect(jainaThreadMessagesPath('mcp_a/b')).toBe('/api/jaina/chat/threads/mcp_a%2Fb/messages');
  });
});

describe('jainaChatContextSchema.threadCarryover', () => {
  test('carries the other leg’s turns, bounded', () => {
    const base = { adAccountId: 'act_1', brandId: BRAND };
    expect(jainaChatContextSchema.safeParse({ ...base, threadCarryover: 'x' }).success).toBe(true);
    expect(
      jainaChatContextSchema.safeParse({ ...base, threadCarryover: 'x'.repeat(4001) }).success,
    ).toBe(false);
  });
});

describe('jainaChatContextSchema.lead', () => {
  test('carries the modules the facade already placed, at most four', () => {
    const base = { adAccountId: 'act_1', brandId: BRAND };
    const placed = { type: 'paid-meta-account-kpis', params: { range: 'last_7d' } };
    expect(jainaChatContextSchema.safeParse({ ...base, lead: { placed: [placed] } }).success).toBe(
      true,
    );
    expect(
      jainaChatContextSchema.safeParse({ ...base, lead: { placed: Array(5).fill(placed) } })
        .success,
    ).toBe(false);
  });
});
