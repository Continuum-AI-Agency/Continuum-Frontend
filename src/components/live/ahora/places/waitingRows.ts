// «Lo que espera de ti» as rows (approved S1/S5): one row per thing waiting on the reader, each
// with the product it comes from, one line of why and its own button. Pure: the rows come from the
// posts that did not go out (`publish-failed-alert`), Scout's alerts (`watchman-paid-alert`) and the
// approval queue (the inbox's pending Actions, the same queue Recommended actions decides).
//
// Order, most urgent first, then each source's own order: a post the platform refused, a Scout
// alert, a change the Optimizer or Scout proposes, a post that may not have gone out, drafts to
// approve, an approval a conversation asked for. A paid button («Reprogramar», «Preguntar por qué»,
// «Aplicar en Meta») says «En pausa» while the brand's paid features wait for it to pay; reconnecting
// a network and opening the queue are not paid and stay.

import {
  type AlertData,
  formatFigureValue,
  type LiveAlertItem,
  type LiveInboxAction,
  type LiveLocale,
  type LiveModule,
} from '@continuum/contracts';
import { platformLabel } from '../../archetypes/primitives';
import { type AhoraPlaceCopy, ahoraPlaceCopy, joinWords, lowerFirst } from './copy';

/** The round mark at a row's start: a network, an agent, or the organic planner. */
export type WaitingMark =
  | 'tiktok'
  | 'linkedin'
  | 'facebook'
  | 'instagram'
  | 'youtube'
  | 'meta'
  | 'google'
  | 'scout'
  | 'organic'
  | 'claude'
  | 'jaina';

export type WaitingButton =
  /** The planner's reschedule window, on the row (FailedPostsAlert's). */
  | { kind: 'reschedule'; label: string; tone: 'bad' }
  /** A link: reconnecting a network, the planner. */
  | {
      kind: 'href';
      label: string;
      href: string;
      tone: 'bad' | 'warn' | 'plain';
      icon: 'plug' | 'open';
    }
  /** Asks Jaina in the chat. */
  | { kind: 'ask'; label: string; question: string }
  /**
   * Approves the Action: the source applies it and reads it back. `platform` is the network it
   * lands on («Aplicar en Meta»); null when it changes nothing on one (a draft to create, a Scout
   * rule): «Aprobar», then «Hecho».
   */
  | { kind: 'apply'; label: string; platform: string | null }
  /** Opens the approval queue, where each one is reviewed. */
  | { kind: 'review'; label: string };

/** The source's own estimate of the effect: its signed figure and what it counts («por clase»). */
export type WaitingImpact = { value: string; label?: string; tone: 'good' | 'bad' | 'neutral' };

export type WaitingWhy = {
  text?: string;
  /**
   * A before → after, as the change shows it («Activo → En pausa», «$1,200 → $1,440»); `words` when
   * it is a state, not a figure; `per` the budget's cadence («diarios») when the change says it.
   */
  change?: { before: string; after: string; words: boolean; per?: string };
  impact?: WaitingImpact;
};

export type WaitingRow = {
  key: string;
  mark: WaitingMark;
  title: string;
  source: string;
  why: WaitingWhy;
  /** An amber why: something to check before anything else. */
  warn: boolean;
  /** What the footer says of it when it is beyond the rows shown. */
  short: { group: string; label: (n: number) => string };
  button: WaitingButton;
  /** A paid button: «En pausa» while the brand's paid features wait for it to pay. */
  paid: boolean;
  item?: LiveAlertItem;
  module?: LiveModule;
  action?: LiveInboxAction;
  /** The Actions a grouped row stands for (drafts). */
  actions?: LiveInboxAction[];
  rank: number;
};

const NETWORKS = new Set(['tiktok', 'linkedin', 'facebook', 'instagram', 'youtube']);

