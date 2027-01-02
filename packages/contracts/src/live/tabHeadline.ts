// Continuum Live — a base tab opens with its conclusion (owner pick 4B, 2026-12-28).
//
// Each base tab (Canales pagos, Orgánico, Creativos: the starters, Backend App/live/starters.ts)
// opens like an answer: the conclusion in large type, naming the metric ("Meta trae 3 de cada 4
// tours programados, pero en Google el costo por tour programado es 10% menor"), beside it the one
// drawing that proves it, and under it a single decision whose button shows the change, before and
// after. Nothing applies from here: the decision is handed to the chat, which prepares it in
// Ejecutar, and only a person's approval there applies it (concept, move 1).
//
// The opening is written from the tab's OWN modules as they are served (same reads, same client
// cleaning, the brand's content language): no read of its own, no model. The Backend attaches it
// when it serves a base tab (`LiveNowResponse.headline`); the Frontend writes it again with this
// same function whenever a module of the tab changes on screen, so the two never read differently.
// When the data is not there it says so plainly (`status: 'missing'`), never a guess.
//
// Pure. Byte-identical in both contracts copies.

import { z } from 'zod';
import {
  type BreakdownData,
  type KpiStripData,
  type LiveFigure,
  liveFigureSchema,
  liveMediaItemSchema,
  type MediaGridData,
  type TableData,
} from './archetypes';
import { type LiveLocale, liveLocaleSchema } from './catalog';
import { executionDiffSchema } from './executions';
import { formatLiveCount, formatLiveMoney } from './format';
import type { LiveModule } from './module';

export const LIVE_TAB_KEYS = ['paid', 'organic', 'creative'] as const;
export const liveTabKeySchema = z.enum(LIVE_TAB_KEYS);
export type LiveTabKey = z.infer<typeof liveTabKeySchema>;

/** The drawing that proves the conclusion: one per tab. */
export const liveTabProofSchema = z.discriminatedUnion('kind', [
  /**
   * One block per paid channel: width is its results, height what each one costs. A lone channel
   * is drawn against its own window before (P2 a): that block is `earlier`, drawn muted.
   */
  z.object({
    kind: z.literal('channels'),
    widthLabel: z.string().min(1),
    heightLabel: z.string().min(1),
    bars: z
      .array(
        z.object({
          key: z.string().min(1),
          label: z.string().min(1),
          width: liveFigureSchema,
          height: liveFigureSchema,
          earlier: z.boolean().optional(),
        }),
      )
      .min(1)
      .max(6),
  }),
  /** Shares of one total (the reach each organic format brings). */
  z.object({
    kind: z.literal('shares'),
    label: z.string().min(1),
    bars: z
      .array(
        z.object({
          key: z.string().min(1),
          label: z.string().min(1),
          share: z.number().min(0).max(1),
          figure: liveFigureSchema,
        }),
      )
      .min(1)
      .max(6),
    /** The bar the sentence is about. */
    lead: z.string().optional(),
  }),
  /** The creatives the sentence names, as their pictures. */
  z.object({
    kind: z.literal('creatives'),
    items: z
      .array(
        z.object({
          id: z.string().min(1),
          label: z.string().min(1),
          kind: liveMediaItemSchema.shape.kind,
          thumbnailUrl: z.string().nullable(),
          figures: z.array(liveFigureSchema).max(2),
        }),
      )
      .min(1)
      .max(4),
    lead: z.string().optional(),
  }),
]);
export type LiveTabProof = z.infer<typeof liveTabProofSchema>;

/**
 * The one decision a tab proposes. It is never applied from the tab: `ask` hands it to the chat,
 * which prepares it in Ejecutar (the existing approve path) for a person to approve.
 */
export const liveTabDecisionSchema = z.object({
  /** What Live would do, one line ("Pausar Video 15s"). */
  title: z.string().min(1).max(200),
  /** The expected effect, marked as an estimate when it is one. */
  impact: z.string().min(1).max(200).optional(),
  /** `platform_change`: an ad platform would change once approved; `human_task`: a person does it. */
  kind: z.enum(['platform_change', 'human_task']),
  /** Each object it touches and each field, before → after (Ejecutar's own diff shape). */
  changes: z.array(executionDiffSchema).min(1).max(4),
  /** What the chat is asked, in the person's words, to prepare it for approval. */
  ask: z.string().min(1).max(600),
});
export type LiveTabDecision = z.infer<typeof liveTabDecisionSchema>;

export const liveTabHeadlineSchema = z.object({
  tab: liveTabKeySchema,
  /** The language it is written in: the brand's content language, as the tab's modules. */
  locale: liveLocaleSchema,
  /** `answer`: it concludes from the tab's data; `missing`: it says plainly what is missing. */
  status: z.enum(['answer', 'missing']),
  /** The conclusion: one sentence that names the metric. */
  text: z.string().min(1).max(320),
  /** Words of `text` drawn in violet (the figure it stands on); always a substring of `text`. */
  emphasis: z.string().min(1).optional(),
  /** The tab and its window, over the sentence ("Canales pagos · Últimos 7 días"). */
  kicker: z.string().min(1),
  proof: liveTabProofSchema.optional(),
  decision: liveTabDecisionSchema.optional(),
  /** The modules it reads (ids): the decision's "prepare" goes through the first one. */
  from: z.array(z.string().min(1)).max(8),
  /** The newest `asOf` of those reads. */
  asOf: z.string().optional(),
});
export type LiveTabHeadline = z.infer<typeof liveTabHeadlineSchema>;

