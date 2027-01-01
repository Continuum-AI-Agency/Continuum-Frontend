// How the Home reads a brand. Four answers, taken from what Continuum already knows about it:
// how Continuum works the account (the mode), the goal the Home leads with, the module it opens
// with, and the biggest opportunity waiting. The modules then follow in the order the reading sets.
//
// The same reading covers a brand with months of data and one still in onboarding. A brand with no
// results yet is read from what onboarding learned about the business (the call to action and the
// description in its Brand Book), so a new brand's Home is already its own before the first ad
// account is connected. Pure: every sentence on screen can be checked against its inputs.
//
// Every sentence is written in the brand's language (brand_profiles.content_language, resolved by
// the caller), never the reader's: the Home is the brand's page, as a Live canvas is (owner rule
// 2026-12-16, extended to the old Inicio 2026-12-30). `language` is required, so a caller that
// does not know it cannot compile.

import { z } from 'zod';
import type { HomeBoardLanguage } from './homeBoardCopy';
import { type HomeObjective, type HomeObjectiveMetric, homeObjectiveLabel } from './objectives';

export const homeModeSchema = z.enum(['setup', 'fix', 'operate', 'approve', 'recommend']);
export type HomeMode = z.infer<typeof homeModeSchema>;

export const homeModuleIdSchema = z.enum([
  'setup',
  'health',
  'opportunities',
  'performance',
  'organic',
  'creative',
]);
export type HomeModuleId = z.infer<typeof homeModuleIdSchema>;

export const homeBusinessModelSchema = z.enum(['store', 'leads', 'conversations', 'audience']);
export type HomeBusinessModel = z.infer<typeof homeBusinessModelSchema>;

/** One Optimizer portfolio, as much of optimizer_list_portfolios as the reading needs. */
export const homePortfolioSignalSchema = z.object({
  id: z.string(),
  name: z.string(),
  applyMode: z.enum(['observe', 'recommend', 'autopilot']),
  status: z.enum(['active', 'paused', 'archived']),
  autopilotPaused: z.boolean(),
  pendingRecommendations: z.number().int().nonnegative(),
  pendingBudgetMoves: z.number().int().nonnegative(),
  /** Days since the portfolio last read new data; null while it is current. */
  staleForDays: z.number().nullable(),
  /** The ad sets or campaigns it manages are no longer in the account. */
  rosterAbsent: z.boolean(),
  /** Continuum may write budgets on at least one platform the portfolio is on
   *  (optimizer_list_portfolios platform_writes). False where every one is switched off and the
   *  client applies the changes (Marca Rosa). Absent reads as true. */
  canWrite: z.boolean().optional(),
});
export type HomePortfolioSignal = z.infer<typeof homePortfolioSignalSchema>;

export type HomeBrandSignals = {
  /** Assigned accounts: ad accounts (Meta, Google Ads, TikTok) and organic profiles or Pages. */
  accounts: { ads: number; organic: number };
  /** The primary goal the team saved for the whole brand, if any. */
  savedGoal: HomeObjective | null;
  /** What onboarding learned about the business: its calls to action first, then descriptions. */
  business: { calls: string[]; descriptions: string[] } | null;
  portfolios: HomePortfolioSignal[];
  /** Changes on this brand go through an approval chain before they are applied. */
  approvalRequired: boolean;
};

export type HomeIssue = { portfolioId: string; title: string };
export type HomeOpportunity = { portfolioId: string | null; title: string; count: number };
export type HomeGoalSource = 'team' | 'results' | 'business' | 'none';

export type HomeBrandReading = {
  mode: HomeMode;
  /** The language every sentence of this reading is written in (the brand's). */
  language: HomeBoardLanguage;
  modeLabel: string;
  /** One sentence: why the Home runs in this mode. */
  modeReason: string;
  goal: {
    source: HomeGoalSource;
    /** Shown when there is no saved goal and no result to infer one from. */
    suggested: HomeObjective[];
    label: string;
    detail: string;
  };
  businessModel: HomeBusinessModel | null;
  modules: { id: HomeModuleId; reason: string }[];
  issues: HomeIssue[];
  opportunities: HomeOpportunity[];
};

