/**
 * How an answer in the Live chat is written, so the chat can draw it: Jaina and the Organic agent
 * answer in the same box (`/api/live/route` picks which), and both write this one grammar.
 *
 * Three things a sentence can carry, on top of markdown:
 *
 *   - a judged figure with its change — the prose marks of `jaina-report.ts`, whose value may end
 *     in ` | <change>`: `[risk: $168 MXN | +18%]`. The tone is the judgement (risk = worse for the
 *     brand), so a cost that went up reads red and a cost that went down reads green.
 *   - the window, once: `[window: últimos 7 días]`.
 *   - a recommended action, alone on its line: `[action high: Pausar los 2 anuncios | −$11 MXN por
 *     resultado]`. Priority high, medium or low; after ` | ` the expected effect, when the turn
 *     read one. The chat lifts these lines out of the prose and draws them as rows with a button
 *     that files the action in Ejecutar.
 *
 * Names (a campaign, an ad, a post) go in backticks, which the answer renderer already draws as a
 * chip. Platform names (Meta, Google, TikTok) need no mark: the chat recognises them.
 */

export const CHAT_ACTION_PRIORITIES = ['high', 'medium', 'low'] as const;
export type ChatActionPriority = (typeof CHAT_ACTION_PRIORITIES)[number];

/** The most action rows one answer shows; the rest stay in the prose as plain lines. */
export const CHAT_ACTION_MAX = 3;

export type ChatAction = {
  priority: ChatActionPriority;
  /** What to do, as the agent wrote it (it may carry prose marks). */
  text: string;
  /** The expected effect, or null when the agent gave none. */
  impact: string | null;
};

// A list bullet or number may precede it; nothing else may share its line.
const ACTION_LINE =
  /^\s*(?:[-*+]\s+|\d+[.)]\s+)?\[action\s+(high|medium|low):\s*((?:[^[\]\n]|\[[^[\]\n]*\])+?)\s*\]\s*$/u;

const IMPACT_SEPARATOR = /\s+\|\s+/u;

/** The action a line holds, or null when the line is not an action line. */
export function parseChatActionLine(line: string): ChatAction | null {
  const match = ACTION_LINE.exec(line);
  if (!match) return null;
  const [text = '', ...rest] = (match[2] ?? '').split(IMPACT_SEPARATOR);
  const impact = rest.join(' | ').trim();
  if (!text.trim()) return null;
  return {
    priority: match[1] as ChatActionPriority,
    text: text.trim(),
    impact: impact || null,
  };
}

/**
 * The answer with its action lines taken out, and the actions in the order written (at most
 * `CHAT_ACTION_MAX`; any beyond stay in the body as plain text). A lead-in line that only
 * introduced them ("Te propongo:") is kept: it still reads before the rows.
 */
export function splitChatActions(markdown: string): { body: string; actions: ChatAction[] } {
  const actions: ChatAction[] = [];
  const kept: string[] = [];
  for (const line of markdown.split('\n')) {
    const action = actions.length < CHAT_ACTION_MAX ? parseChatActionLine(line) : null;
    if (action) actions.push(action);
    else kept.push(parseChatActionLine(line) ? plainActionLine(line) : line);
  }
  return {
    body: kept
      .join('\n')
      .replace(/\n{3,}/g, '\n\n')
      .trim(),
    actions,
  };
}

/** An action line beyond the cap, read as a plain bullet. */
function plainActionLine(line: string): string {
  const action = parseChatActionLine(line);
  if (!action) return line;
  return `- ${action.text}${action.impact ? ` (${action.impact})` : ''}`;
}

/** The answer with every action line written as plain text — for surfaces that draw no rows. */
export const stripChatActions = (markdown: string): string =>
  markdown
    .split('\n')
    .map((line) => plainActionLine(line))
    .join('\n');

export type FigureChangeDirection = 'up' | 'down' | 'flat';

/** Which way a written change points: "+18%" up, "−0,7 pp" down, "0%" flat, else null. */
export function figureChangeDirection(change: string): FigureChangeDirection | null {
  const value = change.trim();
  if (/^[+▲↑]/u.test(value)) return 'up';
  if (/^[-−–▼↓]/u.test(value)) return 'down';
  if (/^[=±]|^0+(?:[.,]0+)?\s*(?:%|pp)?$/u.test(value)) return 'flat';
  return null;
}
