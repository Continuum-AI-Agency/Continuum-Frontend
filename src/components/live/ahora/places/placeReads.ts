// What Ahora's places read from the modules the Backend serves, in the modules' own shapes: the
// month's pace off the pacing table's head row, the best pieces off each grid, the Library pieces
// waiting for review, the tiring ad and what ran overnight. Pure: the places draw what these return.

import {
  type AlertData,
  type CalendarData,
  type FeedData,
  formatLiveDate,
  type KpiStripData,
  type LiveAction,
  type LiveFigure,
  type LiveLeftOut,
  type LiveLocale,
  type LiveModule,
  type LiveNowPauseSummary,
  type MediaGridData,
  parseArchetypeData,
  type ScoutFinding,
  type TableData,
} from '@continuum/contracts';
import { formatFigureValue } from '../../archetypes/format';
import { FROZEN_CADENCE_MS, pastCadence } from '../../now/frozenRead';
import { liveDayLabel } from '../../organic/FailedPostsAlert';
import { ahoraPlaceCopy, joinWords, lowerFirst } from './copy';
import { type WaitingMark, waitingMarkOf } from './waitingRows';

export type PacingRead = {
  spent: LiveFigure;
  plan: LiveFigure | null;
  projected: LiveFigure | null;
  /** Spent and the close at this pace, as shares of the plan (0..1.2); null without a plan. */
  spentShare: number | null;
  projectedShare: number | null;
  /** How far the close at this pace lands from the plan (−0.03 = 3% under); null without one. */
  off: number | null;
};

const measured = (figure: LiveFigure | undefined | null): LiveFigure | null =>
  figure && figure.value !== null && Number.isFinite(figure.value) ? figure : null;

/** The pacing table's head row (the brand, or the account): what was spent against the plan. */
export function pacingOf(data: TableData): PacingRead | null {
  const head = data.rows[0];
  if (!head) return null;
  const figure = (key: string) => measured(head.cells[key]?.figure);
  const spent = figure('spent');
  if (!spent) return null;
  const plan = figure('plan');
  const projected = figure('projected');
  const total = plan?.value ?? null;
  const share = (value: number | null | undefined) =>
    total !== null && total > 0 && value != null ? Math.min(1.2, Math.max(0, value / total)) : null;
  return {
    spent,
    plan,
    projected,
    spentShare: share(spent.value),
    projectedShare: share(projected?.value),
    off:
      total !== null && total > 0 && projected?.value != null
        ? (projected.value - total) / total
        : null,
  };
}

/** Days from the brand's day (YYYY-MM-DD) to its month's last day: 0 when it closes today. */
export function daysToMonthEnd(today: string): number {
  const [year, month, day] = today.split('-').map(Number);
  if (!year || !month || !day) return Number.NaN;
  const last = new Date(Date.UTC(year, month, 0)).getUTCDate();
  return last - day;
}

export type BestTile = {
  id: string;
  thumbnailUrl: string | null;
  caption: string;
  video: boolean;
  /** Its ranked figure, short («12.4 mil»). */
  badge: string | null;
  href: string | null;
  action: LiveAction | null;
};

export type BestRead = {
  /** What the grid is ranked on, lower case («clases de prueba», «alcance»). */
  label: string | null;
  /** The window, when the grid says it («7 días»). */
  window: string | null;
  tiles: BestTile[];
};

const WINDOW = /(\d+)\s*(d[ií]as|days)/i;

/** A best-pieces grid: its first three, each with its ranked figure. */
export function bestOf(data: MediaGridData, locale: LiveLocale, shown = 3): BestRead | null {
  const items = data.items.slice(0, shown);
  if (items.length === 0) return null;
  const first = items[0]?.figures?.[0];
  const window = data.orderedBy ? WINDOW.exec(data.orderedBy) : null;
  return {
    label: first ? lowerFirst(first.label) : null,
    window: window ? `${window[1]} ${locale === 'es' ? 'días' : 'days'}` : null,
    tiles: items.map((item) => {
      const figure = measured(item.figures?.[0]);
      const value = figure ? formatFigureValue(figure, locale, { compact: true }) : null;
      // The item's own mark («Nuevo 1.º») follows its figure on the corner.
      const mark = item.badge ? lowerFirst(item.badge.label) : null;
      return {
        id: item.id,
        thumbnailUrl: item.thumbnailUrl,
        caption: item.caption ?? item.entity?.name ?? '',
        video: item.kind === 'video',
        badge: value && mark ? `${value} · ${mark}` : (value ?? mark),
        href: item.mediaUrl ?? null,
        action: item.action ?? null,
      };
    }),
  };
}

