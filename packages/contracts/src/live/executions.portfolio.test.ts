import { describe, expect, it } from 'bun:test';
import { jainaChatRequestSchema } from '../agents/jaina-chat';
import { jainaTurnContextSchema } from '../agents/jaina-turn';
import {
  changeClassOf,
  EXECUTION_OPT_IN_KINDS,
  type Execution,
  executionCardLabel,
  executionCardStateOf,
  executionDiffRowWords,
  executionPlanKindsOf,
  executionPlatformOf,
  executionReadableWith,
  executionStepCredits,
  executionStepErrorSchema,
  executionStepParamsSchema,
  executionStepResultSchema,
  executionVerificationSchema,
  optimizerPortfolioAutopilotRules,
  optimizerPortfolioDailyTotalOf,
  optimizerPortfolioModeNote,
  optimizerPortfolioNeedsAdmin,
  optimizerPortfolioParamsSchema,
} from './executions';

const PARAMS = {
  kind: 'optimizer_portfolio',
  adAccountId: 'act_100200300',
  name: 'Prospección · Clases de prueba',
  objective: 'lead',
  applyMode: 'recommend',
  dailyTotal: 1650,
  adsets: [
    { id: '120000000000000001', name: 'Mujeres 25–40 · Intereses fitness' },
    { id: '120000000000000002', name: 'Lookalike 3% · Clientas' },
  ],
} as const;

