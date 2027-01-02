// The «Armar portafolio» card's words (cq 2026-W53 portfolio-card, mockups PC1 a / PC11 a), in the
// brand's language like the rest of the plan card. What each mode does in Meta and autopilot's
// fixed rules are the contracts' (optimizerPortfolioModeNote, optimizerPortfolioAutopilotRules);
// the field labels and mode names too (executionDiffRowWords). These are the lines around them.

import type { ExecutionTeamRole, OptimizerPortfolioParams } from '@continuum/contracts';
import { type CardLanguage, cardDateOf, cardTimeOf } from './cardCopy';

type Mode = OptimizerPortfolioParams['applyMode'];
type LeftOut = NonNullable<OptimizerPortfolioParams['leftOut']>[number];
type LimitSource = NonNullable<
  NonNullable<OptimizerPortfolioParams['autopilot']>['maxChangeSource']
>;

const ROLE_ES: Record<ExecutionTeamRole, string> = {
  owner: 'propietario',
  // The approved mockups' word («Lo activó Ana (admin)»); a teammate stays «(operador)».
  admin: 'admin',
  operator: 'operador',
  viewer: 'lector',
  client: 'cliente',
};
const ROLE_EN: Record<ExecutionTeamRole, string> = {
  owner: 'owner',
  admin: 'admin',
  operator: 'operator',
  viewer: 'viewer',
  client: 'client',
};

/** What one result is called for the objective the portfolio is scored on. */
const UNIT_ES: Record<string, string> = {
  purchase: 'compra',
  lead: 'lead',
  conversations: 'conversación',
  app_install: 'instalación',
  signup: 'registro',
  link_clicks: 'clic',
  clicks: 'clic',
  thruplays: 'reproducción',
};
const UNIT_EN: Record<string, string> = {
  purchase: 'purchase',
  lead: 'lead',
  conversations: 'conversation',
  app_install: 'install',
  signup: 'sign-up',
  link_clicks: 'click',
  clicks: 'click',
  thruplays: 'ThruPlay',
};

const who = (name: string, role: ExecutionTeamRole | null, roles: Record<ExecutionTeamRole, string>) =>
  role ? `${name} (${roles[role]})` : name;
const at = (line: string, time: string | null) => (time ? `${line} · ${time}` : line);

/** The local day of an instant, to tell today and tomorrow apart. */
const dayOf = (date: Date) => date.toDateString();

/**
 * When something runs, as the card's kv rows say it: «hoy, 10:42», «mañana, 10:42», or the date
 * («5 ene, 10:42»), in the reader's time.
 */
const whenOf = (iso: string, language: CardLanguage, words: { today: string; tomorrow: string }) => {
  const when = new Date(iso);
  const now = new Date();
  const tomorrow = new Date(now);
  tomorrow.setDate(now.getDate() + 1);
  const time = cardTimeOf(iso, language);
  const day =
    dayOf(when) === dayOf(now)
      ? words.today
      : dayOf(when) === dayOf(tomorrow)
        ? words.tomorrow
        : cardDateOf(iso, language);
  return `${day}, ${time}`;
};

