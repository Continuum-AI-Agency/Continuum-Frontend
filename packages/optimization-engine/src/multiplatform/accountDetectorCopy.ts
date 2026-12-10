// ---------------------------------------------------------------------------
// What the P8 account detectors (accountDetectors.ts) write on a card, in each account
// language: one template table per detector, Spanish and English side by side under the same
// keys, so a sentence added in one language cannot be missing in the other. The detectors
// compute every figure and format it (money, shares, dates) before it reaches a template, so
// the two languages print the same figures the same way and differ only in their words.
//
// Spanish is the default: every account the detectors read today is Spanish (Ramiro,
// 2026-10-12; decision 3, 2026-11-02). Abstentions are not here — only the operators' logs and
// benches read them, and they stay English.
// ---------------------------------------------------------------------------

/** The languages a P8 card can be written in. */
export type AccountLanguage = 'es' | 'en';

/** The language a caller that names none gets: every account served today is Spanish. */
export const DEFAULT_ACCOUNT_LANGUAGE: AccountLanguage = 'es';

type Table<T> = Readonly<Record<AccountLanguage, T>>;

/** A share printed as a whole percentage: 0.857 → "86%". */
export const pct = (fraction: number): string => `${Math.round(fraction * 100)}%`;

/** A count with the noun that agrees with it; fractional counts keep one decimal. */
export const plural = (n: number, one: string, many: string): string =>
  `${Number.isInteger(n) ? n : n.toFixed(1)} ${n === 1 ? one : many}`;

/** A count printed whole, with the noun that agrees with the figure shown: "1 venta",
 *  "0 ventas", "6 conversiones" — Google's conversions are fractional, the figure is not. */
export const whole = (n: number, one: string, many: string): string => {
  const shown = n.toFixed(0);
  return `${shown} ${shown === '1' ? one : many}`;
};

/** Said after every reason on an account the client runs (profile.client_executes). */
export const HAND_OVER: Table<string> = {
  es: 'El cliente administra esta cuenta: es una recomendación para entregarle, desde aquí no se cambia nada.',
  en: 'The client runs this account: this is a recommendation to hand over, nothing here changes it.',
};

// ---------------------------------------------------------------------------
// V1 — inflated primary conversion.
// ---------------------------------------------------------------------------

type InflatedCopy = {
  headline: string;
  reason(a: {
    share: string;
    reported: string;
    names: string;
    engagedActions: number;
    realShown: string;
  }): string;
  reportedLabel: string;
  engagedLabel: string;
  realLabel: string;
  reportedCostLabel: string;
  realCostLabel: string;
  noRealResult: string;
  engagedBar: string;
  realBar: string;
  setSecondary(name: string): string;
  makePrimary(name: string): string;
  inWindow(count: string): string;
  relearn: string;
};

export const INFLATED_COPY: Table<InflatedCopy> = {
  es: {
    headline: 'La mayor parte de lo que Google cuenta como conversión es una visita',
    reason: ({ share, reported, names, engagedActions, realShown }) => {
      const marked =
        engagedActions === 1
          ? 'de una acción marcada como principal'
          : 'de acciones marcadas como principales';
      const onlyReal =
        realShown === '1'
          ? 'Solo 1 es un lead o una venta.'
          : `Solo ${realShown} son leads o ventas.`;
      return `${share} de las ${reported} conversiones que Google reporta son visitas o eventos de interacción ${marked} (${names}). ${onlyReal} Google puja por lo que está marcado como principal, así que está comprando visitas. Nuestras lecturas ya excluyen estos eventos, pero la puja de Google no.`;
    },
    reportedLabel: 'Conversiones que Google reporta',
    engagedLabel: 'De ellas, visitas y eventos de interacción',
    realLabel: 'Resultados reales (leads, ventas)',
    reportedCostLabel: 'Costo por conversión reportado',
    realCostLabel: 'Costo real por resultado',
    noRealResult: 'sin resultados reales',
    engagedBar: 'Visitas y eventos de interacción',
    realBar: 'Leads y ventas',
    setSecondary: (name) =>
      `Pon "${name}" como secundaria en Google Ads: cuenta una visita, no un contacto`,
    makePrimary: (name) => `Pon "${name}" como conversión principal`,
    inWindow: (count) => `${count} en el periodo`,
    relearn: 'Dale a la puja dos semanas para volver a aprender antes de juzgar su costo',
  },
  en: {
    headline: 'Most of what Google counts as a conversion is a visit',
    reason: ({ share, reported, names, engagedActions, realShown }) => {
      const marked =
        engagedActions === 1 ? 'from one action marked primary' : 'from actions marked primary';
      const onlyReal =
        realShown === '1' ? 'Only 1 is a lead or a sale.' : `Only ${realShown} are leads or sales.`;
      return `${share} of the ${reported} conversions Google reports are visits or attention events ${marked} (${names}). ${onlyReal} Google bids toward what is marked primary, so it is buying visits. Our own reads already leave these events out; Google's bidding does not.`;
    },
    reportedLabel: 'Conversions Google reports',
    engagedLabel: 'Of them, visits and attention events',
    realLabel: 'Real results (leads, sales)',
    reportedCostLabel: 'Reported cost per conversion',
    realCostLabel: 'Real cost per result',
    noRealResult: 'no real results',
    engagedBar: 'Visits and attention events',
    realBar: 'Leads and sales',
    setSecondary: (name) =>
      `Set "${name}" to secondary in Google Ads: it counts a visit, not a contact`,
    makePrimary: (name) => `Make "${name}" a primary conversion`,
    inWindow: (count) => `${count} in the window`,
    relearn: 'Give the bidding two weeks to relearn before judging its cost',
  },
};

// ---------------------------------------------------------------------------
// V2 — brand vs non-brand.
// ---------------------------------------------------------------------------