/** The module each tab concludes from first, then the ones that add to it. */
export const LIVE_TAB_SOURCES: Readonly<Record<LiveTabKey, readonly string[]>> = {
  paid: ['paid-channels-glance'],
  organic: ['organic-format-mix', 'organic-kpi-strip', 'organic-period-compare'],
  creative: ['creative-scale-pause'],
};

// --- words ------------------------------------------------------------------------------------

const TAB_NAME: Record<LiveTabKey, Record<LiveLocale, string>> = {
  paid: { es: 'Canales pagos', en: 'Paid channels' },
  organic: { es: 'Orgánico', en: 'Organic' },
  creative: { es: 'Creativos', en: 'Creatives' },
};

/** The windows a starter module reads, by its own param ("d7" paid, "last_30d" organic). */
/** `before`: the window of the same length just before it, as a lone channel's earlier block says. */
const WINDOW_WORDS: Record<
  string,
  Record<LiveLocale, { label: string; inside: string; before: string }>
> = {
  d3: {
    es: { label: 'Últimos 3 días', inside: 'en 3 días', before: '3 días antes' },
    en: { label: 'Last 3 days', inside: 'over 3 days', before: 'Previous 3 days' },
  },
  d7: {
    es: { label: 'Últimos 7 días', inside: 'en 7 días', before: 'Semana anterior' },
    en: { label: 'Last 7 days', inside: 'over 7 days', before: 'Previous week' },
  },
  d14: {
    es: { label: 'Últimos 14 días', inside: 'en 14 días', before: '14 días antes' },
    en: { label: 'Last 14 days', inside: 'over 14 days', before: 'Previous 14 days' },
  },
  d30: {
    es: { label: 'Últimos 30 días', inside: 'en 30 días', before: 'Mes anterior' },
    en: { label: 'Last 30 days', inside: 'over 30 days', before: 'Previous month' },
  },
  last_7d: {
    es: { label: 'Últimos 7 días', inside: 'en 7 días', before: 'Semana anterior' },
    en: { label: 'Last 7 days', inside: 'over 7 days', before: 'Previous week' },
  },
  last_14d: {
    es: { label: 'Últimos 14 días', inside: 'en 14 días', before: '14 días antes' },
    en: { label: 'Last 14 days', inside: 'over 14 days', before: 'Previous 14 days' },
  },
  last_30d: {
    es: { label: 'Últimos 30 días', inside: 'en 30 días', before: 'Mes anterior' },
    en: { label: 'Last 30 days', inside: 'over 30 days', before: 'Previous month' },
  },
  last_90d: {
    es: { label: 'Últimos 90 días', inside: 'en 90 días', before: '90 días antes' },
    en: { label: 'Last 90 days', inside: 'over 90 days', before: 'Previous 90 days' },
  },
};

/** The window each tab's source module reads when neither its params nor its data name one: what
 *  a server from before the data named it read (the paid glance names `d30` since ML3 a). */
const DEFAULT_WINDOW: Record<LiveTabKey, string | null> = {
  paid: 'd7',
  organic: 'last_30d',
  creative: null,
};

