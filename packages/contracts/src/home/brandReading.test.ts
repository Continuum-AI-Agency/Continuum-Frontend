import { describe, expect, it } from 'bun:test';
import {
  type HomeBrandSignals,
  type HomePortfolioSignal,
  readBrand,
  readBusinessModel,
} from './brandReading';

const brand = (overrides: Partial<HomeBrandSignals> = {}): HomeBrandSignals => ({
  accounts: { ads: 1, organic: 1 },
  savedGoal: null,
  business: null,
  portfolios: [],
  approvalRequired: false,
  ...overrides,
});

const portfolio = (overrides: Partial<HomePortfolioSignal> = {}): HomePortfolioSignal => ({
  id: 'p1',
  name: 'Leads',
  applyMode: 'recommend',
  status: 'active',
  autopilotPaused: false,
  pendingRecommendations: 0,
  pendingBudgetMoves: 0,
  staleForDays: null,
  rosterAbsent: false,
  ...overrides,
});

const ids = (reading: ReturnType<typeof readBrand>) => reading.modules.map((module) => module.id);

// The sentences below are checked in English; the Spanish reading has its own block at the end.
const readEn = (signals: HomeBrandSignals) => readBrand(signals, 'en');

describe('readBusinessModel — what onboarding learned about the business', () => {
  it("reads Marca Uno's calls to action as a business that books leads", () => {
    expect(
      readBusinessModel({
        calls: [
          'Claim your free family day pass',
          'Schedule a comfortable 15-minute facility tour',
        ],
        descriptions: ['Marca Uno provides comfortable neighborhood spaces to exercise.'],
      }),
    ).toBe('leads');
  });

  it('reads a store from its checkout language, accents and case aside', () => {
    expect(
      readBusinessModel({
        calls: ['Compra ahora con ENVÍO gratis'],
        descriptions: ['Tienda de moda'],
      }),
    ).toBe('store');
  });

  it('reads a WhatsApp-first business as selling in conversations', () => {
    expect(
      readBusinessModel({ calls: ['Escríbenos por WhatsApp'], descriptions: ['Mensaje directo'] }),
    ).toBe('conversations');
  });

  it('reads a media brand as an audience business', () => {
    expect(
      readBusinessModel({
        calls: ['Subscribe to the newsletter'],
        descriptions: ['News and guides'],
      }),
    ).toBe('audience');
  });

  // Descriptions as production Brand Books wrote them, most with no call to action at all.
  it.each([
    ['Dickies provides work pants and apparel that survive abrasive daily wear', 'store'],
    ['MarcaTurquesa is the specialty coffee brand delivering freshly roasted 400g bags', 'store'],
    [
      'AgenciaDemo is the family fitness club combining boutique studios, pools and coworking',
      'leads',
    ],
    ['Hotel Casa Chu is an adults-only boutique wellness hotel offering 7 unique suites', 'leads'],
    ['MarcaAzul ofrece planes de previsión y servicios funerarios que congelan costos', 'leads'],
    ['Marca Demo ofrece enfermería certificada respaldada por médicos', 'leads'],
  ] as const)('reads "%s" as %s', (description, model) => {
    expect(readBusinessModel({ calls: [], descriptions: [description] })).toBe(model);
  });

  it('never reads an agency that serves fashion brands as a store', () => {
    expect(
      readBusinessModel({
        calls: [],
        descriptions: ['The web, app and AI agency for fashion brands and their e-commerce'],
      }),
    ).not.toBe('store');
  });

  it('says nothing when the text does not name an action', () => {
    expect(readBusinessModel({ calls: [], descriptions: ['We love what we do.'] })).toBeNull();
    expect(readBusinessModel(null)).toBeNull();
  });
});