type BrandCopy = {
  headline(share: string): string;
  reason(a: { share: string; mixedBrand: string; mixedCampaigns: number; inflated: boolean }): string;
  pricePerReported(price: string): string;
  noReportedConversion: string;
  sourceStored: string;
  sourceInferred: string;
  brandSpendLabel: string;
  nonBrandSpendLabel: string;
  notCostPerLeadLabel: string;
  notCostPerLeadValue(share: string): string;
  brandTermsLabel(source: string): string;
  brandBar: string;
  nonBrandBar: string;
  ownCampaign: string;
  addNegatives: string;
  judgeNonBrand: string;
};

export const BRAND_COPY: Table<BrandCopy> = {
  es: {
    headline: (share) => `${share} del gasto en términos de búsqueda va a búsquedas de la marca`,
    reason: ({ share, mixedBrand, mixedCampaigns, inflated }) =>
      `${share} del gasto en términos de búsqueda (${mixedBrand}) paga búsquedas de gente que escribió la marca, dentro de ${plural(mixedCampaigns, 'campaña que también tiene', 'campañas que también tienen')} que conseguir clientes nuevos. ${inflated ? 'Las búsquedas de marca le quitan presupuesto a la captación de clientes nuevos.' : 'Las búsquedas de marca convierten barato y le quitan presupuesto a la captación de clientes nuevos.'}`,
    pricePerReported: (price) => `${price} por conversión que Google reporta`,
    noReportedConversion: 'sin conversiones que Google reporte',
    sourceStored: 'definidos por el equipo',
    sourceInferred: 'inferidos',
    brandSpendLabel: 'Gasto de marca',
    nonBrandSpendLabel: 'Gasto de no marca',
    notCostPerLeadLabel: 'No es costo por lead',
    notCostPerLeadValue: (share) =>
      `${share} de las conversiones que Google reporta son visitas o eventos de interacción`,
    brandTermsLabel: (source) => `Términos de marca (${source})`,
    brandBar: 'Marca',
    nonBrandBar: 'No marca',
    ownCampaign: 'Mueve los términos de marca a su propia campaña, con su propio presupuesto',
    addNegatives: 'Agrega los términos de marca como negativas en las campañas de no marca',
    judgeNonBrand: 'Evalúa la no marca por su propio costo por lead',
  },
  en: {
    headline: (share) => `${share} of the search-term spend goes to brand searches`,
    reason: ({ share, mixedBrand, mixedCampaigns, inflated }) =>
      `${share} of the search-term spend (${mixedBrand}) buys people who typed the brand, inside ${plural(mixedCampaigns, 'campaign that also has', 'campaigns that also have')} to find new customers. ${inflated ? 'Brand searches crowd out the budget for new customers.' : 'Brand searches convert cheaply and crowd out the budget for new customers.'}`,
    pricePerReported: (price) => `${price} per conversion Google reports`,
    noReportedConversion: 'no conversions Google reports',
    sourceStored: 'set by the team',
    sourceInferred: 'inferred',
    brandSpendLabel: 'Brand spend',
    nonBrandSpendLabel: 'Non-brand spend',
    notCostPerLeadLabel: 'Not cost per lead',
    notCostPerLeadValue: (share) =>
      `${share} of the conversions Google reports are visits or attention events`,
    brandTermsLabel: (source) => `Brand terms (${source})`,
    brandBar: 'Brand',
    nonBrandBar: 'Non-brand',
    ownCampaign: 'Move the brand terms into their own campaign, with its own budget',
    addNegatives: 'Add the brand terms as negatives in the non-brand campaigns',
    judgeNonBrand: 'Judge non-brand on its own cost per lead',
  },
};

// ---------------------------------------------------------------------------
// V3 — budget-capped while the conversion is wrong.
// ---------------------------------------------------------------------------

type CappedCopy = {
  headline(name: string, lost: string): string;
  reason(name: string, lost: string): string;
  lostLabel: string;
  budgetLabel: string;
  perDay(money: string): string;
  reportedCostLabel: string;
  shownBar: string;
  lostBar: string;
  fixFirst: string;
  thenRaise: string;
};

export const CAPPED_COPY: Table<CappedCopy> = {
  es: {
    headline: (name, lost) =>
      `${name}: ${lost} de las impresiones perdidas por presupuesto, con una conversión principal que registra visitas`,
    reason: (name, lost) =>
      `${name} pierde ${lost} de sus impresiones por presupuesto, pero la conversión principal de la cuenta registra visitas: más presupuesto hoy compra más visitas, no más leads. El aumento espera a que se corrija la conversión.`,
    lostLabel: 'Perdido por presupuesto',
    budgetLabel: 'Presupuesto',
    perDay: (money) => `${money}/día`,
    reportedCostLabel: 'Costo por conversión reportado',
    shownBar: 'Mostradas',
    lostBar: 'Perdidas por presupuesto',
    fixFirst: 'Corrige primero la conversión principal (la tarjeta de la conversión inflada)',
    thenRaise:
      'Después, deja que la tarjeta de presupuesto proponga el aumento con base en leads reales',
  },
  en: {
    headline: (name, lost) =>
      `${name}: ${lost} of impressions lost to budget, with a primary conversion that counts visits`,
    reason: (name, lost) =>
      `${name} loses ${lost} of its impressions to budget, but the account's primary conversion counts visits: a bigger budget today buys more visits, not more leads. The raise waits until the conversion is fixed.`,
    lostLabel: 'Lost to budget',
    budgetLabel: 'Budget',
    perDay: (money) => `${money}/day`,
    reportedCostLabel: 'Reported cost per conversion',
    shownBar: 'Shown',
    lostBar: 'Lost to budget',
    fixFirst: 'Fix the primary conversion first (the inflated-conversion card)',
    thenRaise: 'Then let the budget card propose the raise against real leads',
  },
};

// ---------------------------------------------------------------------------
// V4 — rescue or pause a Performance Max.
// ---------------------------------------------------------------------------

