import { describe, expect, it } from 'bun:test';
import { buildJainaTurnRequest, jainaTurnLocaleOf, weekStartIso } from './turnRequest';

const BRAND = '00000000-0000-4000-8000-00000000b001';
const CANVAS = '00000000-0000-4000-8000-0000000000c1';

describe('buildJainaTurnRequest', () => {
  it('builds the facade request with no leg: the facade decides who answers', () => {
    const request = buildJainaTurnRequest({
      query: '¿Cómo vamos?',
      brandId: BRAND,
      sessionId: 'thread-1',
      timezone: 'America/Mexico_City',
      locale: 'es',
      live: { canvasId: CANVAS, locale: 'es' },
      adAccountId: 'act_1',
      weekStart: '2026-12-21',
      lastLeg: 'paid',
    });
    expect(request).toEqual({
      query: '¿Cómo vamos?',
      context: {
        brandId: BRAND,
        sessionId: 'thread-1',
        timezone: 'America/Mexico_City',
        locale: 'es',
        live: { canvasId: CANVAS, locale: 'es' },
        adAccountId: 'act_1',
        weekStart: '2026-12-21',
      },
      lastLeg: 'paid',
    });
    expect('leg' in request).toBe(false);
  });

  it("carries the old chat task a «Proponer de nuevo» turn asks Jaina to propose again", () => {
    const OLD = '00000000-0000-4000-8000-0000000000d1';
    const request = buildJainaTurnRequest({
      query: 'Bajar a $800 al día el presupuesto de Remarketing. Propónmelo con los valores de hoy.',
      brandId: BRAND,
      sessionId: 'thread-1',
      live: { canvasId: null, locale: 'es', reproposes: OLD },
    });
    expect(request.context.live).toEqual({ canvasId: null, locale: 'es', reproposes: OLD });
  });

  it('names the Canvas room of the selected project tab', () => {
    const canvasRoom = { roomId: CANVAS, selection: [] };
    const request = buildJainaTurnRequest({
      query: 'q',
      brandId: BRAND,
      sessionId: 'thread-1',
      canvasRoom,
    });
    expect(request.context.canvasRoom).toEqual(canvasRoom);
  });

  it('sends no account and no canvas when none is given (the Jaina page)', () => {
    const request = buildJainaTurnRequest({
      query: 'q',
      brandId: BRAND,
      sessionId: 'thread-1',
      adAccountId: null,
    });
    expect(request.context).toEqual({ brandId: BRAND, sessionId: 'thread-1' });
  });

  it('pins an organic approval or plan verdict to the organic leg', () => {
    expect(
      buildJainaTurnRequest({
        query: 'approve',
        brandId: BRAND,
        sessionId: 'thread-1',
        approvals: [{ id: 'ap-1', approved: true }],
      }),
    ).toMatchObject({ leg: 'organic', approvals: [{ id: 'ap-1', approved: true }] });
    expect(
      buildJainaTurnRequest({
        query: 'Crear los borradores',
        brandId: BRAND,
        sessionId: 'thread-1',
        planApproval: { planId: 'plan-1', decision: 'approve', itemIds: ['i1'] },
      }),
    ).toMatchObject({
      leg: 'organic',
      planApproval: { planId: 'plan-1', decision: 'approve', itemIds: ['i1'] },
    });
  });

  it('refuses a request the facade would refuse, in the browser', () => {
    expect(() =>
      buildJainaTurnRequest({ query: '   ', brandId: BRAND, sessionId: 'thread-1' }),
    ).toThrow();
  });
});

describe('jainaTurnLocaleOf', () => {
  it('spells the UI language as the facade does', () => {
    expect(jainaTurnLocaleOf('es')).toBe('es');
    expect(jainaTurnLocaleOf('es-MX')).toBe('es');
    expect(jainaTurnLocaleOf('pt-BR')).toBe('pt-BR');
    expect(jainaTurnLocaleOf('en')).toBe('en');
    expect(jainaTurnLocaleOf(null)).toBe('en');
  });
});

describe('weekStartIso', () => {
  it("is the Monday at or before the day, on the person's own calendar", () => {
    expect(weekStartIso(new Date(2026, 11, 23, 23, 30))).toBe('2026-12-21');
    expect(weekStartIso(new Date(2026, 11, 21, 0, 5))).toBe('2026-12-21');
    expect(weekStartIso(new Date(2026, 11, 20, 12))).toBe('2026-12-14');
  });
});
