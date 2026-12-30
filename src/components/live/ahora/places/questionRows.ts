// «Tus preguntas» on Ahora, read (pure): the reader's own questions on Now, one row per question as
// the tab's index counts them (../../index/model.ts questionRows: keyed by the question, on its first
// module), newest first. Each row says who answered (Claude through the MCP, or Jaina), the
// conclusion as its title (the answer's headline), the question under it, and where its
// conversation stands with the inbox: a proposal waiting for approval, a change applied on the
// platform, or nothing to apply. The state is said only once the inbox has been read.

import type { LiveInboxAction, LiveLocale, LiveModule, LiveSessionRef } from '@continuum/contracts';
import { ahoraPlaceCopy } from './copy';
import { ahoraDayOf } from './day';
import { applyPlatformOf } from './waitingRows';

export type AhoraQuestionState = { tone: 'wait' | 'ok' | 'none'; label: string };

export type AhoraQuestion = {
  /** The tab index's key for the row (`question:<text>`, or `module:<id>` for one with none). */
  key: string;
  /** The row's first module: the index's link lands on the row through it. */
  anchor: string;
  agent: 'claude' | 'jaina';
  /** The conversation it came from, which the row opens. */
  session: LiveSessionRef | null;
  title: string;
  question: string | null;
  /** The newest of its answers and of the change applied from its conversation. */
  at: string;
  state: AhoraQuestionState | null;
};

const latest = (values: readonly string[]): string =>
  values.reduce((best, value) => (Date.parse(value) > Date.parse(best) ? value : best));

function headlineOf(module: LiveModule): string | null {
  if (module.envelope.status !== 'ready') return null;
  const data = module.envelope.data as { headline?: unknown } | null;
  return typeof data?.headline === 'string' && data.headline.trim() ? data.headline.trim() : null;
}

export function ahoraQuestions({
  modules,
  pending,
  history,
  locale,
}: {
  /** The reader's personal layer, in its order. */
  modules: readonly LiveModule[];
  /** The inbox's pending Actions; null until read. */
  pending: readonly LiveInboxAction[] | null;
  /** The inbox's decided Actions; null until read. */
  history: readonly LiveInboxAction[] | null;
  locale: LiveLocale;
}): AhoraQuestion[] {
  const copy = ahoraPlaceCopy(locale);
  const groups = new Map<string, LiveModule[]>();
  for (const module of modules) {
    if (module.state === 'removed') continue;
    const asked = module.spec.asked?.trim();
    const key = asked ? `question:${asked}` : `module:${module.id}`;
    const group = groups.get(key);
    if (group) group.push(module);
    else groups.set(key, [module]);
  }
  const rows = [...groups].map(([key, group], index) => {
    const first = group[0] as LiveModule;
    const session = group.find((module) => module.sessionRef)?.sessionRef ?? null;
    const answered = latest(group.map((module) => module.createdAt));
    const of = (action: LiveInboxAction) =>
      session !== null && action.sessionRef?.sessionId === session.sessionId;
    const waiting = pending?.some(of) ?? false;
    const applied = waiting
      ? null
      : (history ?? [])
          .filter((action) => of(action) && action.status === 'executed')
          .sort((a, b) => Date.parse(b.decidedAt ?? '') - Date.parse(a.decidedAt ?? ''))[0];
    const state: AhoraQuestionState | null =
      pending === null || history === null
        ? null
        : waiting
          ? { tone: 'wait', label: copy.questions.wait }
          : applied
            ? { tone: 'ok', label: copy.waiting.applied(applyPlatformOf(applied)) }
            : { tone: 'none', label: copy.questions.none };
    const question = key.startsWith('question:') ? key.slice('question:'.length) : null;
    return {
      order: index,
      sortAt: Date.parse(answered) || 0,
      row: {
        key,
        anchor: first.id,
        agent: (session?.agent ?? first.origin) === 'mcp' ? 'claude' : 'jaina',
        session,
        title: group.map(headlineOf).find(Boolean) ?? first.title,
        question,
        at: applied?.decidedAt ? latest([answered, applied.decidedAt]) : answered,
        state,
      } satisfies AhoraQuestion,
    };
  });
  return rows.sort((a, b) => b.sortAt - a.sortAt || a.order - b.order).map(({ row }) => row);
}

const dayBefore = (day: string): string =>
  new Date(Date.parse(`${day}T12:00:00Z`) - 86_400_000).toISOString().slice(0, 10);

/** «hace 3 min», «hace 1 h», «9:12» earlier today, «ayer», then «27 dic», in the brand's day. */
export function questionWhen(
  at: string,
  now: string,
  timeZone: string,
  locale: LiveLocale,
): string {
  const copy = ahoraPlaceCopy(locale);
  const minutes = Math.floor((Date.parse(now) - Date.parse(at)) / 60_000);
  if (minutes < 1) return copy.questions.justNow;
  if (minutes < 60) return copy.questions.minutesAgo(minutes);
  if (minutes < 120) return copy.questions.hoursAgo(1);
  const day = ahoraDayOf(at, timeZone);
  const today = ahoraDayOf(now, timeZone);
  const dateLocale = copy.waiting.dateLocale;
  if (day && day === today) {
    if (locale !== 'es')
      return new Intl.DateTimeFormat(dateLocale, {
        hour: 'numeric',
        minute: '2-digit',
        timeZone,
      }).format(Date.parse(at));
    // Spanish reads the day's time on 24 hours, unpadded («9:12», «19:00»), as the rest of Live;
    // built from its parts, since engines pad the hour differently.
    const parts = new Intl.DateTimeFormat('en-GB', {
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
      timeZone,
    }).formatToParts(Date.parse(at));
    const part = (type: string) => parts.find((each) => each.type === type)?.value ?? '';
    return `${Number(part('hour'))}:${part('minute')}`;
  }
  if (day && today && day === dayBefore(today)) return copy.questions.yesterday;
  return new Intl.DateTimeFormat(dateLocale, { day: 'numeric', month: 'short', timeZone })
    .format(Date.parse(at))
    .replace(/\./g, '');
}