type PmaxCopy = {
  /** "against a target CPA of …", shared by the headline and the reason. */
  goal(target: string): string;
  /** `cpr` null: the campaign recorded no conversion and `spent` is all it cost. */
  headline(a: { name: string; cpr: string | null; spent: string; goal: string }): string;
  reason(a: {
    name: string;
    cpr: string | null;
    spent: string;
    goal: string;
    strengths: string | null;
    rankLost: string | null;
    perDay: string;
  }): string;
  costLabel: string;
  noConversions: string;
  targetLabel: string;
  strengthLabel: string;
  unknownStrength: string;
  noGroupRead: string;
  rankLostLabel: string;
  optionA: string;
  missing(list: string): string;
  optionB(perDay: string): string;
};

export const PMAX_COPY: Table<PmaxCopy> = {
  es: {
    goal: (target) => `frente a un CPA objetivo de ${target}`,
    headline: ({ name, cpr, spent, goal }) =>
      cpr === null
        ? `${name}: ${spent} gastados sin conversiones ${goal}`
        : `${name}: ${cpr} por conversión ${goal}`,
    reason: ({ name, cpr, spent, goal, strengths, rankLost, perDay }) =>
      `${name} cuesta ${cpr === null ? `${spent} sin ninguna conversión` : `${cpr} por conversión`} ${goal}${strengths ? `; sus grupos de recursos tienen fuerza ${strengths}` : ''}${rankLost ? ` y pierde ${rankLost} por ranking` : ''}. Rehaz sus recursos, o páusala y mueve sus ${perDay} al día.`,
    costLabel: 'Costo por conversión',
    noConversions: 'sin conversiones',
    targetLabel: 'CPA objetivo',
    strengthLabel: 'Fuerza de los recursos',
    unknownStrength: 'desconocida',
    noGroupRead: 'no se leyó ningún grupo de recursos',
    rankLostLabel: 'Perdido por ranking',
    optionA: 'Opción A — rehacer los recursos con Jaina',
    missing: (list) => `Faltan: ${list}`,
    optionB: (perDay) => `Opción B — pausarla y mover sus ${perDay}/día`,
  },
  en: {
    goal: (target) => `against a target CPA of ${target}`,
    headline: ({ name, cpr, spent, goal }) =>
      cpr === null
        ? `${name}: ${spent} spent with no conversions ${goal}`
        : `${name}: ${cpr} per conversion ${goal}`,
    reason: ({ name, cpr, spent, goal, strengths, rankLost, perDay }) =>
      `${name} costs ${cpr === null ? `${spent} with no conversions` : `${cpr} per conversion`} ${goal}${strengths ? `; its asset groups rate ${strengths}` : ''}${rankLost ? ` and it loses ${rankLost} to rank` : ''}. Rebuild its assets, or pause it and move its ${perDay} a day.`,
    costLabel: 'Cost per conversion',
    noConversions: 'no conversions',
    targetLabel: 'Target CPA',
    strengthLabel: 'Asset strength',
    unknownStrength: 'unknown',
    noGroupRead: 'no asset group read',
    rankLostLabel: 'Lost to rank',
    optionA: 'Option A — rebuild the assets with Jaina',
    missing: (list) => `Missing: ${list}`,
    optionB: (perDay) => `Option B — pause it and move its ${perDay}/day`,
  },
};

// ---------------------------------------------------------------------------
// V5 — Quality Score by service.
// ---------------------------------------------------------------------------

type QualityCopy = {
  adGroupFallback(id: string): string;
  /** "2 palabras clave con QS 3 o menos" — the subject of the headline and the reason. */
  lowKeywords(count: number, maxScore: number): string;
  headline(a: { lowKeywords: string; spend: string; share: string }): string;
  reason(a: {
    lowKeywords: string;
    count: number;
    spend: string;
    share: string;
    services: number;
    sharedPage: boolean;
  }): string;
  ownPage: string;
  sharedPageDetail(url: string | null): string;
  ownAdGroup: string;
};

export const QUALITY_COPY: Table<QualityCopy> = {
  es: {
    adGroupFallback: (id) => `Grupo de anuncios ${id}`,
    lowKeywords: (count, maxScore) =>
      `${plural(count, 'palabra clave', 'palabras clave')} con QS ${maxScore} o menos`,
    headline: ({ lowKeywords, spend, share }) =>
      `${lowKeywords}: ${spend}, ${share} del gasto en palabras clave`,
    reason: ({ lowKeywords, count, spend, share, services, sharedPage }) =>
      `${lowKeywords} ${count === 1 ? 'gastó' : 'gastaron'} ${spend} (${share} del gasto en palabras clave) en ${plural(services, 'servicio', 'servicios')}${sharedPage ? ', y todas llevan a la misma página' : ''}. Un QS bajo sube el precio de cada clic; una página y un grupo de anuncios por servicio lo mejoran.`,
    ownPage: 'Dale a cada servicio su propia página de destino, que responda a la palabra clave',
    sharedPageDetail: (url) => `Hoy todos los servicios llevan a ${url ?? 'una sola página'}`,
    ownAdGroup: 'Un grupo de anuncios por servicio, con anuncios que nombren el servicio',
  },
  en: {
    adGroupFallback: (id) => `Ad group ${id}`,
    lowKeywords: (count, maxScore) =>
      `${plural(count, 'keyword', 'keywords')} with QS ${maxScore} or less`,
    headline: ({ lowKeywords, spend, share }) =>
      `${lowKeywords}: ${spend}, ${share} of the keyword spend`,
    reason: ({ lowKeywords, spend, share, services, sharedPage }) =>
      `${lowKeywords} spent ${spend} (${share} of the keyword spend) across ${plural(services, 'service', 'services')}${sharedPage ? ', and they all land on the same page' : ''}. A low QS raises every click's price; a page and an ad group per service lift it.`,
    ownPage: 'Give each service its own landing page that answers the keyword',
    sharedPageDetail: (url) => `Today every service lands on ${url ?? 'one page'}`,
    ownAdGroup: 'One ad group per service, with ads that name the service',
  },
};