export const HOME_MODULE_LABELS: Record<HomeModuleId, string> = {
  setup: 'Setup',
  health: 'Account health',
  opportunities: 'Opportunities',
  performance: 'Performance +',
  organic: 'Organic +',
  creative: 'Creative +',
};

type Count = (n: number) => string;
const counted =
  (one: string, many: string): Count =>
  (n) =>
    `${n} ${n === 1 ? one : many}`;

/** The sentences the reading writes, per language. Slots are the reading's own figures and names. */
type ReadingWords = {
  modes: Record<HomeMode, string>;
  businessNouns: Record<HomeBusinessModel, string>;
  rosterAbsent: (portfolio: string) => string;
  stale: (portfolio: string, days: number) => string;
  autopilotPaused: (portfolio: string) => string;
  recommendations: Count;
  budgetMoves: Count;
  waitingIn: (parts: string[], total: number, portfolio: string) => string;
  noAccount: string;
  problemsBlock: (issues: number) => string;
  operates: (portfolios: number) => string;
  propose: (portfolios: number) => string;
  clientApplies: string;
  approvalChain: string;
  readsAndRecommends: string;
  goalTeam: string;
  goalResultsLabel: string;
  goalResultsDetail: string;
  goalBusiness: (noun: string) => string;
  goalNoneLabel: string;
  goalNoneDetail: string;
  setupReason: string;
  needFixing: (issues: number) => string;
  waitingDecision: (waiting: number) => string;
  nothingWaiting: string;
  performanceFrom: (goal: string | null) => string;
  noAdAccount: string;
  creativeNoAccount: string;
  creativeStore: string;
  creativeWeek: string;
  organicNone: string;
  organicOnly: string;
  organicWeek: string;
  bestResult: string;
  groupPortfolios: (toward: string) => string;
};

