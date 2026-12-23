import { describe, expect, test } from 'bun:test';
import { jainaChatContextSchema } from './jaina-chat';
import {
  JAINA_LEAD_TEXT_PART_ID,
  JAINA_LEG_PLAN,
  jainaLegPartSchema,
  jainaPlanRequiredPartSchema,
  jainaRoutePartSchema,
  jainaSubscribeHref,
  jainaThreadMessagesPath,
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