// ---------------------------------------------------------------------------
// E1 — continuity calendar.
// ---------------------------------------------------------------------------

type ContinuityCopy = {
  days(count: number): string;
  headline(days: string, ranges: string): string;
  reason(a: { days: string; ranges: string; lost: string }): string;
  darkDaysLabel: string;
  lostLabel: string;
  ongoingLabel: string;
  endedLabel: string;
  findCause: string;
  firesAgain: string;
};

export const CONTINUITY_COPY: Table<ContinuityCopy> = {
  es: {
    days: (count) => plural(count, 'día', 'días'),
    headline: (days, ranges) => `${days} sin anuncios: ${ranges}`,
    reason: ({ days, ranges, lost }) =>
      `La cuenta no mostró anuncios durante ${days} después de haber empezado a mostrarlos (${ranges}). Al promedio de sus días con anuncios, son unas ${lost} conversiones perdidas. Ninguna alerta avisó mientras ocurría.`,
    darkDaysLabel: 'Días sin anuncios',
    lostLabel: 'Conversiones perdidas (promedio de los días con anuncios)',
    ongoingLabel: 'Sigue sin anuncios desde',
    endedLabel: 'Sin anuncios',
    findCause:
      'Busca la causa en el historial de cambios y en la facturación (pago, presupuesto, políticas)',
    firesAgain: 'Esta tarjeta vuelve a aparecer el día en que la cuenta deje de mostrar anuncios',
  },
  en: {
    days: (count) => plural(count, 'day', 'days'),
    headline: (days, ranges) => `${days} without ads: ${ranges}`,
    reason: ({ days, ranges, lost }) =>
      `The account showed no ads for ${days} after it had started serving (${ranges}). At the average of its days with ads, that is about ${lost} conversions lost. Nothing raised an alarm while it happened.`,
    darkDaysLabel: 'Days without ads',
    lostLabel: 'Conversions lost (average of the days with ads)',
    ongoingLabel: 'Still without ads since',
    endedLabel: 'Without ads',
    findCause: 'Find the cause in the change history and billing (payment, budget, policy)',
    firesAgain: 'This card shows again the day the account stops showing ads',
  },
};

// ---------------------------------------------------------------------------
// E2 — a paused campaign that beat the active ones.
// ---------------------------------------------------------------------------

type PausedCopy = {
  /** `activeCpr` null: the active campaigns recorded no conversion. */
  headline(a: { name: string; cpr: string; activeCpr: string | null }): string;
  reason(a: {
    name: string;
    conversions: string;
    cpr: string;
    activeCpr: string | null;
    inflated: boolean;
  }): string;
  pausedLabel(name: string): string;
  pausedValue(conversions: string, cpr: string): string;
  activeLabel(name: string): string;
  activeNoConversions(spend: string): string;
  each(cpr: string): string;
  pausedBar(name: string): string;
  /** `budget` null: the active campaigns state no daily budget. */
  duplicate(name: string, budget: string | null): string;
  duplicateDetail: string;
};

export const PAUSED_COPY: Table<PausedCopy> = {
  es: {
    headline: ({ name, cpr, activeCpr }) =>
      `${name}, pausada: ${cpr} por conversión en 60 días, frente a ${activeCpr === null ? 'las campañas activas, sin conversiones' : `${activeCpr} de las campañas activas`}`,
    reason: ({ name, conversions, cpr, activeCpr, inflated }) =>
      `${name} está pausada, pero en 60 días consiguió ${conversions} conversiones a ${cpr} cada una, mientras las campañas activas ${activeCpr === null ? 'no tienen conversiones' : `cuestan ${activeCpr} por conversión`}.${inflated ? ' Son conversiones tal como Google las reporta; corrige la conversión principal antes de juzgar cualquiera de las dos.' : ''} Duplícala como campaña pausada, con el presupuesto de hoy, y revísala antes de que se active.`,
    pausedLabel: (name) => `${name} (pausada, 60 días)`,
    pausedValue: (conversions, cpr) => `${conversions} conv · ${cpr} cada una`,
    activeLabel: (name) => `${name} (activa)`,
    activeNoConversions: (spend) => `${spend} · sin conversiones`,
    each: (cpr) => `${cpr} cada una`,
    pausedBar: (name) => `${name} (pausada)`,
    duplicate: (name, budget) =>
      `Duplica ${name} como campaña pausada${budget ? ` con ${budget}/día` : ''}`,
    duplicateDetail: 'Revísala y luego apruébala para que se active',
  },
  en: {
    headline: ({ name, cpr, activeCpr }) =>
      `${name}, paused: ${cpr} per conversion over 60 days, against ${activeCpr === null ? 'the active campaigns, with no conversions' : `${activeCpr} for the active campaigns`}`,
    reason: ({ name, conversions, cpr, activeCpr, inflated }) =>
      `${name} is paused, yet over 60 days it got ${conversions} conversions at ${cpr} each, while the active campaigns ${activeCpr === null ? 'have no conversions' : `cost ${activeCpr} per conversion`}.${inflated ? ' These are conversions as Google reports them; fix the primary conversion before you judge either.' : ''} Duplicate it as a paused campaign, with today's budget, and review it before it runs.`,
    pausedLabel: (name) => `${name} (paused, 60 days)`,
    pausedValue: (conversions, cpr) => `${conversions} conv · ${cpr} each`,
    activeLabel: (name) => `${name} (active)`,
    activeNoConversions: (spend) => `${spend} · no conversions`,
    each: (cpr) => `${cpr} each`,
    pausedBar: (name) => `${name} (paused)`,
    duplicate: (name, budget) =>
      `Duplicate ${name} as a paused campaign${budget ? ` with ${budget}/day` : ''}`,
    duplicateDetail: 'Review it, then approve it to run',
  },
};