const WORDS: Record<HomeBoardLanguage, ReadingWords> = {
  es: {
    modes: {
      setup: 'Configurando',
      fix: 'Corregir primero',
      operate: 'Piloto automático',
      approve: 'Tú apruebas',
      recommend: 'Continuum recomienda',
    },
    businessNouns: {
      store: 'una tienda',
      leads: 'un negocio que consigue contactos',
      conversations: 'un negocio que vende por conversación',
      audience: 'un negocio de audiencia',
    },
    rosterAbsent: (p) => `${p} perdió las campañas que administra`,
    stale: (p, days) => `${p} no lee datos nuevos desde hace ${counted('día', 'días')(days)}`,
    autopilotPaused: (p) => `El piloto automático está en pausa en ${p}`,
    recommendations: counted('recomendación', 'recomendaciones'),
    budgetMoves: counted('movimiento de presupuesto', 'movimientos de presupuesto'),
    waitingIn: (parts, total, p) =>
      `${parts.join(' y ')} ${total === 1 ? 'espera' : 'esperan'} en ${p}`,
    noAccount: 'Esta marca todavía no tiene ninguna cuenta asignada.',
    problemsBlock: (n) =>
      `${counted('problema frena', 'problemas frenan')(n)} los resultados antes que nada.`,
    operates: (n) =>
      `Continuum mueve el presupuesto por su cuenta en ${counted('cartera', 'carteras')(n)}.`,
    propose: (n) => `${counted('cartera propone', 'carteras proponen')(n)} cambios para tu OK.`,
    clientApplies: 'Continuum recomienda; tu equipo o tu cliente aplica los cambios.',
    approvalChain: 'Cada cambio pasa primero por tu cadena de aprobación.',
    readsAndRecommends: 'Continuum lee las cuentas y recomienda; tu equipo hace los cambios.',
    goalTeam: 'Lo eligió tu equipo',
    goalResultsLabel: 'Según tus resultados',
    goalResultsDetail:
      'Hasta que tu equipo elija una meta, el Inicio sigue el resultado que más traen tus anuncios',
    goalBusiness: (noun) => `Leído de tu Brand Book: describe ${noun}`,
    goalNoneLabel: 'Sin definir todavía',
    goalNoneDetail:
      'Conecta una cuenta publicitaria o termina el Brand Book para que el Inicio sepa qué contar',
    setupReason: 'No hay nada que leer hasta que entre una cuenta',
    needFixing: (n) => `${counted('cosa por arreglar', 'cosas por arreglar')(n)}`,
    waitingDecision: (n) => `${n} ${n === 1 ? 'espera' : 'esperan'} una decisión`,
    nothingWaiting: 'Nada espera por ahora',
    performanceFrom: (goal) =>
      `Qué campañas trajeron ${goal ? goal.toLowerCase() : 'resultados'} esta semana`,
    noAdAccount: 'Todavía no hay cuenta publicitaria',
    creativeNoAccount: 'Ordena los anuncios cuando entre una cuenta publicitaria',
    creativeStore: 'Una tienda vende con sus anuncios: el mejor y el peor primero',
    creativeWeek: 'El mejor y el peor anuncio de la semana',
    organicNone: 'Todavía no hay Instagram ni página',
    organicOnly: 'Tu único canal conectado',
    organicWeek: 'Alcance e interacción de esta semana',
    bestResult: 'tu mejor resultado',
    groupPortfolios: (toward) =>
      `Agrupa tus campañas en una cartera para que Continuum mueva el presupuesto hacia ${toward}`,
  },
  en: {
    modes: {
      setup: 'Setting up',
      fix: 'Fix first',
      operate: 'Autopilot',
      approve: 'You approve',
      recommend: 'Continuum recommends',
    },
    businessNouns: {
      store: 'a store',
      leads: 'a business that books leads',
      conversations: 'a business that sells in conversations',
      audience: 'an audience business',
    },
    rosterAbsent: (p) => `${p} lost the campaigns it manages`,
    stale: (p, days) => `${p} has read no new data for ${counted('day', 'days')(days)}`,
    autopilotPaused: (p) => `Autopilot is paused on ${p}`,
    recommendations: counted('recommendation', 'recommendations'),
    budgetMoves: counted('budget move', 'budget moves'),
    waitingIn: (parts, _total, p) => `${parts.join(' and ')} waiting in ${p}`,
    noAccount: 'No account is assigned to this brand yet.',
    problemsBlock: (n) =>
      `${counted('problem blocks', 'problems block')(n)} results before anything else.`,
    operates: (n) =>
      `Continuum moves budget on its own in ${counted('portfolio', 'portfolios')(n)}.`,
    propose: (n) =>
      `${counted('portfolio proposes', 'portfolios propose')(n)} changes for your OK.`,
    clientApplies: 'Continuum recommends; your team or client applies the changes.',
    approvalChain: 'Every change goes through your approval chain first.',
    readsAndRecommends: 'Continuum reads the accounts and recommends; your team makes the changes.',
    goalTeam: 'Set by your team',
    goalResultsLabel: 'From your results',
    goalResultsDetail:
      'Until your team picks a goal, the Home follows the result your ads bring most',
    goalBusiness: (noun) => `Read from your Brand Book: it describes ${noun}`,
    goalNoneLabel: 'Not set yet',
    goalNoneDetail:
      'Connect an ad account or finish the Brand Book so the Home knows what to count',
    setupReason: 'Nothing to read until an account is in',
    needFixing: (n) => `${counted('thing needs', 'things need')(n)} fixing`,
    waitingDecision: (n) => `${n} waiting for a decision`,
    nothingWaiting: 'Nothing waiting right now',
    performanceFrom: (goal) =>
      `Where this week's ${goal ? goal.toLowerCase() : 'results'} came from`,
    noAdAccount: 'No ad account yet',
    creativeNoAccount: 'Ranks ads once an ad account is in',
    creativeStore: 'A store sells through its ads: best and worst first',
    creativeWeek: 'Best and worst ad this week',
    organicNone: 'No Instagram or Page yet',
    organicOnly: 'Your only connected channel',
    organicWeek: 'Reach and engagement this week',
    bestResult: 'your best result',
    groupPortfolios: (toward) =>
      `Group your campaigns in a portfolio so Continuum can move budget toward ${toward}`,
  },
};

/** The reading's sentences in `language`. */
export function homeReadingWords(language: HomeBoardLanguage): ReadingWords {
  return WORDS[language];
}