export type StudioPiece = {
  key: string;
  name: string;
  video: boolean;
  /** Its picture (a video's poster); stored, so the tile must survive it having expired. */
  thumbnailUrl: string | null;
};

/** A piece still being made: its name and how far along it is («Se está haciendo · 62%»). */
export type StudioMaking = { key: string; name: string; note: string };

/** The Library pieces ready for review with their pictures, and the pieces still being made. */
export function studioOf(data: TableData): { pieces: StudioPiece[]; making: StudioMaking[] } {
  const pieces: StudioPiece[] = [];
  const making: StudioMaking[] = [];
  for (const row of data.rows) {
    const name = row.cells.asset?.text;
    if (!name) continue;
    const note = row.cells.making?.badge?.label;
    if (note) making.push({ key: row.key, name, note });
    else
      pieces.push({
        key: row.key,
        name,
        video: row.cells.kind?.badge?.label === 'video',
        thumbnailUrl: row.thumbnailUrl ?? null,
      });
  }
  return { pieces, making };
}

export type FadingRead = {
  name: string;
  /** The ad's picture; stored, so the tile must survive it having expired. */
  thumbnailUrl: string | null;
  /** Its case (frequency, cost, days running), or what it spent on an older alert. */
  figures: LiveFigure[];
  /** The reason in a sentence, said only when the figures do not tell the case. */
  body: string | null;
  /** «lectura del 27 dic» («… 30 dic, 08:10» today) once the read is past its time; else null. */
  readOn: string | null;
  /** The window the case is read over («7 días»), off what it spent. */
  window: string | null;
  actions: LiveAction[];
  /** An ad is tiring and still spending (not only «nothing is»). */
  tiring: boolean;
};

const FADING_WINDOW = /·\s*(\d+\s*(?:d[ií]as|days))\s*$/i;

// A read is as current as what it reads changes (QA 2026-12-31, QE-24; the same cadences as a
// module's frame, now/frozenRead.ts): a creative or organic read 3 h, the campaigns a paid sync saw
// 1 h. Past that it says when it is from, never passing for now's.
const CREATIVE_CADENCE_MS = FROZEN_CADENCE_MS.content;
const ORGANIC_CADENCE_MS = FROZEN_CADENCE_MS.content;
const CAMPAIGNS_CADENCE_MS = FROZEN_CADENCE_MS.performance;

/**
 * When a read past its cadence at `now` is from: its day when before `today` (or when the read is
 * dated by its day alone), else its day and time; null while it is current or the clock unknown.
 */
function agedOn(
  at: string | undefined,
  cadenceMs: number,
  today: string | null,
  now: number | null,
  locale: LiveLocale,
): string | null {
  const aged = pastCadence(at, cadenceMs, now);
  if (!aged) return null;
  const day = aged.slice(0, 10);
  return day === aged || (today !== null && day < today)
    ? formatLiveDate(day, locale)
    : formatLiveDate(aged, locale, { withTime: true });
}

export function fadingOf(
  data: AlertData,
  today: string | null,
  now: number | null,
  locale: LiveLocale,
): FadingRead {
  const told = (data.figures ?? []).flatMap((figure) => measured(figure) ?? []);
  const figures =
    told.length > 0
      ? told
      : [data.observed, data.threshold].flatMap((figure) => measured(figure) ?? []);
  const old = agedOn(data.firedAt ?? data.observed?.asOf, CREATIVE_CADENCE_MS, today, now, locale);
  return {
    name: data.entity?.name ?? data.headline,
    thumbnailUrl: data.thumbnailUrl ?? null,
    figures,
    body: told.length > 0 ? null : (data.body ?? null),
    readOn: old ? ahoraPlaceCopy(locale).readOn(old) : null,
    window: FADING_WINDOW.exec(data.observed?.label ?? '')?.[1] ?? null,
    actions: data.actions ?? [],
    tiring: data.severity !== 'info' && data.entity !== undefined,
  };
}