// ---------------------------------------------------------------------------
// E3 — conversion value map.
// ---------------------------------------------------------------------------

type ValueMapCopy = {
  /** `leadActions` 0: only the flat values are wrong. `flat`: every live action has one value. */
  headline(a: { leadActions: number; liveActions: number; flat: boolean }): string;
  reason(a: {
    leadNames: string;
    leadActions: number;
    primaryNames: string;
    liveActions: number;
    flat: boolean;
  }): string;
  primaryTodayLabel: string;
  none: string;
  actionValue(a: { count: string; primary: boolean; value: number | null }): string;
  makePrimary(name: string): string;
  giveValues: string;
  flatDetail: string;
  matchMeta: string;
};

export const VALUE_MAP_COPY: Table<ValueMapCopy> = {
  es: {
    headline: ({ leadActions, liveActions, flat }) => {
      const leads =
        leadActions === 1
          ? '1 acción de lead no es principal'
          : `${leadActions} acciones de lead no son principales`;
      if (leadActions === 0) return `Las ${liveActions} acciones de conversión tienen el mismo valor`;
      return flat
        ? `${leads} y las ${liveActions} acciones de conversión tienen el mismo valor`
        : leads;
    },
    reason: ({ leadNames, leadActions, primaryNames, liveActions, flat }) => {
      const leads = leadActions
        ? `${leadNames} ${leadActions === 1 ? 'es una acción de lead que no es principal' : 'son acciones de lead que no son principales'}, ${primaryNames ? `mientras Google puja por ${primaryNames}` : 'y ninguna acción es principal'}. `
        : '';
      const values = flat
        ? `Las ${liveActions} acciones de conversión tienen el mismo valor, así que Google no distingue un contacto de un clic en el mapa.`
        : '';
      return `${leads}${values}`.trim();
    },
    primaryTodayLabel: 'Principales hoy',
    none: 'ninguna',
    actionValue: ({ count, primary, value }) =>
      `${count} · ${primary ? 'principal' : 'secundaria'} · valor ${value ?? 'sin definir'}`,
    makePrimary: (name) => `Pon "${name}" como principal`,
    giveValues:
      'Dale a cada acción su valor para el negocio (un formulario, un chat de WhatsApp, un clic en el mapa)',
    flatDetail: 'Hoy todas tienen el mismo valor',
    matchMeta:
      'Haz que las principales coincidan con lo que el Optimizer cuenta como resultado en Meta',
  },
  en: {
    headline: ({ leadActions, liveActions, flat }) => {
      const leads =
        leadActions === 1
          ? '1 lead action is not primary'
          : `${leadActions} lead actions are not primary`;
      if (leadActions === 0) return `All ${liveActions} conversion actions carry the same value`;
      return flat ? `${leads} and all ${liveActions} conversion actions carry the same value` : leads;
    },
    reason: ({ leadNames, leadActions, primaryNames, liveActions, flat }) => {
      const leads = leadActions
        ? `${leadNames} ${leadActions === 1 ? 'is a lead action that is not primary' : 'are lead actions that are not primary'}, ${primaryNames ? `while Google bids toward ${primaryNames}` : 'and no action is primary'}. `
        : '';
      const values = flat
        ? `All ${liveActions} conversion actions carry the same value, so Google cannot tell a contact from a map click.`
        : '';
      return `${leads}${values}`.trim();
    },
    primaryTodayLabel: 'Primary today',
    none: 'none',
    actionValue: ({ count, primary, value }) =>
      `${count} · ${primary ? 'primary' : 'secondary'} · value ${value ?? 'not set'}`,
    makePrimary: (name) => `Make "${name}" primary`,
    giveValues:
      'Give each action its value to the business (a form, a WhatsApp chat, a map click)',
    flatDetail: 'Today they all carry the same value',
    matchMeta: 'Match the primaries to what the Optimizer counts as a result on Meta',
  },
};

// ---------------------------------------------------------------------------
// E4 — competitor terms.
// ---------------------------------------------------------------------------

type CompetitorCopy = {
  headline(spend: string): string;
  /** `covered`: how many of the terms this cycle's G05 negatives card already proposes. */
  reason(a: { competitors: string; spend: string; covered: number }): string;
  sourceStored: string;
  sourceInferred: string;
  spendLabel: string;
  spendValue(spend: string): string;
  perCompetitor(spend: string, terms: number): string;
  listLabel(source: string): string;
  addNegatives: string;
  coveredDetail(covered: number): string;
  correctList: string;
};

export const COMPETITOR_COPY: Table<CompetitorCopy> = {
  es: {
    headline: (spend) => `Búsquedas de competidores: ${spend} y 0 conversiones`,
    reason: ({ competitors, spend, covered }) =>
      `Las búsquedas de otras marcas (${competitors}) gastaron ${spend} sin ninguna conversión: quien busca a un competidor rara vez cambia por un anuncio.${covered ? ` ${covered === 1 ? '1 de estos términos ya está' : `${covered} de estos términos ya están`} en la tarjeta de negativas de este ciclo.` : ''}`,
    sourceStored: 'definida por el equipo',
    sourceInferred: 'inferida de los términos de búsqueda',
    spendLabel: 'Gasto en búsquedas de competidores',
    spendValue: (spend) => `${spend} · 0 conversiones`,
    perCompetitor: (spend, terms) => `${spend} · ${plural(terms, 'término', 'términos')}`,
    listLabel: (source) => `Lista de competidores (${source})`,
    addNegatives:
      'Agrega estos términos como negativas de concordancia exacta en las campañas que los compraron',
    coveredDetail: (covered) =>
      `${covered === 1 ? '1 ya propuesto' : `${covered} ya propuestos`} por la tarjeta de negativas`,
    correctList: 'Corrige la lista de competidores si algún nombre no es un competidor',
  },
  en: {
    headline: (spend) => `Competitor searches: ${spend} and 0 conversions`,
    reason: ({ competitors, spend, covered }) =>
      `Searches for other brands (${competitors}) spent ${spend} with no conversions: people looking for a competitor rarely switch on an ad.${covered ? ` ${covered === 1 ? '1 of these terms is' : `${covered} of these terms are`} already in this cycle's negatives card.` : ''}`,
    sourceStored: 'set by the team',
    sourceInferred: 'inferred from the search terms',
    spendLabel: 'Spend on competitor searches',
    spendValue: (spend) => `${spend} · 0 conversions`,
    perCompetitor: (spend, terms) => `${spend} · ${plural(terms, 'term', 'terms')}`,
    listLabel: (source) => `Competitor list (${source})`,
    addNegatives: 'Add these terms as exact-match negatives on the campaigns that bought them',
    coveredDetail: (covered) => `${covered} already proposed by the negatives card`,
    correctList: 'Correct the competitor list if a name is not a competitor',
  },
};