// The words a business uses for what it sells and the action it wants from a visitor, matched
// without accents or case. A word ending in * matches as a prefix ("envio*" → "envios"). A call to
// action counts double: it is the business saying what a result is. On a tie the first model in
// TIE_ORDER wins, because a service business describes its clients' products far more often than
// a store describes services.
const BUSINESS_WORDS: Record<HomeBusinessModel, string[]> = {
  store: [
    'shop',
    'store',
    'tienda*',
    'compra*',
    'buy',
    'cart',
    'carrito',
    'checkout',
    'envio*',
    'shipping',
    'delivering',
    'delivery',
    'ecommerce',
    'e-commerce',
    'outlet',
    'descuento*',
    'discount*',
    'catalog*',
    'coleccion*',
    'collection*',
    'apparel',
    'clothing',
    'streetwear',
    'ropa',
    'moda',
    'pants',
    'jacket*',
    'shoe*',
    'sneaker*',
    'zapato*',
    'makeup',
    'maquillaje',
    'skincare',
    'fragrance*',
    'perfume*',
    'cosmetic*',
    'roasted',
    'bags',
    'products',
    'productos',
    'jewelry',
    'joyeria',
    'furniture',
    'muebles',
    'order now',
    'pide ya',
    'installments',
    'meses sin intereses',
  ],
  leads: [
    'agenda*',
    'schedule',
    'book a',
    'reserv*',
    'booking',
    'cita*',
    'appointment*',
    'cotiza*',
    'quote',
    'demo',
    'consulta*',
    'consult*',
    'advisory',
    'asesor*',
    'inscri*',
    'enroll*',
    'sign up',
    'registr*',
    'tour',
    'day pass',
    'free trial',
    'prueba gratis',
    'clase muestra',
    'free class',
    'contact',
    'contacto',
    'solicita*',
    'request',
    'apply',
    'membership',
    'membresia',
    'agenc*',
    'workshop*',
    'taller*',
    'training',
    'capacitacion',
    'educa*',
    'curso*',
    'course*',
    'school',
    'escuela*',
    'academ*',
    'universi*',
    'tuition',
    'clinic*',
    'medic*',
    'enfermer*',
    'nursing',
    'cuidado',
    'care',
    'funera*',
    'prevision',
    'seguro*',
    'insurance',
    'salon',
    'barber*',
    'grooming',
    'gym',
    'fitness',
    'club',
    'hotel',
    'suites',
    'cabin*',
    'caban*',
    'accommodation',
    'hospedaje',
    'getaway',
    'b2b',
    'saas',
    'playbook*',
    'crm',
    'services',
    'servicios',
    'abogad*',
    'dental',
    'inmobiliari*',
    'real estate',
    'invest*',
    'inversion*',
  ],
  conversations: [
    'whatsapp',
    'mensaje*',
    'message us',
    'escribenos',
    'messenger',
    'chatea*',
    'chat with us',
    'dm us',
    'inbox',
    'direct message*',
  ],
  audience: [
    'news',
    'noticias',
    'guide*',
    'guia*',
    'blog*',
    'podcast*',
    'newsletter*',
    'suscribete',
    'watch',
    'follow',
    'siguenos',
    'community',
    'comunidad',
    'creator*',
    'creador*',
    'database',
    'magazine',
    'revista*',
    'entertainment',
    'gaming',
    'players',
  ],
};

const TIE_ORDER: HomeBusinessModel[] = ['leads', 'conversations', 'store', 'audience'];

const SUGGESTED_GOALS: Record<HomeBusinessModel, [HomeObjectiveMetric, HomeObjectiveMetric]> = {
  store: ['purchase_value', 'purchases'],
  leads: ['leads', 'conversations'],
  conversations: ['conversations', 'leads'],
  audience: ['impressions', 'clicks'],
};

const MIN_BUSINESS_SCORE = 2;

function normalized(text: string): string {
  return ` ${text
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, ' ')} `;
}

function hits(text: string, words: string[]): number {
  return words.filter((word) =>
    word.endsWith('*') ? text.includes(` ${word.slice(0, -1)}`) : text.includes(` ${word} `),
  ).length;
}

/** What kind of business the onboarding read describes, or null when it does not say enough. */
export function readBusinessModel(
  business: HomeBrandSignals['business'],
): HomeBusinessModel | null {
  if (!business) return null;
  const calls = normalized(business.calls.join(' . '));
  const descriptions = normalized(business.descriptions.join(' . '));
  let best: { model: HomeBusinessModel; score: number } | null = null;
  for (const model of TIE_ORDER) {
    const words = BUSINESS_WORDS[model];
    const score = hits(calls, words) * 2 + hits(descriptions, words);
    if (score > (best?.score ?? 0)) best = { model, score };
  }
  return best && best.score >= MIN_BUSINESS_SCORE ? best.model : null;
}