/** The mark a platform draws with (a network, Meta, Google), the organic sprout otherwise. */
export function waitingMarkOf(platform: string | undefined | null): WaitingMark {
  const key = (platform ?? '').toLowerCase();
  if (NETWORKS.has(key)) return key as WaitingMark;
  if (key === 'google' || key === 'google_ads') return 'google';
  if (key === 'meta') return 'meta';
  return 'organic';
}

/** «Meta» / «Google»: where an Action lands, as its button names it. */
export function applyPlatformOf(action: LiveInboxAction): string {
  const key = action.target.platform.toLowerCase();
  if (key === 'google' || key === 'google_ads') return 'Google';
  if (key === 'meta' || key === 'facebook' || key === 'instagram') return 'Meta';
  if (key === 'tiktok') return 'TikTok';
  return platformLabel(action.target.platform);
}

function postRow(
  item: LiveAlertItem,
  module: LiveModule,
  copy: AhoraPlaceCopy['waiting'],
): WaitingRow {
  const network = platformLabel(item.platform ?? item.failure?.platform ?? '');
  const count = item.draftIds?.length ?? 1;
  const grouped = count > 1;
  const tone = item.failure?.tone ?? (item.tone === 'warning' ? 'unconfirmed' : 'error');
  const verb =
    tone === 'unconfirmed'
      ? copy.maybeOut
      : tone === 'prepublish'
        ? copy.decide
        : grouped
          ? copy.notOutMany
          : copy.notOut;
  const name = grouped ? copy.postsOf(count, network) : item.title;
  const title = `${name} ${verb}`;
  const live = item.failure?.action;
  const action = item.action;
  const href = action?.kind === 'href' ? action.value : (item.href ?? '/organic?tab=planner');
  const reconnect =
    live === 'reconnect' || live === 'reconnect_facebook' || live === 'integrations';
  const button: WaitingButton =
    live === 'reschedule'
      ? { kind: 'reschedule', label: copy.reschedule, tone: 'bad' }
      : {
          kind: 'href',
          label: action?.label ?? copy.review,
          href,
          tone: tone === 'error' ? 'bad' : tone === 'unconfirmed' ? 'warn' : 'plain',
          icon: reconnect ? 'plug' : 'open',
        };
  const short =
    tone === 'unconfirmed'
      ? { group: `unconfirmed:${network}`, label: () => copy.unconfirmed(network) }
      : grouped
        ? { group: `posts:${item.id}`, label: () => `${copy.postsShort(count, network)} ${verb}` }
        : { group: `post:${item.id}`, label: () => title };
  return {
    key: `post:${item.id}`,
    mark: waitingMarkOf(item.platform ?? item.failure?.platform),
    title,
    source: copy.planner,
    why: { text: lowerFirst(item.body) },
    warn: tone === 'unconfirmed',
    short,
    button,
    // Scheduled posts wait while the brand is paused; reconnecting a network is free.
    paid: button.kind === 'reschedule',
    item,
    module,
    rank: tone === 'error' ? 0 : 3,
  };
}

function scoutRow(
  module: LiveModule,
  data: AlertData,
  copy: AhoraPlaceCopy['waiting'],
): WaitingRow {
  return {
    key: `scout:${module.id}`,
    mark: 'scout',
    title: data.headline,
    source: copy.scout,
    why: data.body ? { text: data.body } : {},
    warn: false,
    short: { group: 'scout', label: copy.scoutShort },
    button: { kind: 'ask', label: copy.askWhy, question: copy.whyQuestion(data.headline) },
    paid: true,
    module,
    rank: 1,
  };
}

/**
 * What the change does, before → after. The Optimizer's own fields are its recommendation's status
 * (pending → approved) and its effect in words, so a pause reads as the ad it turns off: running →
 * paused. Any other source states the field it moves (a budget, a status). A budget the Action's
 * spend effect also states reads in the shared money spelling with its code («$1,200 MXN →
 * $1,440 MXN»), as the rows beside it do; the source's field text carries no currency.
 */