// ── off a module: what a place draws, or null when it has nothing (the slot then draws as before) ──

export type OvernightItem = {
  id: string;
  /** Its time in the brand's day («02:00»). */
  time: string;
  title: string;
  body: string | null;
  actor: string | null;
  mark: WaitingMark;
};

const dayBefore = (day: string): string =>
  new Date(Date.parse(`${day}T12:00:00Z`) - 86_400_000).toISOString().slice(0, 10);

type NightEntry = Omit<OvernightItem, 'time'> & { at: string | undefined };

/**
 * What ran on its own last night, as the plan counts it (contracts now/signals.ts M3): between
 * 22:00 the day before and 07:00 today in the brand's time zone, oldest first.
 */
export function overnightOf(data: FeedData, today: string, timeZone: string): OvernightItem[] {
  return nightOf(
    data.items.map((item) => ({
      id: item.id,
      at: item.at,
      title: item.title,
      body: item.body ?? null,
      actor: item.actor ?? null,
      mark: waitingMarkOf(item.entity?.platform ?? null),
    })),
    today,
    timeZone,
  );
}

/**
 * «Anoche» is one place for the night: what ran on its own (Optimizer's feed) and what Scout found
 * in the same hours, each with its mark, oldest first; null when neither has anything.
 */
export function ahoraNightOf(
  module: LiveModule | undefined,
  findings: readonly ScoutFinding[],
  today: string | null,
  timeZone: string | null,
): OvernightItem[] | null {
  if (!today || !timeZone) return null;
  const data = module ? (dataOf(module, 'feed') as FeedData | null) : null;
  const entries: NightEntry[] = [
    ...(data?.items ?? []).map((item) => ({
      id: item.id,
      at: item.at,
      title: item.title,
      body: item.body ?? null,
      actor: item.actor ?? null,
      mark: waitingMarkOf(item.entity?.platform ?? null),
    })),
    ...findings.map((finding) => ({
      id: `scout:${finding.id}`,
      at: finding.firedAt,
      title: finding.headline,
      body: finding.why,
      actor: 'Scout',
      mark: 'scout' as const,
    })),
  ];
  const night = nightOf(entries, today, timeZone);
  return night.length > 0 ? night : null;
}

function nightOf(entries: readonly NightEntry[], today: string, timeZone: string): OvernightItem[] {
  const yesterday = dayBefore(today);
  const format = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  });
  return entries
    .flatMap(({ at: iso, ...entry }) => {
      const at = Date.parse(iso ?? '');
      if (Number.isNaN(at)) return [];
      const parts = format.formatToParts(at);
      const part = (type: string) => parts.find((each) => each.type === type)?.value ?? '';
      const day = `${part('year')}-${part('month')}-${part('day')}`;
      const hour = Number(part('hour'));
      const night = (day === yesterday && hour >= 22) || (day === today && hour < 7);
      if (!night) return [];
      return [
        {
          at,
          item: { ...entry, time: `${part('hour')}:${part('minute')}` } satisfies OvernightItem,
        },
      ];
    })
    .sort((a, b) => a.at - b.at)
    .map(({ item }) => item);
}

export type PlannerPostTone = 'muted' | 'bad' | 'warn';

export type PlannerPost = {
  id: string;
  title: string;
  /** Its time when it is scheduled, else where it stands («no salió», «borrador»). */
  sub: string;
  tone: PlannerPostTone;
  mark: WaitingMark;
  thumbnailUrl: string | null;
  /** The planner open on it (the Backend's link), else on its week. */
  href: string;
  /** «Desde Live» on what a creative card placed. */
  badge: string | null;
};

export type PlannerDay = { day: string; label: string; today: boolean; posts: PlannerPost[] };

export type PlannerWeekRead = {
  /** «lun 28 dic – dom 3 ene». */
  span: string;
  days: PlannerDay[];
  /** Which days ahead have nothing, and when the next drafts go out; null when neither. */
  caption: string | null;
  /** The planner on this week. */
  href: string;
};

// The planner's word for a draft, as the plan reads it (contracts now/signals.ts).
const DRAFT_WORDS: ReadonlySet<string> = new Set(['Borrador', 'Draft']);