function objectiveFor(
  metric: HomeObjectiveMetric,
  role: HomeObjective['role'],
  language: HomeBoardLanguage,
): HomeObjective {
  return { id: metric, label: homeObjectiveLabel(metric, language), metric, role };
}

function issuesOf(portfolios: HomePortfolioSignal[], words: ReadingWords): HomeIssue[] {
  const issues: HomeIssue[] = [];
  for (const portfolio of portfolios) {
    if (portfolio.status !== 'active' || portfolio.applyMode === 'observe') continue;
    if (portfolio.rosterAbsent) {
      issues.push({
        portfolioId: portfolio.id,
        title: words.rosterAbsent(portfolio.name),
      });
    } else if (portfolio.staleForDays !== null && portfolio.staleForDays >= 3) {
      issues.push({
        portfolioId: portfolio.id,
        title: words.stale(portfolio.name, portfolio.staleForDays),
      });
    }
    if (portfolio.applyMode === 'autopilot' && portfolio.autopilotPaused) {
      issues.push({ portfolioId: portfolio.id, title: words.autopilotPaused(portfolio.name) });
    }
  }
  return issues;
}

function waitingOf(portfolios: HomePortfolioSignal[], words: ReadingWords): HomeOpportunity[] {
  return portfolios
    .filter((portfolio) => portfolio.status === 'active' && portfolio.applyMode !== 'observe')
    .map((portfolio) => {
      const recommendations = portfolio.pendingRecommendations;
      const moves = portfolio.pendingBudgetMoves;
      const parts = [
        recommendations > 0 ? words.recommendations(recommendations) : null,
        moves > 0 ? words.budgetMoves(moves) : null,
      ].filter((part): part is string => part !== null);
      return {
        portfolioId: portfolio.id,
        title: words.waitingIn(parts, recommendations + moves, portfolio.name),
        count: recommendations + moves,
      };
    })
    .filter((opportunity) => opportunity.count > 0)
    .sort((a, b) => b.count - a.count);
}

function modeOf(
  signals: HomeBrandSignals,
  issues: HomeIssue[],
  words: ReadingWords,
): { mode: HomeMode; reason: string } {
  const { accounts, portfolios, approvalRequired } = signals;
  if (accounts.ads + accounts.organic === 0) {
    return { mode: 'setup', reason: words.noAccount };
  }
  if (issues.length > 0) {
    return {
      mode: 'fix',
      reason: words.problemsBlock(issues.length),
    };
  }
  const acting = portfolios.filter(
    (portfolio) => portfolio.status === 'active' && portfolio.applyMode !== 'observe',
  );
  // Only a portfolio Continuum may write can apply on its own or ask for an OK: where every
  // platform's writes are off, the client applies the changes (product default 2026-10-31).
  const writable = acting.filter((portfolio) => portfolio.canWrite !== false);
  const autopilot = writable.filter((portfolio) => portfolio.applyMode === 'autopilot');
  if (autopilot.length > 0) {
    return {
      mode: 'operate',
      reason: words.operates(autopilot.length),
    };
  }
  if (writable.length > 0) {
    return {
      mode: 'approve',
      reason: words.propose(writable.length),
    };
  }
  if (acting.length > 0) {
    return {
      mode: 'recommend',
      reason: words.clientApplies,
    };
  }
  if (approvalRequired) {
    return { mode: 'approve', reason: words.approvalChain };
  }
  return {
    mode: 'recommend',
    reason: words.readsAndRecommends,
  };
}