const COPY = {
  es: {
    reading: (what: string) =>
      `Todavía estoy leyendo ${what}; la conclusión aparece cuando llegue.`,
    failed: (what: string) => `No pude leer ${what}, así que todavía no hay conclusión.`,
    paidWhat: 'tus canales pagos',
    organicWhat: 'tus cuentas orgánicas',
    creativeWhat: 'tus creativos',
    noSpend: (window: string) => `Tus canales pagos no invirtieron ${window}.`,
    unreadOnly: (names: string) =>
      `No pude leer ${names}, así que todavía no hay conclusión de tus canales pagos.`,
    unreadToo: (names: string) => `. No pude leer ${names}`,
    and: ' y ',
    noResults: (spent: string, window: string) =>
      `Tus canales pagos invirtieron ${spent} ${window}, pero no midieron resultados.`,
    oneChannel: (channel: string, results: string, kind: string, costLabel: string, cost: string) =>
      `${channel} trajo ${results} ${kind} con un ${costLabel} de ${cost}`,
    versusBefore: (pct: string, down: boolean) =>
      `, ${pct} ${down ? 'menos' : 'más'} que el periodo anterior`,
    share: (share: string, kind: string) => `${share} ${kind}`,
    shareOf: (pct: string, kind: string) => `el ${pct} de tus ${kind}`,
    fraction: (n: number, d: number) => `${n} de cada ${d}`,
    leaderCheapest: (leader: string, share: string, costLabel: string) =>
      `${leader} trae ${share} y con el ${costLabel} más bajo`,
    leaderNotCheapest: (
      leader: string,
      share: string,
      cheap: string,
      costLabel: string,
      pct: string,
    ) => `${leader} trae ${share}, pero en ${cheap} el ${costLabel} es ${pct} menor`,
    lower: (pct: string) => `${pct} menor`,
    width: (kind: string) => `Ancho: ${kind}`,
    height: (costLabel: string) => `Alto: ${costLabel}`,
    moveTitle: (from: string, to: string) => `Pasar 10% de la inversión de ${from} a ${to}`,
    moveImpact: (n: string, kind: string, window: string) => `+${n} ${kind} ${window}, estimado`,
    spendRow: (window: string) => `Inversión (${window.toLowerCase()})`,
    moveAsk: (from: string, to: string) =>
      `Prepara para aprobar el cambio de pasar 10% de la inversión de ${from} a ${to}: dime qué campañas tocarías y con qué presupuesto, antes y después.`,
    noOrganic: 'Todavía no hay datos de tus cuentas orgánicas para concluir.',
    formatLeads: (format: string, reach: string, posts: string | null) =>
      posts
        ? `El formato ${format} trae ${reach} de tu alcance con ${posts} de tus publicaciones`
        : `El formato ${format} trae ${reach} de tu alcance`,
    reachMoved: (value: string, pct: string, down: boolean) =>
      `Tu alcance ${down ? 'bajó' : 'subió'} ${pct} frente al periodo anterior, a ${value}`,
    reachOnly: (value: string) => `Tu alcance fue de ${value}`,
    reachShare: 'Parte del alcance',
    postsTitle: (k: number, from: string, to: string) =>
      `Pasar ${k} publicaciones de ${from} a ${to} el próximo mes`,
    postsImpact: (gain: string) => `+${gain} de alcance, estimado`,
    postsRow: 'Publicaciones al mes',
    postsAsk: (k: number, from: string, to: string) =>
      `Prepara para aprobar el plan del próximo mes con ${k} publicaciones más de ${to} y ${k} menos de ${from}.`,
    noCreatives: 'Todavía no hay creativos con resultados medidos para concluir.',
    creativeBest: (name: string, kind: string, n: string, costLabel: string, cost: string) =>
      `${name} trae más ${kind} (${n}) y con el ${costLabel} más bajo (${cost})`,
    creativeSplit: (
      name: string,
      kind: string,
      n: string,
      cheap: string,
      costLabel: string,
      cost: string,
    ) => `${name} trae más ${kind} (${n}), pero ${cheap} tiene el ${costLabel} más bajo (${cost})`,
    pauseTitle: (name: string) => `Pausar ${name}`,
    pauseImpact: (spend: string, costLabel: string, cost: string | null) =>
      cost
        ? `Gastó ${spend} con un ${costLabel} de ${cost}`
        : `Gastó ${spend} sin resultados medidos`,
    statusRow: 'Estado',
    active: 'Activo',
    paused: 'En pausa',
    pauseAsk: (name: string) => `Prepara para aprobar la pausa del anuncio "${name}".`,
  },
  en: {
    reading: (what: string) => `I am still reading ${what}; the conclusion shows when it lands.`,
    failed: (what: string) => `I could not read ${what}, so there is no conclusion yet.`,
    paidWhat: 'your paid channels',
    organicWhat: 'your organic accounts',
    creativeWhat: 'your creatives',
    noSpend: (window: string) => `Your paid channels did not spend ${window}.`,
    unreadOnly: (names: string) =>
      `I could not read ${names}, so there is no conclusion for your paid channels yet.`,
    unreadToo: (names: string) => `. I could not read ${names}`,
    and: ' and ',
    noResults: (spent: string, window: string) =>
      `Your paid channels spent ${spent} ${window}, but measured no results.`,
    oneChannel: (channel: string, results: string, kind: string, costLabel: string, cost: string) =>
      `${channel} brought ${results} ${kind} at a ${costLabel} of ${cost}`,
    versusBefore: (pct: string, down: boolean) =>
      `, ${pct} ${down ? 'lower' : 'higher'} than the period before`,
    share: (share: string, kind: string) => `${share} ${kind}`,
    shareOf: (pct: string, kind: string) => `${pct} of your ${kind}`,
    fraction: (n: number, d: number) => `${n} in ${d}`,
    leaderCheapest: (leader: string, share: string, costLabel: string) =>
      `${leader} brings ${share} at the lowest ${costLabel}`,
    leaderNotCheapest: (
      leader: string,
      share: string,
      cheap: string,
      costLabel: string,
      pct: string,
    ) => `${leader} brings ${share}, but ${cheap}'s ${costLabel} is ${pct} lower`,
    lower: (pct: string) => `${pct} lower`,
    width: (kind: string) => `Width: ${kind}`,
    height: (costLabel: string) => `Height: ${costLabel}`,
    moveTitle: (from: string, to: string) => `Move 10% of ${from}'s spend to ${to}`,
    moveImpact: (n: string, kind: string, window: string) => `+${n} ${kind} ${window}, estimated`,
    spendRow: (window: string) => `Spend (${window.toLowerCase()})`,
    moveAsk: (from: string, to: string) =>
      `Prepare for approval the change of moving 10% of ${from}'s spend to ${to}: tell me which campaigns you would change and their budgets, before and after.`,
    noOrganic: 'There is no data from your organic accounts to conclude from yet.',
    formatLeads: (format: string, reach: string, posts: string | null) =>
      posts
        ? `The ${format} format brings ${reach} of your reach from ${posts} of your posts`
        : `The ${format} format brings ${reach} of your reach`,
    reachMoved: (value: string, pct: string, down: boolean) =>
      `Your reach ${down ? 'fell' : 'rose'} ${pct} vs. the period before, to ${value}`,
    reachOnly: (value: string) => `Your reach was ${value}`,
    reachShare: 'Share of reach',
    postsTitle: (k: number, from: string, to: string) =>
      `Move ${k} posts from ${from} to ${to} next month`,
    postsImpact: (gain: string) => `+${gain} reach, estimated`,
    postsRow: 'Posts a month',
    postsAsk: (k: number, from: string, to: string) =>
      `Prepare for approval next month's plan with ${k} more ${to} posts and ${k} fewer ${from} posts.`,
    noCreatives: 'There are no creatives with measured results to conclude from yet.',
    creativeBest: (name: string, kind: string, n: string, costLabel: string, cost: string) =>
      `${name} brings the most ${kind} (${n}) at the lowest ${costLabel} (${cost})`,
    creativeSplit: (
      name: string,
      kind: string,
      n: string,
      cheap: string,
      costLabel: string,
      cost: string,
    ) =>
      `${name} brings the most ${kind} (${n}), but ${cheap} has the lowest ${costLabel} (${cost})`,
    pauseTitle: (name: string) => `Pause ${name}`,
    pauseImpact: (spend: string, costLabel: string, cost: string | null) =>
      cost
        ? `Spent ${spend} at a ${costLabel} of ${cost}`
        : `Spent ${spend} with no results measured`,
    statusRow: 'Status',
    active: 'Active',
    paused: 'Paused',
    pauseAsk: (name: string) => `Prepare for approval pausing the ad "${name}".`,
  },
} as const;