const ES = {
  eyebrow: 'Portafolio del Optimizador',
  optimizer: 'Optimizador',
  titleCreated: (name: string, mode: Mode) =>
    mode === 'autopilot'
      ? `Portafolio «${name}» creado en piloto automático`
      : `Portafolio «${name}» creado`,
  /** The plan's title once renamed in «Ajustar» (the title Jaina files). */
  planTitle: (name: string) => `Crear el portafolio «${name}»`,
  unit: (objective: string) => UNIT_ES[objective] ?? 'resultado',
  objectiveNote: (unit: string) => `costo por ${unit}`,
  modeNote: {
    recommend: 'te propone, tú apruebas',
    observe: 'mide y no propone movimientos',
    autopilot: 'aplica por sí solo, dentro de sus límites',
  } satisfies Record<Mode, string>,
  todaySum: 'la suma de hoy',
  setsHead: (count: number, unit: string) =>
    `${count} ${count === 1 ? 'conjunto' : 'conjuntos'} · gasto y costo por ${unit}, 7 días`,
  perUnit: (money: string, unit: string) => `${money} por ${unit}`,
  noResults: 'sin resultados',
  leftOut: 'Quedan fuera:',
  leftOutRow: (row: LeftOut) =>
    row.reason === 'in_portfolio'
      ? row.portfolio
        ? `«${row.name}» ya está en el portafolio «${row.portfolio}»`
        : `«${row.name}» ya está en otro portafolio`
      : row.reason === 'campaign_budget'
        ? `«${row.name}» tiene presupuesto de campaña`
        : row.reason === 'lifetime_budget'
          ? `«${row.name}» tiene presupuesto total, no diario`
          : `«${row.name}» busca otro resultado`,
  free: 'Sin costo en créditos',
  reversible: 'Se puede deshacer',
  adminTurnsOn: 'Lo activa un admin',
  create: 'Crear portafolio',
  createAutopilot: 'Crear en piloto automático',
  createWith: (count: number) => `Crear con ${count} ${count === 1 ? 'conjunto' : 'conjuntos'}`,
  saveAdjustments: 'Guardar ajustes',
  cancelAdjustments: 'Cancelar ajustes',
  name: 'Nombre',
  mode: 'Modo',
  hintObserve: 'Solo observar: mide y no propone movimientos.',
  hintAutopilotMember: 'Piloto automático: lo activa un admin.',
  hintAutopilotAdmin: 'Piloto automático: aplica los movimientos por sí solo, dentro de sus límites.',
  totalOf: (count: number) =>
    `· la suma de hoy de ${count} ${count === 1 ? 'conjunto' : 'conjuntos'}`,
  pickOne: 'Elige al menos un conjunto.',
  limits: 'Límites del Optimizador',
  todayTotal: 'el total de hoy',
  /** Where the largest change per cycle comes from, said under the figure. */
  limitSource: {
    brand_raise_limit: 'el límite de subida de la marca',
    default: 'el límite por defecto',
  } satisfies Record<LimitSource, string>,
  /** The row for the Optimizer's first pass on the new portfolio. */
  firstRun: {
    recommend: 'Primer análisis',
    observe: 'Primer análisis',
    autopilot: 'Primer ciclo',
  } satisfies Record<Mode, string>,
  when: (iso: string) => whenOf(iso, 'es', { today: 'hoy', tomorrow: 'mañana' }),
  adsetsCount: (count: number) => `${count} ${count === 1 ? 'conjunto' : 'conjuntos'}`,
  see: 'Ver',
  hide: 'Ocultar',
  heldOf: (held: number, total: number) => `${held} de ${total} dentro`,
  asked: (count: number) => `${count} ${count === 1 ? 'pedido' : 'pedidos'}`,
  askedHeld: (count: number, held: number) =>
    `${count} ${count === 1 ? 'pedido' : 'pedidos'} · ${held} ${held === 1 ? 'quedó' : 'quedaron'} dentro al releer`,
  waitingBrand:
    'Esta marca pide que un administrador apruebe cada cambio. No se creó nada todavía.',
  waitingAutopilot: 'El piloto automático lo activa un administrador. No se creó nada todavía.',
  approvedBy: (name: string, role: ExecutionTeamRole | null, time: string | null) =>
    at(`Lo aprobó ${who(name, role, ROLE_ES)}`, time),
  requestedBy: (name: string, role: ExecutionTeamRole | null, time: string | null) =>
    at(`Lo pidió ${who(name, role, ROLE_ES)}`, time),
  turnedOnBy: (name: string, role: ExecutionTeamRole | null, time: string | null) =>
    at(`Lo activó ${who(name, role, ROLE_ES)}`, time),
  // A null time is a card drawn on the server, which cannot say the reader's clock (readerClock.ts).
  created: (time: string | null) =>
    at('Creado en Continuum · confirmado al releer el Optimizador', time),
  appliedNote: {
    recommend: 'Crearlo no tocó Meta. Cada movimiento que apruebes se aplica en Meta y se relee.',
    observe: 'Crearlo no tocó Meta. Solo observa: mide y no propone movimientos.',
    autopilot:
      'Crearlo no tocó Meta. Desde ahora el Optimizador aplica los movimientos en Meta por sí solo, dentro de estos límites.',
  } satisfies Record<Mode, string>,
  openOptimizer: 'Abrir en Optimizador',
  applying: 'Creando el portafolio y releyendo el Optimizador…',
  sentUnconfirmed:
    'Se pidió crear el portafolio, pero al releer el Optimizador no se pudo confirmar. Revísalo en el Optimizador o deshazlo.',
  undone: 'Se archivó el portafolio: sus conjuntos quedaron libres.',
  undoUnconfirmed:
    'Se pidió archivar el portafolio; al releer el Optimizador no se pudo confirmar. Revísalo en el Optimizador.',
  notAppliedFallback: 'No se creó el portafolio. Meta no cambió.',
  readDiffers:
    'Al releer el Optimizador, el portafolio no quedó como se aprobó. Revísalo en el Optimizador o deshazlo.',
};