describe('an Optimizer portfolio step', () => {
  it('takes a portfolio to recommend or to observe, on one Meta account', () => {
    expect(optimizerPortfolioParamsSchema.parse(PARAMS)).toMatchObject({
      kind: 'optimizer_portfolio',
      applyMode: 'recommend',
      adsets: [{ id: '120000000000000001' }, { id: '120000000000000002' }],
    });
    expect(executionStepParamsSchema.parse({ ...PARAMS, applyMode: 'observe' }).kind).toBe(
      'optimizer_portfolio',
    );
  });

  it("carries the running ad sets it left out, and why: the card's «Quedan fuera»", () => {
    const leftOut = [
      { name: 'Remarketing 30 días', reason: 'in_portfolio', portfolio: 'Remarketing · CPA' },
      { name: 'Prospección Advantage', reason: 'campaign_budget' },
      { name: 'Tienda · Catálogo', reason: 'other_result' },
      // Its own budget is a whole-flight total: the Optimizer only moves a daily budget.
      { name: 'Verano · Presupuesto total', reason: 'lifetime_budget' },
    ];
    expect(optimizerPortfolioParamsSchema.parse({ ...PARAMS, leftOut }).leftOut).toEqual(leftOut);
    expect(
      optimizerPortfolioParamsSchema.safeParse({
        ...PARAMS,
        leftOut: [{ name: 'X', reason: 'too_small' }],
      }).success,
    ).toBe(false);
  });

  it('adds up its daily total from the ad sets it holds, so «Ajustar» cannot leave it stale', () => {
    const adsets = [
      { id: '120000000000000001', name: 'A', dailyBudget: 900 },
      { id: '120000000000000002', name: 'B', dailyBudget: 550.5 },
    ];
    // An edit took an ad set out and left the proposal's total: the ad sets' own budgets win.
    const edited = optimizerPortfolioParamsSchema.parse({ ...PARAMS, dailyTotal: 1650, adsets });
    expect(optimizerPortfolioDailyTotalOf(edited)).toBe(1450.5);
    // With any budget unknown, the stated total stands.
    const unknown = optimizerPortfolioParamsSchema.parse({
      ...PARAMS,
      adsets: [adsets[0], { id: '120000000000000002', name: 'B', dailyBudget: null }],
    });
    expect(optimizerPortfolioDailyTotalOf(unknown)).toBe(1650);
    expect(optimizerPortfolioDailyTotalOf(optimizerPortfolioParamsSchema.parse(PARAMS))).toBe(1650);
  });

  it('says what really happens in Meta: creating touches nothing, an approved move is applied and read back', () => {
    expect(optimizerPortfolioModeNote('recommend')).toEqual({
      es: 'Crear el portafolio no toca Meta. Cada movimiento que apruebes después se aplica en Meta y se relee.',
      en: 'Creating the portfolio does not touch Meta. Every move you approve afterwards is applied in Meta and read back.',
    });
    expect(optimizerPortfolioModeNote('observe')).toEqual({
      es: 'Crear el portafolio no toca Meta. Solo observa: mide y no propone movimientos.',
      en: 'Creating the portfolio does not touch Meta. It only observes: it measures and proposes no moves.',
    });
    // «No cambia ningún presupuesto» read as «approving changes nothing in Meta»: never again.
    for (const mode of ['recommend', 'observe'] as const)
      for (const text of Object.values(optimizerPortfolioModeNote(mode)))
        expect(text).not.toMatch(/presupuesto|budget/i);
  });

  it('takes autopilot only with the limits the Optimizer will use (owner PC11 a)', () => {
    const autopilot = { maxChangePct: 0.3, maxDailyApply: 1650 };
    expect(
      optimizerPortfolioParamsSchema.parse({ ...PARAMS, applyMode: 'autopilot', autopilot }),
    ).toMatchObject({ applyMode: 'autopilot', autopilot });
    // The Optimizer refuses autopilot without both caps (23514): so does the card.
    expect(
      optimizerPortfolioParamsSchema.safeParse({ ...PARAMS, applyMode: 'autopilot' }).success,
    ).toBe(false);
    for (const bad of [
      { maxChangePct: 0, maxDailyApply: 1650 },
      { maxChangePct: 1.5, maxDailyApply: 1650 },
      { maxChangePct: 0.3, maxDailyApply: 0 },
    ])
      expect(
        optimizerPortfolioParamsSchema.safeParse({
          ...PARAMS,
          applyMode: 'autopilot',
          autopilot: bad,
        }).success,
      ).toBe(false);
  });

  it('asks an admin to turn autopilot on, whoever asked for it', () => {
    const autopilot = optimizerPortfolioParamsSchema.parse({
      ...PARAMS,
      applyMode: 'autopilot',
      autopilot: { maxChangePct: 0.3, maxDailyApply: 1650 },
    });
    expect(optimizerPortfolioNeedsAdmin(autopilot)).toBe(true);
    expect(optimizerPortfolioNeedsAdmin(optimizerPortfolioParamsSchema.parse(PARAMS))).toBe(false);
    // What the Optimizer holds to on autopilot whatever the caps (engine config, scheduler).
    expect(optimizerPortfolioAutopilotRules('es')).toBe(
      'Revisa cada 24 h y, en fase de aprendizaje, recorta como máximo 8%.',
    );
    expect(optimizerPortfolioAutopilotRules('en')).toBe(
      'It reviews every 24 h and, while an ad set is learning, cuts 8% at most.',
    );
    expect(optimizerPortfolioModeNote('autopilot')).toEqual({
      es: 'Crear el portafolio no toca Meta. En piloto automático, el Optimizador aplica los movimientos en Meta por sí solo, dentro de sus límites.',
      en: 'Creating the portfolio does not touch Meta. On autopilot, the Optimizer applies the moves in Meta by itself, within its limits.',
    });
  });

  it('refuses a portfolio with no ad set, a repeated one, or an account that is not Meta', () => {
    expect(optimizerPortfolioParamsSchema.safeParse({ ...PARAMS, adsets: [] }).success).toBe(false);
    expect(
      optimizerPortfolioParamsSchema.safeParse({
        ...PARAMS,
        adsets: [PARAMS.adsets[0], PARAMS.adsets[0]],
      }).success,
    ).toBe(false);
    expect(
      optimizerPortfolioParamsSchema.safeParse({ ...PARAMS, adAccountId: '123-456-7890' }).success,
    ).toBe(false);
    expect(optimizerPortfolioParamsSchema.safeParse({ ...PARAMS, dailyTotal: -1 }).success).toBe(
      false,
    );
  });

  it('costs no credits and is reversible, unless a rule of the brand asks for an admin', () => {
    expect(executionStepCredits('optimizer_portfolio')).toBe(0);
    expect(changeClassOf({ kind: 'optimizer_portfolio', approvalReasons: [] })).toBe('reversible');
    expect(
      changeClassOf({
        kind: 'optimizer_portfolio',
        approvalReasons: ['brand requires an approval chain'],
      }),
    ).toBe('needs_admin');
  });

  it("says where autopilot's largest change per cycle comes from: the brand's raise limit, or the default", () => {
    for (const maxChangeSource of ['brand_raise_limit', 'default'] as const)
      expect(
        optimizerPortfolioParamsSchema.parse({
          ...PARAMS,
          applyMode: 'autopilot',
          autopilot: { maxChangePct: 0.3, maxDailyApply: 1650, maxChangeSource },
        }).autopilot?.maxChangeSource,
      ).toBe(maxChangeSource);
    expect(
      optimizerPortfolioParamsSchema.safeParse({
        ...PARAMS,
        applyMode: 'autopilot',
        autopilot: { maxChangePct: 0.3, maxDailyApply: 1650, maxChangeSource: 'guess' },
      }).success,
    ).toBe(false);
    // A card to recommend carries the limits too, so «Ajustar» can switch it to autopilot with
    // the brand's own limit; only an autopilot card asks an admin and arms them.
    const recommend = optimizerPortfolioParamsSchema.parse({
      ...PARAMS,
      autopilot: { maxChangePct: 0.2, maxDailyApply: 1650, maxChangeSource: 'brand_raise_limit' },
    });
    expect(optimizerPortfolioNeedsAdmin(recommend)).toBe(false);
  });

  it('keeps when the Optimizer runs its first cycle, read back with the portfolio', () => {
    const result = {
      summary: 'Creado.',
      platformRef: 'portfolio-1',
      at: '2027-01-02T16:42:00.000Z',
      nextCycleAt: '2027-01-02T16:42:05.000Z',
    };
    expect(executionStepResultSchema.parse(result).nextCycleAt).toBe('2027-01-02T16:42:05.000Z');
    expect(
      executionStepResultSchema.parse({ ...result, nextCycleAt: null }).nextCycleAt,
    ).toBeNull();
  });

  it('keeps the re-read that failed a step, so «No se aplicó» says how many ad sets stayed in', () => {
    const error = executionStepErrorSchema.parse({
      code: 'not_confirmed',
      message: 'Reading the Optimizer again, 2 of the 6 ad sets were not in it.',
      at: '2027-01-02T16:42:00.000Z',
      verified: {
        at: '2027-01-02T16:42:00.000Z',
        method: 'optimizer_read',
        matched: false,
        rows: [{ field: 'portfolio_adsets', label: 'Conjuntos', expected: 6, actual: 4 }],
      },
    });
    expect(error.verified?.rows[0]?.actual).toBe(4);
  });

  it('reads an Optimizer re-read as a verification that confirms', () => {
    expect(
      executionVerificationSchema.parse({
        at: 'now',
        method: 'optimizer_read',
        matched: true,
        rows: [],
      }).method,
    ).toBe('optimizer_read');
  });
});