// --- reading the tab's modules ----------------------------------------------------------------

type Read<T> = { module: LiveModule; data: T };

/** The tab's first module of this type, and its data when it is ready. */
function readOf<T>(modules: readonly LiveModule[], type: string): Read<T> | LiveModule | null {
  const module = modules.find((m) => m.type === type && m.state !== 'removed');
  if (!module) return null;
  const envelope = module.envelope as { status: string; data?: unknown };
  if (envelope.status !== 'ready' || envelope.data === undefined || envelope.data === null)
    return module;
  return { module, data: envelope.data as T };
}

const isRead = <T>(value: Read<T> | LiveModule | null): value is Read<T> =>
  value !== null && 'data' in value && 'module' in value;

/** The module behind a read, ready or not. */
const moduleOfRead = <T>(value: Read<T> | LiveModule | null): LiveModule | null =>
  value === null ? null : isRead(value) ? value.module : value;

/** A label as it sits inside a sentence: its first letter lower case unless it is a name. */
const inSentence = (label: string): string =>
  /^[A-ZÁÉÍÓÚÑ][a-záéíóúñ]/.test(label) && !/^[A-Z]{2}/.test(label)
    ? `${label.charAt(0).toLowerCase()}${label.slice(1)}`
    : label;

/** A whole percent, as the mockups write it in both languages ("10%"). */
const percent = (fraction: number): string => `${Math.round(Math.abs(fraction) * 100)}%`;

const valueOf = (figure: LiveFigure | undefined): number | null =>
  figure && typeof figure.value === 'number' && Number.isFinite(figure.value) ? figure.value : null;

const money = (value: number, currency: string | undefined, locale: LiveLocale): string =>
  formatLiveMoney(value, currency ?? null, locale);

const count = (value: number, locale: LiveLocale): string =>
  formatLiveCount(Math.round(value), locale, true);

/** "3 de cada 4" when the share sits on a simple fraction; otherwise "el 68% de tus …". */
function shareWords(share: number, kind: string, locale: LiveLocale): string {
  const copy = COPY[locale];
  for (const [n, d] of [
    [1, 2],
    [2, 3],
    [3, 4],
    [4, 5],
    [9, 10],
  ] as const) {
    if (Math.abs(share - n / d) <= 0.025) return copy.share(copy.fraction(n, d), kind);
  }
  return copy.shareOf(percent(share), kind);
}

/** The window the source was read over: its own param, else the one its data names (ML3 a), else
 *  the tab's default. */