// ---------------------------------------------------------------------------
// P3 — off-intent terms.
// ---------------------------------------------------------------------------

/** The off-intent themes the intent detector groups terms under (OFF_INTENT_THEMES). */
export type OffIntentTheme = 'students' | 'free' | 'jobs' | 'generic_courses' | 'support';

type IntentCopy = {
  /** The name each negative list carries on the card. */
  themes: Readonly<Record<OffIntentTheme, string>>;
  terms(count: number): string;
  headline(terms: string, spend: string): string;
  reason(a: { terms: string; count: number; themes: string; spend: string; share: string }): string;
  pasteLists: string;
};

export const INTENT_COPY: Table<IntentCopy> = {
  es: {
    themes: {
      students: 'Estudiantes y tareas',
      free: 'Gratis y descargas',
      jobs: 'Empleos y sueldos',
      generic_courses: 'Búsquedas genéricas de cursos',
      support: 'Soporte y tutoriales',
    },
    terms: (count) => plural(count, 'término de búsqueda', 'términos de búsqueda'),
    headline: (terms, spend) => `${terms} sin intención de compra: ${spend} y 0 conversiones`,
    reason: ({ terms, count, themes, spend, share }) =>
      `${terms} de gente que no va a comprar (${themes}) ${count === 1 ? 'gastó' : 'gastaron'} ${spend} (${share} del gasto en términos) sin ninguna conversión.`,
    pasteLists:
      'Pega cada lista como negativas de concordancia de frase en las campañas de búsqueda',
  },
  en: {
    themes: {
      students: 'Students and homework',
      free: 'Free and downloads',
      jobs: 'Jobs and salaries',
      generic_courses: 'Generic course searches',
      support: 'Support and how-to',
    },
    terms: (count) => plural(count, 'search term', 'search terms'),
    headline: (terms, spend) => `${terms} with no purchase intent: ${spend} and 0 conversions`,
    reason: ({ terms, themes, spend, share }) =>
      `${terms} from people who will not buy (${themes}) spent ${spend} (${share} of the term spend) with no conversions.`,
    pasteLists: 'Paste each list as phrase-match negatives on the Search campaigns',
  },
};

// ---------------------------------------------------------------------------
// E5 — Google's open recommendations.
// ---------------------------------------------------------------------------

type RecommendationsCopy = {
  worth(count: number): string;
  headline(total: number, worth: string): string;
  reason(a: {
    total: number;
    worth: string;
    conflict: number;
    discard: number;
    review: number;
  }): string;
  worthBar: string;
  conflictBar: string;
  discardBar: string;
  reviewBar: string;
  apply(type: string): string;
  open(count: number): string;
};

export const RECOMMENDATIONS_COPY: Table<RecommendationsCopy> = {
  es: {
    worth: (count) => `${count} ${count === 1 ? 'vale' : 'valen'} la pena`,
    headline: (total, worth) => `${total} recomendaciones de Google, ${worth}`,
    reason: ({ total, worth, conflict, discard, review }) =>
      `Google tiene ${total} recomendaciones abiertas en esta cuenta. Pasadas por nuestras reglas: ${worth}, ${conflict} ${conflict === 1 ? 'gastaría' : 'gastarían'} más donde un resultado ya cuesta más que el objetivo, ${discard} para descartar y ${review} para revisar. Desde aquí no se aplica nada.`,
    worthBar: 'Valen la pena',
    conflictBar: 'Chocan con la meta de CPA',
    discardBar: 'Para descartar',
    reviewBar: 'Para revisar',
    apply: (type) => `Aplica en Google Ads: ${type}`,
    open: (count) => `${count} ${count === 1 ? 'abierta' : 'abiertas'}`,
  },
  en: {
    worth: (count) => `${count} worth doing`,
    headline: (total, worth) => `${total} Google recommendations, ${worth}`,
    reason: ({ total, worth, conflict, discard, review }) =>
      `Google has ${total} open recommendations on this account. Passed through our rules: ${worth}, ${conflict} that would spend more where a result already costs more than the target, ${discard} to discard and ${review} to review. Nothing is applied from here.`,
    worthBar: 'Worth doing',
    conflictBar: 'Clash with the CPA goal',
    discardBar: 'To discard',
    reviewBar: 'To review',
    apply: (type) => `Apply in Google Ads: ${type}`,
    open: (count) => `${count} open`,
  },
};

// ---------------------------------------------------------------------------
// P1 — the client-executes checklist.
// ---------------------------------------------------------------------------

type ChecklistCopy = {
  headline(applied: number, total: number): string;
  reason(a: { total: number; applied: number; pending: number }): string;
  historyNotRead: string;
  noAdGroupNamed(name: string): string;
  noCampaignNamed(name: string): string;
  nothingToCheck: string;
  seen(date: string | undefined): string;
  partial(a: { done: number; total: number; names: string; pending: number }): string;
  noMatchSince(agreedOn: string): string;
  appliedLabel: string;
  partlyAppliedLabel: string;
  pendingLabel: string;
  blocked: string;
};