describe('readBrand — the mode', () => {
  it('sets up a brand with no account, its goal read from the Brand Book', () => {
    const reading = readEn(
      brand({
        accounts: { ads: 0, organic: 0 },
        business: { calls: ['Book a demo'], descriptions: ['Request a quote today'] },
      }),
    );
    expect(reading.mode).toBe('setup');
    expect(ids(reading)[0]).toBe('setup');
    expect(reading.goal).toMatchObject({ source: 'business', label: 'Leads' });
    expect(reading.goal.suggested.map((objective) => objective.metric)).toEqual([
      'leads',
      'conversations',
    ]);
  });

  it('fixes first when an acting portfolio stopped reading data', () => {
    const reading = readEn(
      brand({ portfolios: [portfolio({ name: 'Test — Google Ads', staleForDays: 22 })] }),
    );
    expect(reading.mode).toBe('fix');
    expect(ids(reading)[0]).toBe('health');
    expect(reading.issues).toEqual([
      { portfolioId: 'p1', title: 'Test — Google Ads has read no new data for 22 days' },
    ]);
  });

  it('ignores a portfolio that only observes', () => {
    const reading = readEn(
      brand({ portfolios: [portfolio({ applyMode: 'observe', rosterAbsent: true })] }),
    );
    expect(reading.issues).toEqual([]);
    expect(reading.mode).toBe('recommend');
  });

  it('treats a paused autopilot as something to fix', () => {
    const reading = readEn(
      brand({ portfolios: [portfolio({ applyMode: 'autopilot', autopilotPaused: true })] }),
    );
    expect(reading.mode).toBe('fix');
    expect(reading.issues[0]?.title).toBe('Autopilot is paused on Leads');
  });

  it('operates a brand whose portfolio runs on autopilot, opening with performance', () => {
    const reading = readEn(brand({ portfolios: [portfolio({ applyMode: 'autopilot' })] }));
    expect(reading.mode).toBe('operate');
    expect(ids(reading)[0]).toBe('performance');
  });

  it('asks for approval when a portfolio proposes changes, opening with what waits', () => {
    const reading = readEn(
      brand({ portfolios: [portfolio({ pendingRecommendations: 1, pendingBudgetMoves: 2 })] }),
    );
    expect(reading.mode).toBe('approve');
    expect(ids(reading)[0]).toBe('opportunities');
    expect(reading.opportunities[0]).toEqual({
      portfolioId: 'p1',
      title: '1 recommendation and 2 budget moves waiting in Leads',
      count: 3,
    });
  });

  it('asks for approval when the brand requires an approval chain', () => {
    expect(readEn(brand({ approvalRequired: true })).mode).toBe('approve');
  });

  it('recommends when Continuum only reads, and offers a portfolio', () => {
    const reading = readEn(brand());
    expect(reading.mode).toBe('recommend');
    expect(ids(reading)[0]).toBe('performance');
    expect(reading.opportunities[0]?.title).toBe(
      'Group your campaigns in a portfolio so Continuum can move budget toward your best result',
    );
  });
});

// PP-DT-E-home-approve-client-executes (deep test 2026-10-31; product default taken that day):
// Marca Rosa's one portfolio recommends with its Google writes off — the client executes — and
// the Home read "You approve — 1 portfolio proposes changes for your OK", an OK that applies
// nothing. When Continuum cannot write for the brand, the Home reads it as Continuum recommends.
describe('readBrand — a brand Continuum cannot write for', () => {
  it('recommends where every acting portfolio has its platform writes off', () => {
    const reading = readEn(
      brand({ portfolios: [portfolio({ canWrite: false, pendingRecommendations: 6 })] }),
    );
    expect(reading.mode).toBe('recommend');
    expect(reading.modeLabel).toBe('Continuum recommends');
    expect(reading.modeReason).toBe(
      'Continuum recommends; your team or client applies the changes.',
    );
    expect(reading.opportunities[0]?.title).toBe('6 recommendations waiting in Leads');
  });

  it('reads an approval chain as nothing to approve when Continuum can write nothing', () => {
    const reading = readEn(
      brand({ approvalRequired: true, portfolios: [portfolio({ canWrite: false })] }),
    );
    expect(reading.mode).toBe('recommend');
  });

  it('never operates a brand whose autopilot cannot write', () => {
    const reading = readEn(
      brand({ portfolios: [portfolio({ applyMode: 'autopilot', canWrite: false })] }),
    );
    expect(reading.mode).toBe('recommend');
  });

  it('still asks for approval for the portfolios Continuum can write', () => {
    const reading = readEn(
      brand({
        portfolios: [
          portfolio({ id: 'p1', canWrite: false }),
          portfolio({ id: 'p2', name: 'Tours', canWrite: true }),
        ],
      }),
    );
    expect(reading.mode).toBe('approve');
    expect(reading.modeReason).toBe('1 portfolio proposes changes for your OK.');
  });

  it('reads a portfolio that says nothing about its writes as one Continuum can write', () => {
    expect(readEn(brand({ portfolios: [portfolio()] })).mode).toBe('approve');
  });
});

describe('readBrand — the order of the modules', () => {
  it('opens an organic-only brand with Organic +', () => {
    const reading = readEn(brand({ accounts: { ads: 0, organic: 2 } }));
    expect(ids(reading)[0]).toBe('organic');
    expect(reading.modules[0]?.reason).toBe('Your only connected channel');
  });

  it('puts Creative + ahead of Organic + for a store', () => {
    const reading = readEn(
      brand({ business: { calls: ['Shop the collection'], descriptions: ['Online store'] } }),
    );
    expect(ids(reading).indexOf('creative')).toBeLessThan(ids(reading).indexOf('organic'));
  });

  it('shows Health and Opportunities only when there is something in them', () => {
    expect(ids(readEn(brand()))).toEqual(['performance', 'creative', 'organic']);
  });
});