function windowOf(tab: LiveTabKey, source: LiveModule | null, locale: LiveLocale) {
  const known = (value: unknown): value is string =>
    typeof value === 'string' && WINDOW_WORDS[value] !== undefined;
  const param = source?.params?.window;
  const data = source?.envelope.status === 'ready' ? source.envelope.data : null;
  const read = data && typeof data === 'object' ? (data as { window?: unknown }).window : undefined;
  const key = known(param) ? param : known(read) ? read : DEFAULT_WINDOW[tab];
  return key ? (WINDOW_WORDS[key]?.[locale] ?? null) : null;
}

function newestAsOf(modules: readonly LiveModule[]): string | undefined {
  let newest: string | undefined;
  for (const module of modules) {
    const asOf = (module.envelope as { asOf?: string }).asOf;
    if (asOf && (!newest || asOf > newest)) newest = asOf;
  }
  return newest;
}

type Draft = Omit<LiveTabHeadline, 'tab' | 'locale' | 'kicker' | 'from' | 'asOf'> & {
  used: LiveModule[];
};

const missing = (text: string, used: LiveModule[] = []): Draft => ({
  status: 'missing',
  text,
  used,
});

/** What a source that is not ready says: still reading, or could not be read. */
function notReady(module: LiveModule | null, what: string, locale: LiveLocale): Draft {
  const copy = COPY[locale];
  if (module && (module.envelope as { status: string }).status === 'pending')
    return missing(copy.reading(what), [module]);
  return missing(copy.failed(what), module ? [module] : []);
}

// --- Canales pagos ------------------------------------------------------------------------------

type Channel = {
  key: string;
  label: string;
  spend: LiveFigure | undefined;
  results: LiveFigure | undefined;
  cost: LiveFigure | undefined;
};

/** A figure as it stood in the window before: its delta's exact baseline, the delta dropped. */
function before(figure: LiveFigure | undefined): LiveFigure | null {
  const baseline = figure?.delta?.baseline;
  if (!figure || baseline === undefined || !(baseline > 0)) return null;
  const { delta: _delta, ...rest } = figure;
  return { ...rest, value: baseline };
}

/**
 * A lone channel's proof (owner P2 a, 2027-01-01): with no other channel in the same result, it is
 * drawn against its own window before, of the same length («Mes anterior» over 30 days), that one
 * first and muted. None when the read did not keep the values before.
 */
function aloneAgainstBefore(
  channel: Channel,
  window: { label: string; before: string } | null,
  copy: (typeof COPY)[LiveLocale],
  kind: string,
  costLabel: string,
): LiveTabProof | undefined {
  const results = before(channel.results);
  const cost = before(channel.cost);
  if (!window || !results || !cost || !channel.results || !channel.cost) return undefined;
  return {
    kind: 'channels',
    widthLabel: copy.width(kind),
    heightLabel: copy.height(costLabel),
    bars: [
      {
        key: `${channel.key}:before`,
        label: window.before,
        earlier: true,
        width: results,
        height: cost,
      },
      { key: channel.key, label: window.label, width: channel.results, height: channel.cost },
    ],
  };
}