function goalOf(
  signals: HomeBrandSignals,
  businessModel: HomeBusinessModel | null,
  language: HomeBoardLanguage,
): HomeBrandReading['goal'] {
  const words = WORDS[language];
  const suggested = businessModel
    ? [
        objectiveFor(SUGGESTED_GOALS[businessModel][0], 'primary', language),
        objectiveFor(SUGGESTED_GOALS[businessModel][1], 'secondary', language),
      ]
    : [];
  if (signals.savedGoal) {
    return {
      source: 'team',
      suggested,
      label: signals.savedGoal.label,
      detail: words.goalTeam,
    };
  }
  if (signals.accounts.ads > 0) {
    return {
      source: 'results',
      suggested,
      label: words.goalResultsLabel,
      detail: words.goalResultsDetail,
    };
  }
  const [first] = suggested;
  if (businessModel && first) {
    return {
      source: 'business',
      suggested,
      label: first.label,
      detail: words.goalBusiness(words.businessNouns[businessModel]),
    };
  }
  return {
    source: 'none',
    suggested,
    label: words.goalNoneLabel,
    detail: words.goalNoneDetail,
  };
}

function moduleReasons(
  signals: HomeBrandSignals,
  issues: HomeIssue[],
  opportunities: HomeOpportunity[],
  goal: HomeBrandReading['goal'],
  businessModel: HomeBusinessModel | null,
  words: ReadingWords,
): Record<HomeModuleId, { score: number; reason: string } | null> {
  const { ads, organic } = signals.accounts;
  const goalWord = goal.source === 'team' || goal.source === 'business' ? goal.label : null;
  const waiting = opportunities.reduce((sum, opportunity) => sum + opportunity.count, 0);
  const hasPortfolios = signals.portfolios.some((portfolio) => portfolio.status === 'active');
  return {
    setup: ads + organic === 0 ? { score: 100, reason: words.setupReason } : null,
    health: issues.length > 0 ? { score: 95, reason: words.needFixing(issues.length) } : null,
    opportunities:
      opportunities.length > 0 || hasPortfolios
        ? {
            score: waiting > 0 ? 80 : 30,
            reason: waiting > 0 ? words.waitingDecision(waiting) : words.nothingWaiting,
          }
        : null,
    performance: {
      score: ads > 0 ? 70 : 10,
      reason: ads > 0 ? words.performanceFrom(goalWord) : words.noAdAccount,
    },
    creative: {
      score: ads > 0 ? (businessModel === 'store' ? 76 : 60) : 5,
      reason:
        ads === 0
          ? words.creativeNoAccount
          : businessModel === 'store'
            ? words.creativeStore
            : words.creativeWeek,
    },
    organic: {
      score: organic > 0 ? (ads === 0 ? 90 : businessModel === 'audience' ? 74 : 50) : 8,
      reason: organic === 0 ? words.organicNone : ads === 0 ? words.organicOnly : words.organicWeek,
    },
  };
}

const FIRST_BY_MODE: Record<HomeMode, HomeModuleId | null> = {
  setup: 'setup',
  fix: 'health',
  operate: 'performance',
  approve: 'opportunities',
  recommend: null,
};

/** The Home's reading of one brand, from its signals alone, in the brand's language. */
export function readBrand(
  signals: HomeBrandSignals,
  language: HomeBoardLanguage,
): HomeBrandReading {
  const words = WORDS[language];
  const businessModel = readBusinessModel(signals.business);
  const issues = issuesOf(signals.portfolios, words);
  const opportunities = waitingOf(signals.portfolios, words);
  const { mode, reason } = modeOf(signals, issues, words);
  const goal = goalOf(signals, businessModel, language);

  const scored = moduleReasons(signals, issues, opportunities, goal, businessModel, words);
  const present = homeModuleIdSchema.options.flatMap((id) => {
    const entry = scored[id];
    return entry ? [{ id, ...entry }] : [];
  });
  const lead = FIRST_BY_MODE[mode];
  const modules = present
    .sort((a, b) => {
      if (a.id === lead) return -1;
      if (b.id === lead) return 1;
      return b.score - a.score;
    })
    .map(({ id, reason: moduleReason }) => ({ id, reason: moduleReason }));

  if (signals.accounts.ads > 0 && !signals.portfolios.some((p) => p.status === 'active')) {
    const toward = goal.source === 'results' ? words.bestResult : goal.label.toLowerCase();
    opportunities.push({
      portfolioId: null,
      title: words.groupPortfolios(toward),
      count: 0,
    });
  }

  return {
    mode,
    language,
    modeLabel: words.modes[mode],
    modeReason: reason,
    goal,
    businessModel,
    modules,
    issues,
    opportunities,
  };
}