const execution = (
  status: Execution['status'],
  step: Partial<Execution['steps'][number]> = {},
): Pick<Execution, 'status' | 'steps' | 'approval'> =>
  ({
    status,
    approval: { discardedAt: null, waitingFor: null },
    steps: [
      {
        kind: 'optimizer_portfolio',
        status: status === 'done' ? 'done' : status === 'undone' ? 'undone' : 'pending',
        params: PARAMS,
        diff: {
          target: { platform: 'optimizer', level: 'portfolio', id: 'new', name: PARAMS.name },
          rows: [],
        },
        result: null,
        ...step,
      },
    ],
  }) as never;

const read = (matched: boolean) => ({
  at: '2027-01-02T10:42:00.000Z',
  method: 'optimizer_read',
  matched,
  rows: [{ field: 'portfolio_adsets', label: 'Conjuntos', expected: 2, actual: matched ? 2 : 1 }],
});

describe('the card on a portfolio', () => {
  it('says «Aplicado» only after the Optimizer was read again and held it', () => {
    expect(
      executionCardStateOf(execution('done', { result: { verified: read(true) } as never })),
    ).toBe('applied');
    // Done with no re-read: sent, never «Aplicado».
    expect(executionCardStateOf(execution('done', { result: { verified: null } as never }))).toBe(
      'sent_unconfirmed',
    );
    // A re-read that found fewer ad sets than approved: «No se aplicó».
    expect(
      executionCardStateOf(execution('done', { result: { verified: read(false) } as never })),
    ).toBe('not_applied');
  });

  it('says «Deshecho» only when the undo was read back too', () => {
    expect(
      executionCardStateOf(execution('undone', { result: { undoVerified: read(true) } as never })),
    ).toBe('undone');
    expect(
      executionCardStateOf(execution('undone', { result: { undoVerified: null } as never })),
    ).toBe('undo_unconfirmed');
  });

  it('never names Meta: the portfolio lives in Continuum', () => {
    const done = execution('done', { result: { verified: read(true) } as never });
    expect(executionPlatformOf(done)).toBeNull();
    expect(
      executionCardLabel('applied', {
        language: 'es',
        platform: executionPlatformOf(done),
        owner: null,
      }),
    ).toBe('Aplicado');
  });

  it('says its rows in the brand language, the daily total as money', () => {
    const target = {
      platform: 'optimizer',
      level: 'portfolio',
      id: 'new',
      name: PARAMS.name,
      currency: 'MXN',
    };
    const say = (field: string, after: string | number, language: 'es' | 'en' = 'es') =>
      executionDiffRowWords({ field, label: field, before: null, after }, target, language);
    expect(say('portfolio_mode', 'recommend')).toEqual({
      label: 'Modo',
      before: '—',
      after: 'Recomendar',
    });
    expect(say('portfolio_mode', 'observe', 'en').after).toBe('Observe only');
    expect(say('portfolio_daily_total', 1650).after).toBe('$1,650 MXN');
    expect(say('portfolio_adsets', 6).label).toBe('Conjuntos');
    expect(say('portfolio_objective', 'lead').after).toBe('Leads');
    expect(say('portfolio_mode', 'autopilot').after).toBe('Piloto automático');
    expect(say('portfolio_max_change_pct', 0.3)).toEqual({
      label: 'Cambio máximo por ciclo',
      before: '—',
      after: '30%',
    });
    expect(say('portfolio_max_daily_apply', 1650)).toEqual({
      label: 'Tope diario',
      before: '—',
      after: '$1,650 MXN',
    });
    expect(say('portfolio_max_change_pct', 0.25, 'en').label).toBe('Largest change per cycle');
  });
});