function changeOf(
  action: LiveInboxAction,
  copy: AhoraPlaceCopy['waiting'],
  locale: LiveLocale,
): WaitingWhy['change'] {
  if (action.origin === 'optimizer') {
    return action.kind === 'pause'
      ? { before: copy.running, after: copy.pausedState, words: true }
      : undefined;
  }
  const per = action.spendEffect?.cadence === 'per_day' ? { per: copy.daily } : {};
  for (const after of action.after) {
    const before = action.before.find((field) => field.label === after.label);
    if (!before?.value || !after.value || before.value === after.value) continue;
    const words = !/\d/.test(after.value);
    const spend = action.spendEffect;
    if (!words && spend?.currency && spend.before !== null && spend.label === after.label) {
      const money = (value: number) => formatFigureValue(value, 'currency', spend.currency, locale);
      return { before: money(spend.before), after: money(spend.after), words, ...per };
    }
    return { before: before.value, after: after.value, words, ...(words ? {} : per) };
  }
  return undefined;
}

/** The Optimizer's effect in words, the field its approval adds (absent before). */
function effectOf(action: LiveInboxAction): string | undefined {
  const added = action.after.find(
    (field) => field.value && !action.before.some((before) => before.label === field.label),
  );
  return added?.value ?? undefined;
}

function sourceOf(action: LiveInboxAction, copy: AhoraPlaceCopy['waiting']): string {
  switch (action.proposedBy.agent) {
    case 'optimizer':
      return copy.optimizer;
    case 'watchman':
      return copy.scout;
    case 'mcp':
      return copy.claude;
    case 'organic':
      return copy.planner;
    default:
      return copy.jaina;
  }
}

const isDraft = (action: LiveInboxAction) =>
  (action.kind === 'publish' || action.kind === 'schedule') && action.origin === 'organic';

function actionRow(
  action: LiveInboxAction,
  decidable: boolean,
  impact: WaitingImpact | undefined,
  copy: AhoraPlaceCopy['waiting'],
  locale: LiveLocale,
): WaitingRow {
  // «Aplicar en organic» named a key, not a network: an Action that writes nowhere is approved.
  const platform = action.writesPlatform ? applyPlatformOf(action) : null;
  const fromChat = action.sessionRef !== null;
  const agent = action.sessionRef?.agent === 'mcp' ? copy.claude : copy.jaina;
  const change = changeOf(action, copy, locale);
  // A change that lands on a platform sits with the Optimizer's; anything else a conversation
  // asked for (a rule, a setting) waits at the end.
  const onPlatform = action.writesPlatform;
  return {
    key: `action:${action.id}`,
    mark:
      action.proposedBy.agent === 'watchman'
        ? 'scout'
        : !onPlatform && action.sessionRef?.agent === 'mcp'
          ? 'claude'
          : !onPlatform && fromChat
            ? 'jaina'
            : waitingMarkOf(action.target.platform),
    title: action.title,
    source: fromChat ? agent : sourceOf(action, copy),
    why: {
      ...(change ? { change } : { text: effectOf(action) ?? action.target.name }),
      ...(impact ? { impact } : {}),
    },
    warn: false,
    short:
      fromChat && !onPlatform
        ? { group: `chat:${agent}`, label: (n) => copy.fromChat(n, agent) }
        : action.proposedBy.agent === 'optimizer'
          ? { group: 'optimizer', label: copy.optimizerShort }
          : { group: 'approvals', label: copy.approvals },
    button: decidable
      ? { kind: 'apply', label: platform ? copy.apply(platform) : copy.approve, platform }
      : { kind: 'review', label: copy.review },
    paid: decidable,
    action,
    rank: onPlatform ? 2 : 5,
  };
}

const SCHEDULED = /(\d{4}-\d{2}-\d{2})[ T](\d{2}:\d{2})/;

/** The day (YYYY-MM-DD) one side of a draft names, if any. */
const dayIn = (fields: LiveInboxAction['after']): string | null => {
  for (const field of fields) {
    const day = SCHEDULED.exec(field.value ?? '')?.[1];
    if (day) return day;
  }
  return null;
};