function paidDraft(modules: readonly LiveModule[], locale: LiveLocale): Draft {
  const copy = COPY[locale];
  const read = readOf<TableData>(modules, 'paid-channels-glance');
  if (!isRead(read)) return notReady(read, copy.paidWhat, locale);
  const used = [read.module];
  const window = windowOf('paid', read.module, locale);
  const inside = window?.inside ?? '';
  const channels: Channel[] = (read.data.rows ?? []).map((row) => ({
    key: row.key,
    label: row.cells.platform?.text ?? row.key,
    spend: row.cells.spend?.figure,
    results: row.cells.results?.figure,
    cost: row.cells.cpr?.figure,
  }));
  const spending = channels.filter((c) => (valueOf(c.spend) ?? 0) > 0);
  // A channel whose spend came back empty was not read: said plainly, never counted as zero.
  const unread = channels.filter((c) => valueOf(c.spend) === null).map((c) => c.label);
  const unreadNames = [unread.slice(0, -1).join(', '), unread.at(-1)]
    .filter(Boolean)
    .join(copy.and);
  const unreadToo = unread.length > 0 ? copy.unreadToo(unreadNames) : '';
  if (spending.length === 0)
    return missing(
      unread.length > 0 ? copy.unreadOnly(unreadNames) : copy.noSpend(inside).replace(/\s+\./, '.'),
      used,
    );
  const measured = spending.filter(
    (c) => (valueOf(c.results) ?? 0) > 0 && (valueOf(c.cost) ?? 0) > 0,
  );
  if (measured.length === 0) {
    const total = spending.reduce((sum, c) => sum + (valueOf(c.spend) ?? 0), 0);
    return missing(
      copy
        .noResults(money(total, spending[0]?.spend?.currency, locale), inside)
        .replace(/\s+,/, ',')
        .replace(/[.]$/, unreadToo),
      used,
    );
  }
  const first = measured[0] as Channel;
  const kindLabel = (first.results as LiveFigure).label;
  const costLabel = inSentence((first.cost as LiveFigure).label);
  const kind = inSentence(kindLabel);
  const same = measured.filter((c) => c.results?.label === kindLabel);
  const byResults = [...same].sort((a, b) => (valueOf(b.results) ?? 0) - (valueOf(a.results) ?? 0));
  const leader = byResults[0] as Channel;

  if (same.length < 2) {
    const results = count(valueOf(leader.results) ?? 0, locale);
    const cost = money(valueOf(leader.cost) ?? 0, leader.cost?.currency, locale);
    let text = copy.oneChannel(leader.label, results, kind, costLabel, cost);
    const delta = leader.cost?.delta;
    if (
      delta &&
      delta.kind === 'percent' &&
      Math.abs(delta.value) >= 1 &&
      delta.direction !== 'flat'
    )
      text += copy.versusBefore(
        `${Math.round(Math.abs(delta.value))}%`,
        delta.direction === 'down',
      );
    text += unreadToo;
    const proof = aloneAgainstBefore(leader, window, copy, kind, costLabel);
    return { status: 'answer', text, emphasis: cost, ...(proof ? { proof } : {}), used };
  }

  const total = same.reduce((sum, c) => sum + (valueOf(c.results) ?? 0), 0);
  const share = shareWords((valueOf(leader.results) ?? 0) / total, kind, locale);
  const byCost = [...same].sort((a, b) => (valueOf(a.cost) ?? 0) - (valueOf(b.cost) ?? 0));
  const cheap = byCost[0] as Channel;
  const dear = byCost[byCost.length - 1] as Channel;
  const cheapCost = valueOf(cheap.cost) ?? 0;
  const leaderCost = valueOf(leader.cost) ?? 0;
  let text: string;
  let emphasis: string;
  if (cheap === leader) {
    text = copy.leaderCheapest(leader.label, share, costLabel);
    emphasis = share;
  } else {
    const lower = percent(1 - cheapCost / leaderCost);
    text = copy.leaderNotCheapest(leader.label, share, cheap.label, costLabel, lower);
    emphasis = copy.lower(lower);
  }
  text += unreadToo;
  const proof: LiveTabProof = {
    kind: 'channels',
    widthLabel: copy.width(kind),
    heightLabel: copy.height(costLabel),
    bars: byResults.slice(0, 6).map((c) => ({
      key: c.key,
      label: c.label,
      width: c.results as LiveFigure,
      height: c.cost as LiveFigure,
    })),
  };
  const draft: Draft = { status: 'answer', text, emphasis, proof, used };
  const dearCost = valueOf(dear.cost) ?? 0;
  const dearSpend = valueOf(dear.spend) ?? 0;
  if (dear !== cheap && cheapCost <= dearCost * 0.9 && dearSpend > 0) {
    const moved = dearSpend * 0.1;
    const gain = Math.round(moved / cheapCost - moved / dearCost);
    const currency = dear.spend?.currency ?? dear.cost?.currency;
    const spendRow = copy.spendRow(window?.label ?? '');
    const row = (c: Channel, after: number) => ({
      target: { platform: c.key, level: 'channel', id: c.key, name: c.label },
      rows: [
        {
          field: 'spend',
          label: window ? spendRow : spendRow.replace(/\s*\(\)$/, ''),
          before: money(valueOf(c.spend) ?? 0, currency, locale),
          after: money(after, currency, locale),
        },
      ],
    });
    draft.decision = {
      title: copy.moveTitle(dear.label, cheap.label),
      ...(gain >= 1
        ? { impact: copy.moveImpact(count(gain, locale), kind, inside).replace(/\s+,/, ',') }
        : {}),
      kind: 'platform_change',
      changes: [row(dear, dearSpend - moved), row(cheap, (valueOf(cheap.spend) ?? 0) + moved)],
      ask: copy.moveAsk(dear.label, cheap.label),
    };
  }
  return draft;
}

// --- Orgánico ---------------------------------------------------------------------------------

const REACH_LABEL = /^(alcance|reach)\b/i;
const POSTS_NOTE = /^(\d+)\s/;