const EN: typeof ES = {
  eyebrow: 'Optimizer portfolio',
  optimizer: 'Optimizer',
  titleCreated: (name, mode) =>
    mode === 'autopilot'
      ? `Portfolio “${name}” created on autopilot`
      : `Portfolio “${name}” created`,
  planTitle: (name) => `Create the portfolio “${name}”`,
  unit: (objective) => UNIT_EN[objective] ?? 'result',
  objectiveNote: (unit) => `cost per ${unit}`,
  modeNote: {
    recommend: 'it proposes, you approve',
    observe: 'it measures and proposes no moves',
    autopilot: 'it applies by itself, within its limits',
  },
  todaySum: 'today’s sum',
  setsHead: (count, unit) =>
    `${count} ad ${count === 1 ? 'set' : 'sets'} · spend and cost per ${unit}, 7 days`,
  perUnit: (money, unit) => `${money} per ${unit}`,
  noResults: 'no results',
  leftOut: 'Left out:',
  leftOutRow: (row) =>
    row.reason === 'in_portfolio'
      ? row.portfolio
        ? `“${row.name}” is already in the portfolio “${row.portfolio}”`
        : `“${row.name}” is already in another portfolio`
      : row.reason === 'campaign_budget'
        ? `“${row.name}” has a campaign budget`
        : row.reason === 'lifetime_budget'
          ? `“${row.name}” has a lifetime budget, not a daily one`
          : `“${row.name}” buys another result`,
  free: 'No credit cost',
  reversible: 'Can be undone',
  adminTurnsOn: 'An admin turns it on',
  create: 'Create portfolio',
  createAutopilot: 'Create on autopilot',
  createWith: (count) => `Create with ${count} ad ${count === 1 ? 'set' : 'sets'}`,
  saveAdjustments: 'Save adjustments',
  cancelAdjustments: 'Cancel adjustments',
  name: 'Name',
  mode: 'Mode',
  hintObserve: 'Observe only: it measures and proposes no moves.',
  hintAutopilotMember: 'Autopilot: an admin turns it on.',
  hintAutopilotAdmin: 'Autopilot: it applies the moves by itself, within its limits.',
  totalOf: (count) => `· today’s sum of ${count} ad ${count === 1 ? 'set' : 'sets'}`,
  pickOne: 'Pick at least one ad set.',
  limits: 'Optimizer limits',
  todayTotal: 'today’s total',
  limitSource: {
    brand_raise_limit: 'the brand’s raise limit',
    default: 'the default limit',
  },
  firstRun: {
    recommend: 'First analysis',
    observe: 'First analysis',
    autopilot: 'First cycle',
  },
  when: (iso) => whenOf(iso, 'en', { today: 'today', tomorrow: 'tomorrow' }),
  adsetsCount: (count) => `${count} ad ${count === 1 ? 'set' : 'sets'}`,
  see: 'See',
  hide: 'Hide',
  heldOf: (held, total) => `${held} of ${total} in`,
  asked: (count) => `${count} asked for`,
  askedHeld: (count, held) => `${count} asked for · ${held} in on reading back`,
  waitingBrand: 'This brand asks an admin to approve every change. Nothing was created yet.',
  waitingAutopilot: 'Autopilot is turned on by an admin. Nothing was created yet.',
  approvedBy: (name, role, time) => at(`Approved by ${who(name, role, ROLE_EN)}`, time),
  requestedBy: (name, role, time) => at(`Asked for by ${who(name, role, ROLE_EN)}`, time),
  turnedOnBy: (name, role, time) => at(`Turned on by ${who(name, role, ROLE_EN)}`, time),
  created: (time) => at('Created in Continuum · confirmed on reading the Optimizer back', time),
  appliedNote: {
    recommend:
      'Creating it did not touch Meta. Every move you approve is applied in Meta and read back.',
    observe: 'Creating it did not touch Meta. It only observes: it measures and proposes no moves.',
    autopilot:
      'Creating it did not touch Meta. From now on the Optimizer applies the moves in Meta by itself, within these limits.',
  },
  openOptimizer: 'Open in Optimizer',
  applying: 'Creating the portfolio and reading the Optimizer back…',
  sentUnconfirmed:
    'The portfolio was asked for, but reading the Optimizer back could not confirm it. Check it in the Optimizer or undo it.',
  undone: 'The portfolio was archived: its ad sets are free again.',
  undoUnconfirmed:
    'The portfolio was asked to be archived; reading the Optimizer back could not confirm it. Check it in the Optimizer.',
  notAppliedFallback: 'The portfolio was not created. Nothing changed in Meta.',
  readDiffers:
    'Reading the Optimizer back, the portfolio is not as it was approved. Check it in the Optimizer or undo it.',
};

export type PortfolioCopy = typeof ES;

export const portfolioCopyFor = (language: CardLanguage): PortfolioCopy =>
  language === 'en' ? EN : ES;