export const CHECKLIST_COPY: Table<ChecklistCopy> = {
  es: {
    headline: (applied, total) => `Acciones acordadas con el cliente: ${applied} de ${total} aplicadas`,
    reason: ({ total, applied, pending }) =>
      `De ${total === 1 ? '1 acción acordada' : `las ${total} acciones acordadas`} con el cliente, ${applied} ${applied === 1 ? 'aparece' : 'aparecen'} en el historial de cambios de Google y ${pending} todavía no.`,
    historyNotRead: 'el historial de cambios no se leyó en este ciclo',
    noAdGroupNamed: (name) => `No se encontró ningún grupo de anuncios llamado "${name}"`,
    noCampaignNamed: (name) => `No se encontró ninguna campaña llamada "${name}"`,
    nothingToCheck: 'No hay nada en qué verificarlo',
    seen: (date) => `Visto en el historial de cambios el ${date}`,
    partial: ({ done, total, names, pending }) =>
      `${done} de ${total}: ${names} ${pending === 1 ? 'sigue pendiente' : 'siguen pendientes'}`,
    noMatchSince: (agreedOn) => `Acordado el ${agreedOn}; ningún cambio coincide desde entonces`,
    appliedLabel: 'Aplicadas',
    partlyAppliedLabel: 'Aplicadas a medias',
    pendingLabel: 'Pendientes',
    blocked: 'El historial de cambios no se leyó en este ciclo; los estados se desconocen.',
  },
  en: {
    headline: (applied, total) => `Actions agreed with the client: ${applied} of ${total} applied`,
    reason: ({ total, applied, pending }) =>
      `Of ${total === 1 ? 'the 1 action' : `the ${total} actions`} agreed with the client, ${applied} ${applied === 1 ? 'shows' : 'show'} in Google's change history and ${pending} ${pending === 1 ? 'does' : 'do'} not yet.`,
    historyNotRead: 'the change history was not read this cycle',
    noAdGroupNamed: (name) => `No ad group named "${name}" was found`,
    noCampaignNamed: (name) => `No campaign named "${name}" was found`,
    nothingToCheck: 'Nothing to check it on',
    seen: (date) => `Seen in the change history on ${date}`,
    partial: ({ done, total, names }) => `${done} of ${total}: ${names} still pending`,
    noMatchSince: (agreedOn) => `Agreed on ${agreedOn}; no change matches since`,
    appliedLabel: 'Applied',
    partlyAppliedLabel: 'Partly applied',
    pendingLabel: 'Pending',
    blocked: 'The change history was not read this cycle; the statuses are unknown.',
  },
};

// ---------------------------------------------------------------------------
// P2 — desktop vs mobile.
// ---------------------------------------------------------------------------

type DeviceCopy = {
  mobile: string;
  desktop: string;
  conversions(count: number): string;
  /** `each` null: the device recorded no conversion. */
  deviceValue(a: { clicks: number; conversions: string; each: string | null }): string;
  headline(a: {
    worse: string;
    better: string;
    worseShare: string;
    betterShare: string;
    worseConversions: string;
    betterConversions: string;
  }): string;
  reason(a: {
    worse: string;
    better: string;
    worseShare: string;
    betterShare: string;
    worseConversions: string;
    betterConversions: string;
  }): string;
  lowerWorse(worse: string): string;
  raiseBetter(better: string): string;
};

export const DEVICE_COPY: Table<DeviceCopy> = {
  es: {
    mobile: 'Celular',
    desktop: 'Escritorio',
    conversions: (count) => whole(count, 'conversión', 'conversiones'),
    deviceValue: ({ clicks, conversions, each }) =>
      `${clicks} ${clicks === 1 ? 'clic' : 'clics'} · ${conversions} conv · ${each ? `${each} cada una` : 'sin conversiones'}`,
    headline: ({ worse, better, worseShare, betterShare, worseConversions, betterConversions }) =>
      `${worse}: ${worseShare} del gasto y ${worseConversions}; ${better.toLowerCase()}: ${betterShare} y ${betterConversions}`,
    reason: ({ worse, better, worseShare, betterShare, worseConversions, betterConversions }) =>
      `En ${worse.toLowerCase()} se va ${worseShare} del gasto y hay ${worseConversions}; en ${better.toLowerCase()}, ${betterConversions} con ${betterShare}. Baja el ajuste de puja en ${worse.toLowerCase()}, o puja más en ${better.toLowerCase()}.`,
    lowerWorse: (worse) => `Pon un ajuste de puja de −50% en ${worse.toLowerCase()} para empezar`,
    raiseBetter: (better) => `O sube el ajuste de puja en ${better.toLowerCase()}`,
  },
  en: {
    mobile: 'Mobile',
    desktop: 'Desktop',
    conversions: (count) => whole(count, 'conversion', 'conversions'),
    deviceValue: ({ clicks, conversions, each }) =>
      `${clicks} ${clicks === 1 ? 'click' : 'clicks'} · ${conversions} conv · ${each ? `${each} each` : 'no conversions'}`,
    headline: ({ worse, better, worseShare, betterShare, worseConversions, betterConversions }) =>
      `${worse}: ${worseShare} of the spend and ${worseConversions}; ${better.toLowerCase()}: ${betterShare} and ${betterConversions}`,
    reason: ({ worse, better, worseShare, betterShare, worseConversions, betterConversions }) =>
      `${worse} takes ${worseShare} of the spend and gets ${worseConversions}; ${better.toLowerCase()} gets ${betterConversions} on ${betterShare}. Lower the ${worse.toLowerCase()} bid adjustment, or bid more on ${better.toLowerCase()}.`,
    lowerWorse: (worse) => `Set a ${worse.toLowerCase()} bid adjustment of −50% to start`,
    raiseBetter: (better) => `Or raise the ${better.toLowerCase()} bid adjustment`,
  },
};