function organicDraft(modules: readonly LiveModule[], locale: LiveLocale): Draft {
  const copy = COPY[locale];
  const mix = readOf<BreakdownData>(modules, 'organic-format-mix');
  const kpis = readOf<KpiStripData>(modules, 'organic-kpi-strip');
  const used: LiveModule[] = [];
  const reach = isRead(kpis)
    ? kpis.data.figures.find((figure) => REACH_LABEL.test(figure.label) && valueOf(figure) !== null)
    : undefined;
  if (reach && isRead(kpis)) used.push(kpis.module);

  const slices = isRead(mix)
    ? mix.data.slices.filter((slice) => slice.share !== null && (valueOf(slice.figure) ?? 0) > 0)
    : [];
  if (isRead(mix) && slices.length >= 2) {
    used.unshift(mix.module);
    const ranked = [...slices].sort((a, b) => (b.share ?? 0) - (a.share ?? 0));
    const best = ranked[0] as (typeof ranked)[number];
    const postsOf = (slice: (typeof ranked)[number]) => {
      const match = POSTS_NOTE.exec(slice.figure.note ?? '');
      return match ? Number(match[1]) : null;
    };
    const posts = ranked.map(postsOf);
    const known = posts.every((n) => n !== null);
    const totalPosts = known ? (posts as number[]).reduce((s, n) => s + n, 0) : 0;
    const bestPosts = postsOf(best);
    const reachWords = percent(best.share ?? 0);
    const postsWords =
      known && totalPosts > 0 && bestPosts !== null ? percent(bestPosts / totalPosts) : null;
    const draft: Draft = {
      status: 'answer',
      text: copy.formatLeads(best.label, reachWords, postsWords),
      emphasis: reachWords,
      proof: {
        kind: 'shares',
        label: copy.reachShare,
        bars: ranked.slice(0, 6).map((slice) => ({
          key: slice.key,
          label: slice.label,
          share: Math.min(1, Math.max(0, slice.share ?? 0)),
          figure: slice.figure,
        })),
        lead: best.key,
      },
      used,
    };
    // Reach per post: the format that brings least for each post gives posts to the best one.
    if (known) {
      const perPost = ranked
        .map((slice, i) => ({ slice, posts: posts[i] as number }))
        .filter((row) => row.posts >= 2)
        .map((row) => ({ ...row, rate: (valueOf(row.slice.figure) ?? 0) / row.posts }))
        .sort((a, b) => b.rate - a.rate);
      const top = perPost[0];
      const low = perPost[perPost.length - 1];
      if (top && low && top !== low && top.rate > low.rate * 1.2) {
        const k = Math.min(4, low.posts - 1);
        const gain = Math.round(k * (top.rate - low.rate));
        if (k >= 1 && gain >= 1) {
          const target = (row: typeof top, after: number) => ({
            target: {
              platform: 'organic',
              level: 'format',
              id: row.slice.key,
              name: row.slice.label,
            },
            rows: [{ field: 'posts', label: copy.postsRow, before: row.posts, after }],
          });
          draft.decision = {
            title: copy.postsTitle(k, low.slice.label, top.slice.label),
            impact: copy.postsImpact(count(gain, locale)),
            kind: 'human_task',
            changes: [target(top, top.posts + k), target(low, low.posts - k)],
            ask: copy.postsAsk(k, low.slice.label, top.slice.label),
          };
        }
      }
    }
    return draft;
  }

  if (reach) {
    const value = count(valueOf(reach) ?? 0, locale);
    const delta = reach.delta;
    if (
      delta &&
      delta.kind === 'percent' &&
      delta.direction !== 'flat' &&
      Math.abs(delta.value) >= 1
    ) {
      const pct = `${Math.round(Math.abs(delta.value))}%`;
      return {
        status: 'answer',
        text: copy.reachMoved(value, pct, delta.direction === 'down'),
        emphasis: pct,
        used,
      };
    }
    return { status: 'answer', text: copy.reachOnly(value), emphasis: value, used };
  }
  const sources = [moduleOfRead(mix), moduleOfRead(kpis)].filter(
    (module): module is LiveModule => module !== null,
  );
  const pending = sources.find(
    (module) => (module.envelope as { status: string }).status === 'pending',
  );
  if (pending) return notReady(pending, copy.organicWhat, locale);
  return missing(copy.noOrganic, sources);
}

// --- Creativos ----------------------------------------------------------------------------------

type Creative = MediaGridData['items'][number] & {
  cost: LiveFigure | undefined;
  spend: LiveFigure | undefined;
  results: LiveFigure | undefined;
};

/** The standing grid's figures, by what they are: cost per result, spend, results. */
function creativeOf(item: MediaGridData['items'][number]): Creative {
  const figures = item.figures ?? [];
  const money = figures.filter((figure) => figure.unit === 'currency');
  return {
    ...item,
    cost: money[0],
    spend: money[1],
    results: figures.find((figure) => figure.unit === 'count'),
  };
}

/**
 * Ads named by a convention ("BOFU|Offer|Month|A1-PRICE|Video") share their first segments; the
 * sentence names each by what sets it apart. Names that share nothing are kept whole.
 */
function sayableNames(names: readonly string[]): (name: string) => string {
  const parts = names.map((name) => name.split('|').map((part) => part.trim()));
  if (parts.length < 2 || parts.some((p) => p.length < 3)) return (name) => name;
  const shortest = Math.min(...parts.map((p) => p.length));
  let common = 0;
  while (common < shortest - 1 && parts.every((p) => p[common] === parts[0]?.[common])) common += 1;
  if (common === 0) return (name) => name;
  const short = new Map(names.map((name, i) => [name, (parts[i] ?? []).slice(common).join('|')]));
  return (name) => short.get(name) ?? name;
}