describe('who reads a portfolio plan', () => {
  const portfolio = execution('pending_approval');
  const budget = {
    steps: [{ kind: 'platform_change', params: { kind: 'platform_change' } }],
  } as never;

  it('is left out for a reader that did not say it draws the card', () => {
    expect(EXECUTION_OPT_IN_KINDS).toContain('optimizer_portfolio');
    expect(executionReadableWith(portfolio, [])).toBe(false);
    expect(executionReadableWith(portfolio, ['optimizer_portfolio'])).toBe(true);
    expect(executionReadableWith(budget, [])).toBe(true);
  });

  it('reads the declared kinds off a query, dropping what it does not know', () => {
    expect(executionPlanKindsOf(undefined)).toEqual([]);
    expect(executionPlanKindsOf('optimizer_portfolio')).toEqual(['optimizer_portfolio']);
    expect(executionPlanKindsOf('optimizer_portfolio, nonsense,,')).toEqual([
      'optimizer_portfolio',
    ]);
  });

  it('lets the chat say which plan cards it draws', () => {
    const context = { brandId: 'b', planKinds: ['optimizer_portfolio'] };
    expect(jainaTurnContextSchema.parse(context).planKinds).toEqual(['optimizer_portfolio']);
    expect(
      jainaChatRequestSchema.parse({
        query: 'arma un portafolio',
        context: { ...context, adAccountId: 'act_100200300' },
      }).context.planKinds,
    ).toEqual(['optimizer_portfolio']);
    expect(
      jainaTurnContextSchema.safeParse({ brandId: 'b', planKinds: ['nonsense'] }).success,
    ).toBe(false);
  });
});