// ---------------------------------------------------------------------------
// P4 — spend per course line against the agreed split.
// ---------------------------------------------------------------------------

type CourseLineCopy = {
  /** "ITSM 10% frente a 40%" — one line off its agreed share. */
  versusAgreed(line: string, share: string, target: string): string;
  headline(off: readonly string[]): string;
  reason(off: readonly string[], mixed: readonly string[]): string;
  /** `each` null: the line recorded no conversion. */
  lineValue(a: { spend: string; conversions: string; each: string | null }): string;
  unassignedLabel: string;
  move(a: { lower: boolean; line: string; target: string }): string;
  today(share: string): string;
  split(campaigns: string): string;
};

export const COURSE_LINE_COPY: Table<CourseLineCopy> = {
  es: {
    versusAgreed: (line, share, target) => `${line} ${share} frente a ${target}`,
    headline: (off) => `Gasto por línea de cursos: ${off.map((v) => `${v} acordado`).join('; ')}`,
    reason: (off, mixed) =>
      `El gasto por línea de cursos se aleja del reparto acordado: ${off.join('; ')}.${mixed.length ? ` ${mixed.join(', ')} ${mixed.length === 1 ? 'mezcla varias líneas en una sola campaña; aquí se separa' : 'mezclan varias líneas en una campaña cada una; aquí se separan'} por grupo de anuncios.` : ''}`,
    lineValue: ({ spend, conversions, each }) =>
      `${spend} · ${conversions} conv · ${each ? `${each} cada una` : 'sin conversiones'}`,
    unassignedLabel: 'Sin línea asignada',
    move: ({ lower, line, target }) => `${lower ? 'Baja' : 'Sube'} el gasto de ${line} hacia ${target}`,
    today: (share) => `${share} hoy`,
    split: (campaigns) => `Separa ${campaigns} para que cada línea tenga su propio presupuesto`,
  },
  en: {
    versusAgreed: (line, share, target) => `${line} ${share} against ${target}`,
    headline: (off) => `Spend by course line: ${off.map((v) => `${v} agreed`).join('; ')}`,
    reason: (off, mixed) =>
      `Spend by course line is off the agreed split: ${off.join('; ')}.${mixed.length ? ` ${mixed.join(', ')} ${mixed.length === 1 ? 'mixes several lines in one campaign; it is split' : 'mix several lines in one campaign each; they are split'} here by ad group.` : ''}`,
    lineValue: ({ spend, conversions, each }) =>
      `${spend} · ${conversions} conv · ${each ? `${each} each` : 'no conversions'}`,
    unassignedLabel: 'Not mapped to a line',
    move: ({ lower, line, target }) => `${lower ? 'Lower' : 'Raise'} ${line} spend toward ${target}`,
    today: (share) => `${share} today`,
    split: (campaigns) => `Split ${campaigns} so each line has its own budget`,
  },
};

// ---------------------------------------------------------------------------
// P5 — from lead to sale.
// ---------------------------------------------------------------------------

type FunnelCopy = {
  /** "1 venta por $737 MXN". */
  salesWorth(sales: number, value: string): string;
  headline(a: { leads: string; salesWorth: string; roas: string }): string;
  /** `lowQs` null: no core keyword scores low. */
  reason(a: {
    leads: string;
    salesWorth: string;
    spend: string;
    roas: string;
    lowQs: string | null;
  }): string;
  clicksLabel: string;
  leadsLabel: string;
  salesLabel: string;
  judgeOnSales: string;
  pagePerCourse: string;
  blocked: string;
};

export const FUNNEL_COPY: Table<FunnelCopy> = {
  es: {
    salesWorth: (sales, value) => `${whole(sales, 'venta', 'ventas')} por ${value}`,
    headline: ({ leads, salesWorth, roas }) => `${leads} leads y ${salesWorth}: ROAS ${roas}`,
    reason: ({ leads, salesWorth, spend, roas, lowQs }) =>
      `${leads} leads se convirtieron en ${salesWorth} con ${spend} de gasto (ROAS ${roas}). La cantidad de leads se ve bien; los leads no compran.${lowQs ? ` Las palabras clave centrales tienen QS bajo: ${lowQs}.` : ''}`,
    clicksLabel: 'Clics',
    leadsLabel: 'Leads',
    salesLabel: 'Ventas',
    judgeOnSales: 'Evalúa las campañas por ventas, no por leads, cuando la venta se mida',
    pagePerCourse: 'Una página de destino por curso para las palabras clave con QS bajo',
    blocked:
      'Lead → venta en GoHighLevel → WooCommerce: todavía no existe un conector (se buscó en el Backend, MCP y Supabase el 2026-10-29). Esta tarjeta usa la conversión de venta de Google y GA4 cuando está vinculado.',
  },
  en: {
    salesWorth: (sales, value) => `${whole(sales, 'sale', 'sales')} worth ${value}`,
    headline: ({ leads, salesWorth, roas }) => `${leads} leads and ${salesWorth}: ROAS ${roas}`,
    reason: ({ leads, salesWorth, spend, roas, lowQs }) =>
      `${leads} leads became ${salesWorth} on ${spend} of spend (ROAS ${roas}). The lead count looks fine; the leads do not buy.${lowQs ? ` The core keywords have a low QS: ${lowQs}.` : ''}`,
    clicksLabel: 'Clicks',
    leadsLabel: 'Leads',
    salesLabel: 'Sales',
    judgeOnSales: 'Judge the campaigns on sales, not leads, once the sale is measured',
    pagePerCourse: 'One landing page per course for the low-QS keywords',
    blocked:
      'Lead → sale in GoHighLevel → WooCommerce: no connector exists yet (Backend, MCP and Supabase searched on 2026-10-29). This card uses Google’s own sale conversion, and GA4 when it is linked.',
  },
};