function creativeDraft(modules: readonly LiveModule[], locale: LiveLocale): Draft {
  const copy = COPY[locale];
  const read = readOf<MediaGridData>(modules, 'creative-scale-pause');
  if (!isRead(read)) return notReady(read, copy.creativeWhat, locale);
  const used = [read.module];
  const items = read.data.items.map(creativeOf);
  const priced = items.filter(
    (item) => (valueOf(item.results) ?? 0) > 0 && (valueOf(item.cost) ?? 0) > 0,
  );
  if (priced.length === 0) return missing(copy.noCreatives, used);
  // Ads of different sets can be judged on different results: compare only those of the biggest
  // spender's result, so "more" and "cheaper" always speak of the same thing.
  const anchor = [...priced].sort((a, b) => (valueOf(b.spend) ?? 0) - (valueOf(a.spend) ?? 0))[0];
  const measured = priced.filter((item) => item.results?.label === anchor?.results?.label);
  const fullName = (item: Creative) => item.entity?.name ?? item.caption ?? item.id;
  const sayable = sayableNames(items.map(fullName));
  const name = (item: Creative) => sayable(fullName(item));
  const byResults = [...measured].sort(
    (a, b) => (valueOf(b.results) ?? 0) - (valueOf(a.results) ?? 0),
  );
  const top = byResults[0] as Creative;
  const cheap = [...measured].sort(
    (a, b) => (valueOf(a.cost) ?? 0) - (valueOf(b.cost) ?? 0),
  )[0] as Creative;
  const kind = inSentence((top.results as LiveFigure).label);
  const costLabel = inSentence((top.cost as LiveFigure).label);
  const n = count(valueOf(top.results) ?? 0, locale);
  const cost = money(valueOf(cheap.cost) ?? 0, cheap.cost?.currency, locale);
  const text =
    cheap === top
      ? copy.creativeBest(name(top), kind, n, costLabel, cost)
      : copy.creativeSplit(name(top), kind, n, name(cheap), costLabel, cost);
  const shown = [
    top,
    ...(cheap === top ? [] : [cheap]),
    ...byResults.filter((i) => i !== top && i !== cheap),
  ];
  const draft: Draft = {
    status: 'answer',
    text,
    emphasis: cost,
    proof: {
      kind: 'creatives',
      items: shown.slice(0, 4).map((item) => ({
        id: item.id,
        label: name(item),
        kind: item.kind,
        thumbnailUrl: item.thumbnailUrl,
        figures: [item.results, item.cost].filter((figure): figure is LiveFigure =>
          Boolean(figure),
        ),
      })),
      lead: top.id,
    },
    used,
  };
  const pause = items
    .filter((item) => item.group === 'pause' && item.entity?.id && (valueOf(item.spend) ?? 0) > 0)
    .sort((a, b) => (valueOf(b.spend) ?? 0) - (valueOf(a.spend) ?? 0))[0];
  if (pause?.entity) {
    const spent = money(valueOf(pause.spend) ?? 0, pause.spend?.currency, locale);
    const each =
      (valueOf(pause.results) ?? 0) > 0 && valueOf(pause.cost) !== null
        ? money(valueOf(pause.cost) ?? 0, pause.cost?.currency, locale)
        : null;
    draft.decision = {
      title: copy.pauseTitle(name(pause)),
      impact: copy.pauseImpact(spent, costLabel, each),
      kind: 'platform_change',
      changes: [
        {
          target: {
            platform: pause.entity.platform ?? 'meta',
            level: pause.entity.level,
            id: pause.entity.id,
            name: fullName(pause),
          },
          rows: [
            { field: 'status', label: copy.statusRow, before: copy.active, after: copy.paused },
          ],
        },
      ],
      ask: copy.pauseAsk(fullName(pause)),
    };
  }
  return draft;
}

// --- the opening ------------------------------------------------------------------------------

const DRAFTS: Record<LiveTabKey, (modules: readonly LiveModule[], locale: LiveLocale) => Draft> = {
  paid: paidDraft,
  organic: organicDraft,
  creative: creativeDraft,
};

/**
 * A base tab's opening, from its own modules as served (the brand's content language). Pure:
 * the same modules always write the same opening, on the Backend and on the Frontend.
 */
export function liveTabHeadline(params: {
  tab: LiveTabKey;
  modules: readonly LiveModule[];
  locale: LiveLocale;
}): LiveTabHeadline {
  const { tab, modules, locale } = params;
  const draft = DRAFTS[tab](modules, locale);
  const source = draft.used[0] ?? null;
  const window = windowOf(tab, source, locale);
  const { used, emphasis, ...rest } = draft;
  const text = `${rest.text.replace(/\s+/g, ' ').trim().replace(/[.]+$/, '')}.`.slice(0, 320);
  const asOf = newestAsOf(used);
  const name = TAB_NAME[tab][locale];
  return {
    tab,
    locale,
    ...rest,
    text,
    ...(emphasis && text.includes(emphasis) ? { emphasis } : {}),
    kicker: window && rest.status === 'answer' ? `${name} · ${window.label}` : name,
    from: used.map((module) => module.id).slice(0, 8),
    ...(asOf ? { asOf } : {}),
  };
}

/** The module types a base tab holds that its opening reads. */
export const liveTabSourceTypes = (tab: LiveTabKey): readonly string[] => LIVE_TAB_SOURCES[tab];