describe('readBrand — the goal', () => {
  it('names the goal the team saved', () => {
    const reading = readEn(
      brand({
        savedGoal: { id: 'tours', label: 'Tours booked', metric: 'purchases', role: 'primary' },
      }),
    );
    expect(reading.goal).toMatchObject({ source: 'team', label: 'Tours booked' });
  });

  it('defers to results when the brand has ads and no saved goal', () => {
    expect(readEn(brand()).goal.source).toBe('results');
  });

  it('says it does not know yet rather than guessing', () => {
    const reading = readEn(brand({ accounts: { ads: 0, organic: 0 } }));
    expect(reading.goal).toMatchObject({ source: 'none', label: 'Not set yet' });
  });
});

// The old Inicio of a Spanish brand spoke English (2026-12-30): every sentence the
// reading writes follows the brand's language, never the reader's.
describe('readBrand — in the brand language', () => {
  it('names the problems and the mode in Spanish for a Spanish brand', () => {
    const reading = readBrand(
      brand({
        portfolios: [
          portfolio({ id: 'p1', name: 'Mensajes - Octubre', rosterAbsent: true }),
          portfolio({
            id: 'p2',
            name: 'Leads',
            applyMode: 'autopilot',
            autopilotPaused: true,
          }),
        ],
      }),
      'es',
    );
    expect(reading.language).toBe('es');
    expect(reading.modeLabel).toBe('Corregir primero');
    expect(reading.modeReason).toBe('2 problemas frenan los resultados antes que nada.');
    expect(reading.issues.map((issue) => issue.title)).toEqual([
      'Mensajes - Octubre perdió las campañas que administra',
      'El piloto automático está en pausa en Leads',
    ]);
    expect(reading.modules[0]?.reason).toBe('2 cosas por arreglar');
  });

  it('counts what waits in Spanish, with the verb agreeing', () => {
    const reading = readBrand(
      brand({
        portfolios: [portfolio({ pendingRecommendations: 1, pendingBudgetMoves: 2 })],
      }),
      'es',
    );
    expect(reading.opportunities[0]?.title).toBe(
      '1 recomendación y 2 movimientos de presupuesto esperan en Leads',
    );
    expect(reading.modeReason).toBe('1 cartera propone cambios para tu OK.');
    const one = readBrand(brand({ portfolios: [portfolio({ pendingRecommendations: 1 })] }), 'es');
    expect(one.opportunities[0]?.title).toBe('1 recomendación espera en Leads');
  });

  it('writes the goal and the suggestion in Spanish', () => {
    const setup = readBrand(
      brand({
        accounts: { ads: 0, organic: 0 },
        business: { calls: ['Agenda tu cita'], descriptions: ['Cotiza hoy'] },
      }),
      'es',
    );
    expect(setup.goal).toMatchObject({ source: 'business', label: 'Contactos' });
    expect(setup.goal.detail).toBe(
      'Leído de tu Brand Book: describe un negocio que consigue contactos',
    );
    expect(setup.goal.suggested.map((objective) => objective.label)).toEqual([
      'Contactos',
      'Conversaciones iniciadas',
    ]);
    const noPortfolio = readBrand(brand(), 'es');
    expect(noPortfolio.opportunities.at(-1)?.title).toBe(
      'Agrupa tus campañas en una cartera para que Continuum mueva el presupuesto hacia tu mejor resultado',
    );
  });

  it('leaves no English word in a Spanish reading', () => {
    const english = /\b(the|your|is|has|waiting|lost|paused|portfolio|problems?|results?)\b/i;
    const readings = [
      brand({ accounts: { ads: 0, organic: 0 } }),
      brand({ portfolios: [portfolio({ staleForDays: 4 })] }),
      brand({ portfolios: [portfolio({ applyMode: 'autopilot' })] }),
      brand({ portfolios: [portfolio({ canWrite: false, pendingRecommendations: 3 })] }),
      brand({ approvalRequired: true }),
      brand({ accounts: { ads: 0, organic: 2 } }),
    ].map((signals) => readBrand(signals, 'es'));
    for (const reading of readings) {
      const sentences = [
        reading.modeLabel,
        reading.modeReason,
        reading.goal.label,
        reading.goal.detail,
        ...reading.modules.map((module) => module.reason),
        ...reading.issues.map((issue) => issue.title),
        ...reading.opportunities.map((opportunity) => opportunity.title),
      ];
      for (const sentence of sentences) expect(sentence).not.toMatch(english);
    }
  });
});