const weekdayOf = (day: string, locale: LiveLocale): string =>
  new Intl.DateTimeFormat(locale, { weekday: 'long', timeZone: 'UTC' }).format(
    new Date(`${day}T12:00:00Z`),
  );

function weekDays(from: string, to: string): string[] {
  const days: string[] = [];
  const end = Date.parse(`${to}T12:00:00Z`);
  for (let at = Date.parse(`${from}T12:00:00Z`); at <= end && days.length < 14; at += 86_400_000)
    days.push(new Date(at).toISOString().slice(0, 10));
  return days;
}

function plannerPostOf(event: CalendarData['events'][number], weekHref: string): PlannerPost {
  const draft = event.status ? DRAFT_WORDS.has(event.status) : false;
  const tone: PlannerPostTone =
    draft || event.tone === 'warning' ? 'warn' : event.tone === 'bad' ? 'bad' : 'muted';
  const sub =
    event.tone === 'info' && event.time
      ? event.time
      : event.status
        ? lowerFirst(event.status)
        : (event.time ?? '');
  return {
    id: event.id,
    title: event.title,
    sub,
    tone,
    mark: waitingMarkOf(event.channel ?? null),
    thumbnailUrl: event.thumbnailUrl ?? null,
    href: event.action?.kind === 'href' ? event.action.value : weekHref,
    badge: event.badge?.label ?? null,
  };
}

/**
 * The planner's week as Ahora's S1 draws it: one cell per day (today marked), each post with its
 * time or where it stands, and a sentence on the days ahead that hold nothing and the next drafts
 * waiting for approval.
 */
export function plannerWeekOf(
  data: CalendarData,
  today: string | null,
  locale: LiveLocale,
): PlannerWeekRead {
  const copy = ahoraPlaceCopy(locale).planner;
  const href = `/organic?${new URLSearchParams({ tab: 'planner', weekStartId: data.from })}`;
  const sorted = [...data.events].sort((a, b) =>
    `${a.date}${a.time ?? ''}`.localeCompare(`${b.date}${b.time ?? ''}`),
  );
  const days = weekDays(data.from, data.to).map((day) => ({
    day,
    label: liveDayLabel(day, locale, false),
    today: day === today,
    posts: sorted.filter((event) => event.date === day).map((event) => plannerPostOf(event, href)),
  }));
  const ahead = today ? days.filter((day) => day.day >= today) : [];
  const gaps = ahead.filter((day) => day.posts.length === 0).map((day) => day.day);
  const draftDay = ahead.find((day) =>
    sorted.some((event) => event.date === day.day && event.status && DRAFT_WORDS.has(event.status)),
  );
  const drafts = draftDay
    ? sorted.filter(
        (event) => event.date === draftDay.day && event.status && DRAFT_WORDS.has(event.status),
      ).length
    : 0;
  const caption = [
    gaps.length > 0
      ? copy.gaps(
          joinWords(
            gaps.map((day) => weekdayOf(day, locale)),
            locale === 'es' ? 'y' : 'and',
          ),
          gaps.length,
        )
      : null,
    draftDay ? copy.drafts(weekdayOf(draftDay.day, locale), drafts) : null,
  ]
    .filter(Boolean)
    .join(' ');
  return {
    span: `${liveDayLabel(data.from, locale)} – ${liveDayLabel(data.to, locale)}`,
    days,
    caption: caption || null,
    href,
  };
}

/**
 * The organic week as Ahora's S1 draws it: up to four figures in a row; a comparison they all
 * share is said once, on the first.
 */
export type OrganicFigure = {
  figure: LiveFigure;
  /** «48,200», «9 de 15»; «Sin medir todavía» for a figure the networks have not measured. */
  value: string;
  /** False when the networks have not measured it yet: said in words, never as «—». */
  measured: boolean;
  /** What is under it when it has no change: its own note, or the day an old read was taken. */
  note: string | null;
};

/**
 * New followers are what the week added, so the approved S1 draws them signed: «+212». Known by
 * the label in either language (a module keeps its own language, which may not be the page's).
 */
const GAIN_LABELS: ReadonlySet<string> = new Set([
  ahoraPlaceCopy('es').organicWeek.newFollowers,
  ahoraPlaceCopy('en').organicWeek.newFollowers,
]);