/**
 * A draft whose day passed before anyone approved it: the source writes its old day before and
 * none after (approving it publishes it now, «al aprobarlo»). A queue holding many of these beside
 * one draft due that day read them all as «salen hoy» (cq W53 C1).
 */
const isLate = (draft: LiveInboxAction): boolean =>
  dayIn(draft.after) === null && dayIn(draft.before) !== null;

/** «"A", "B" y 39 más»: at most two names, then how many more. */
function draftNames(drafts: readonly LiveInboxAction[], copy: AhoraPlaceCopy['waiting']): string {
  const names = drafts.slice(0, 2).map((draft) => `«${draft.target.name}»`);
  const rest = drafts.length - names.length;
  return rest > 0
    ? joinWords([...names, copy.andMore(rest)], copy.and)
    : joinWords(names, copy.and);
}

/** «28 dic» / «Dec 28». */
function shortDate(day: string, copy: AhoraPlaceCopy['waiting']): string {
  return new Intl.DateTimeFormat(copy.dateLocale, {
    day: 'numeric',
    month: 'short',
    timeZone: 'UTC',
  })
    .format(new Date(`${day}T12:00:00Z`))
    .replace(/\./g, '');
}

/** «jue 31, 12:00 y 18:00»: the days the drafts go out, each with its hours, as the source wrote them. */
function draftDays(
  drafts: readonly LiveInboxAction[],
  locale: LiveLocale,
  and: string,
): string | null {
  const days = new Map<string, string[]>();
  for (const draft of drafts) {
    for (const field of draft.after) {
      const match = SCHEDULED.exec(field.value ?? '');
      if (!match) continue;
      const [, day = '', time = ''] = match;
      days.set(day, [...(days.get(day) ?? []), time]);
    }
  }
  if (days.size === 0) return null;
  const tag = locale === 'es' ? 'es-MX' : 'en-US';
  const parts = [...days.entries()].map(([day, times]) => {
    const label = new Intl.DateTimeFormat(tag, {
      weekday: 'short',
      day: 'numeric',
      timeZone: 'UTC',
    })
      .format(new Date(`${day}T12:00:00Z`))
      .replace(/\./g, '')
      .replace(',', '');
    return `${label}, ${joinWords(times, and)}`;
  });
  return joinWords(parts, and);
}

const nextDay = (dayId: string): string => {
  const date = new Date(`${dayId}T12:00:00Z`);
  date.setUTCDate(date.getUTCDate() + 1);
  return date.toISOString().slice(0, 10);
};

/** «2 borradores salen mañana» / «… para el jueves» when they share a day; else «por aprobar». */
/** The drafts' name in the row («salen mañana») and in the summed-up line («para el jueves»). */
function draftsTitle(
  drafts: readonly LiveInboxAction[],
  today: string | null,
  copy: AhoraPlaceCopy['waiting'],
): { title: string; short: string } {
  // A day is said only when every draft goes out on it: one undated draft makes it «por aprobar».
  const each = drafts.map((draft) => dayIn(draft.after));
  const days = new Set(each);
  const [day] = [...days];
  if (days.size !== 1 || !day) {
    const title = copy.draftsShort(drafts.length);
    return { title, short: title };
  }
  const weekday = new Intl.DateTimeFormat(copy.dateLocale, {
    weekday: 'long',
    timeZone: 'UTC',
  }).format(new Date(`${day}T12:00:00Z`));
  const on = copy.draftsOn(drafts.length, weekday);
  if (today && day === today) {
    const title = copy.draftsToday(drafts.length);
    return { title, short: title };
  }
  if (today && day === nextDay(today))
    return { title: copy.draftsTomorrow(drafts.length), short: on };
  return { title: on, short: on };
}