/** A gain above zero with its «+» («+212», «+1,240»); zero, a loss and every other figure as is. */
function signedGain(figure: LiveFigure, value: string): string {
  return GAIN_LABELS.has(figure.label) && figure.value !== null && figure.value > 0
    ? `+${value}`
    : value;
}

/**
 * Each figure's own note, without what the strip says it leaves out: Ahora says that once, by the
 * title («sin TikTok»), not under every figure.
 */
function ownNote(note: string | undefined, leftOut: LiveLeftOut | undefined): string | undefined {
  if (!note || !leftOut) return note;
  if (note === leftOut.note) return undefined;
  const suffix = ` · ${leftOut.note}`;
  return note.endsWith(suffix) ? note.slice(0, -suffix.length) : note;
}

/**
 * «Semana orgánica» as the approved S1 reads it: up to four of the week's figures (reach,
 * interactions, what went out of what was planned, new followers signed «+212»). A comparison they
 * all share is said once, on the first. A figure read longer ago than an organic read stays current
 * says when it is from rather than pass for today's.
 */
export function organicWeekOf(
  data: KpiStripData,
  today: string | null,
  now: number | null,
  locale: LiveLocale,
  // Up to four figures, as approved S1 draws the week.
  shown = 4,
): OrganicFigure[] {
  const copy = ahoraPlaceCopy(locale);
  const figures = data.figures.slice(0, shown);
  const versus = new Set(figures.flatMap((figure) => figure.delta?.versus ?? []));
  let said = false;
  return figures.map((original) => {
    let figure = original;
    if (versus.size === 1 && original.delta?.versus) {
      if (said) {
        const { versus: _versus, ...delta } = original.delta;
        figure = { ...original, delta };
      }
      said = true;
    }
    const old = agedOn(figure.asOf, ORGANIC_CADENCE_MS, today, now, locale);
    const note = ownNote(figure.note, data.leftOut) ?? (old ? copy.readOn(old) : null);
    if (typeof figure.value !== 'number' || !Number.isFinite(figure.value))
      return { figure, value: copy.organicWeek.unmeasured, measured: false, note };
    const value = signedGain(figure, formatFigureValue(figure, locale, { compact: true }));
    return {
      figure,
      value: figure.outOf === undefined ? value : `${value} ${copy.organicWeek.of(figure.outOf)}`,
      measured: true,
      note,
    };
  });
}

/**
 * The week on Ahora: its figures, and what they leave out when a platform's connection broke
 * («sin TikTok», and a line per platform with its reconnect).
 */
export type OrganicWeekRead = {
  figures: OrganicFigure[];
  leftOut: LiveLeftOut | null;
};

/** One of the newest ads: who launched it, its headline, its stored picture when it has one. */
export type CompetitionAd = {
  id: string;
  competitor: string;
  headline: string;
  thumbnailUrl: string | null;
};

export type CompetitionRead = {
  headline: string;
  body: string | null;
  /** The day it was seen («hoy», «ayer», «mié 30 dic»); null without one. */
  when: string | null;
  /** The alert's own button («Ver la pared»). */
  action: LiveAction | null;
  /** Up to 2 of the newest ads, when the alert carries them. */
  ads: CompetitionAd[];
};

const SHOWN_COMPETITION_ADS = 2;

export type PauseSummaryRead = {
  postsWaiting: number;
  /** The week counted, «lun 28 dic – dom 3 ene». */
  span: string;
  approvalsWaiting: number;
  /** The campaigns still running, on which platforms, and the day of an old read; null when none. */
  campaigns: { count: number; platforms: string; readOn: string | null } | null;
};

const PLATFORM_NAMES: Record<string, string> = {
  meta: 'Meta',
  google: 'Google',
  tiktok: 'TikTok',
  linkedin: 'LinkedIn',
};

/**
 * S5's summary as Ahora says it, from the pause's stored counts. A campaigns read past a paid
 * read's cadence says when it is from (fresh-data rule); no campaign running is no campaigns figure.
 */
export function pauseSummaryRead(
  summary: LiveNowPauseSummary,
  today: string | null,
  now: number | null,
  locale: LiveLocale,
): PauseSummaryRead {
  const running = summary.campaignsRunning;
  const names = (running?.platforms ?? []).map((id) => PLATFORM_NAMES[id] ?? id);
  const joined =
    names.length > 1
      ? `${names.slice(0, -1).join(', ')} ${locale === 'es' ? 'y' : 'and'} ${names.at(-1)}`
      : (names[0] ?? '');
  const old = running ? agedOn(running.asOf, CAMPAIGNS_CADENCE_MS, today, now, locale) : null;
  return {
    postsWaiting: summary.postsWaiting,
    span: `${liveDayLabel(summary.week.from, locale)} – ${liveDayLabel(summary.week.to, locale)}`,
    approvalsWaiting: summary.approvalsWaiting,
    campaigns:
      running && running.count > 0 && joined
        ? {
            count: running.count,
            platforms: joined,
            readOn: old,
          }
        : null,
  };
}

/**
 * «Lo nuevo de tu competencia» as Ahora's S2 draws it: what a competitor launched, the day it was
 * seen, and the alert's button. Nothing when no competitor launched (the slot folds to a line).
 */
export function competitionOf(
  data: AlertData,
  today: string | null,
  locale: LiveLocale,
): CompetitionRead | null {
  if (!data.observed?.value) return null;
  const copy = ahoraPlaceCopy(locale).competition;
  const day = data.firedAt?.slice(0, 10) ?? null;
  const when = !day
    ? null
    : day === today
      ? copy.today
      : today && day === dayBefore(today)
        ? copy.yesterday
        : liveDayLabel(day, locale);
  return {
    headline: data.headline,
    body: data.body ?? null,
    when,
    action: data.actions?.[0] ?? null,
    ads: (data.items ?? []).slice(0, SHOWN_COMPETITION_ADS).map((item) => ({
      id: item.id,
      competitor: item.title,
      headline: item.body,
      thumbnailUrl: item.thumbnailUrl ?? null,
    })),
  };
}

function dataOf<A extends 'table' | 'alert' | 'media_grid' | 'feed' | 'calendar' | 'kpi_strip'>(
  module: LiveModule,
  archetype: A,
) {
  if (module.envelope.status !== 'ready') return null;
  const parsed = parseArchetypeData(archetype, module.envelope.data);
  return parsed.ok ? parsed.data : null;
}

export function pacingOfModule(module: LiveModule): PacingRead | null {
  const data = dataOf(module, 'table');
  return data ? pacingOf(data as TableData) : null;
}

export function fadingOfModule(
  module: LiveModule,
  today: string | null,
  now: number | null,
  locale: LiveLocale,
): FadingRead | null {
  const data = dataOf(module, 'alert');
  const read = data ? fadingOf(data as AlertData, today, now, locale) : null;
  return read?.tiring ? read : null;
}

export type StudioRead = {
  pieces: StudioPiece[];
  making: StudioMaking[];
  review: LiveAction | null;
};

export function studioOfModule(module: LiveModule): StudioRead | null {
  const data = dataOf(module, 'table') as TableData | null;
  if (!data) return null;
  const { pieces, making } = studioOf(data);
  if (pieces.length === 0 && making.length === 0) return null;
  return { pieces, making, review: data.rows.find((row) => row.action)?.action ?? null };
}

export function bestOfModule(module: LiveModule, locale: LiveLocale): BestRead | null {
  const data = dataOf(module, 'media_grid');
  return data ? bestOf(data as MediaGridData, locale) : null;
}

export function plannerWeekOfModule(
  module: LiveModule,
  today: string | null,
  locale: LiveLocale,
): PlannerWeekRead | null {
  const data = dataOf(module, 'calendar') as CalendarData | null;
  return data ? plannerWeekOf(data, today, locale) : null;
}

export function organicWeekOfModule(
  module: LiveModule,
  today: string | null,
  now: number | null,
  locale: LiveLocale,
): OrganicWeekRead | null {
  const data = dataOf(module, 'kpi_strip') as KpiStripData | null;
  return data
    ? { figures: organicWeekOf(data, today, now, locale), leftOut: data.leftOut ?? null }
    : null;
}

export function competitionOfModule(
  module: LiveModule,
  today: string | null,
  locale: LiveLocale,
): CompetitionRead | null {
  const data = dataOf(module, 'alert') as AlertData | null;
  return data ? competitionOf(data, today, locale) : null;
}