function draftsRow(
  drafts: LiveInboxAction[],
  locale: LiveLocale,
  today: string | null,
  copy: AhoraPlaceCopy['waiting'],
): WaitingRow {
  const names = draftNames(drafts, copy);
  const days = drafts.length <= 2 ? draftDays(drafts, locale, copy.and) : null;
  const { title, short } = draftsTitle(drafts, today, copy);
  return {
    key: `drafts:${drafts.map((draft) => draft.id).join(',')}`,
    mark: 'organic',
    title,
    source: copy.planner,
    why: { text: days ? `${names} · ${days}` : names },
    warn: false,
    short: { group: 'drafts', label: () => short },
    button: { kind: 'review', label: copy.reviewApprove },
    paid: false,
    actions: drafts,
    rank: 4,
  };
}

/** The drafts past their date, in a row of their own after everything else (to review, not today's). */
function lateDraftsRow(drafts: LiveInboxAction[], copy: AhoraPlaceCopy['waiting']): WaitingRow {
  const days = drafts.flatMap((draft) => dayIn(draft.before) ?? []).sort();
  const first = days[0];
  const last = days[days.length - 1];
  const when =
    first && last
      ? first === last
        ? copy.lateOn(shortDate(first, copy))
        : copy.lateBetween(shortDate(first, copy), shortDate(last, copy))
      : null;
  const names = draftNames(drafts, copy);
  const title = copy.draftsLate(drafts.length);
  return {
    key: `drafts-late:${drafts.map((draft) => draft.id).join(',')}`,
    mark: 'organic',
    title,
    source: copy.planner,
    why: { text: when ? `${names} · ${when}` : names },
    warn: false,
    short: { group: 'drafts-late', label: () => title },
    button: { kind: 'review', label: copy.review },
    paid: false,
    actions: drafts,
    rank: 6,
  };
}

export type WaitingInput = {
  posts: { module: LiveModule; data: AlertData } | null;
  scouts: readonly { module: LiveModule; data: AlertData }[];
  actions: readonly LiveInboxAction[];
  /** Whether this reader may approve each Action (the Backend checks again). */
  decidable: (action: LiveInboxAction) => boolean;
  /** The brand's day (YYYY-MM-DD) at the plan's clock, for «salen mañana». */
  today?: string | null;
  /** An Action's estimated effect («−$11 por clase»), formatted by the caller. */
  impactOf: (action: LiveInboxAction) => WaitingImpact | undefined;
  locale: LiveLocale;
};

/** Every row, most urgent first; a row's place among its peers is its source's own order. */
export function waitingRows(input: WaitingInput): WaitingRow[] {
  const copy = ahoraPlaceCopy(input.locale).waiting;
  const rows: WaitingRow[] = [];
  if (input.posts)
    for (const item of input.posts.data.items ?? [])
      rows.push(postRow(item, input.posts.module, copy));
  for (const scout of input.scouts) rows.push(scoutRow(scout.module, scout.data, copy));
  const drafts = input.actions.filter(isDraft);
  for (const action of input.actions) {
    if (isDraft(action)) continue;
    rows.push(
      actionRow(action, input.decidable(action), input.impactOf(action), copy, input.locale),
    );
  }
  const due = drafts.filter((draft) => !isLate(draft));
  const late = drafts.filter(isLate);
  if (due.length > 0) rows.push(draftsRow(due, input.locale, input.today ?? null, copy));
  if (late.length > 0) rows.push(lateDraftsRow(late, copy));
  return rows
    .map((row, index) => ({ row, index }))
    .sort((a, b) => a.row.rank - b.row.rank || a.index - b.index)
    .map(({ row }) => row);
}

/** What the footer says of the rows not shown: «Facebook sin confirmar, 2 borradores… y 1 aprobación…». */
export function waitingMore(rows: readonly WaitingRow[], locale: LiveLocale): string {
  const copy = ahoraPlaceCopy(locale).waiting;
  const groups = new Map<string, { label: (n: number) => string; n: number }>();
  for (const row of rows) {
    const held = groups.get(row.short.group);
    if (held) held.n += 1;
    else groups.set(row.short.group, { label: row.short.label, n: 1 });
  }
  return joinWords(
    [...groups.values()].map(({ label, n }) => label(n)),
    copy.and,
  );
}
