/**
 * How an answer in the Live chat is written, so the chat can draw it: Jaina and the Organic agent
 * answer in the same box (`/api/live/route` picks which), and both write this one grammar.
 *
 * On top of markdown, a sentence can carry a judged figure with its change — the prose marks of
 * `jaina-report.ts`, whose value may end in ` | <change>`: `[risk: $168 MXN | +18%]`. The tone is
 * the judgement (risk = worse for the brand), so a cost that went up reads red. Names (a campaign,
 * an ad, a post) go in backticks and read bold.
 *
 * And four kinds of line, each alone on its line, that the chat lifts out of the prose:
 *
 *   [action high change meta: Pausar los 2 anuncios | −$11 MXN por resultado | why: Llevan 3 semanas]
 *       a recommended action: a row with its priority, its expected effect and a folded reason. A
 *       `change meta|google` is something Continuum can apply on that platform: its button asks the
 *       agent to prepare the exact change (the card with before → after and "Aplicar en Meta"). A
 *       `task` is something only a person can do: its button asks for an owner and a date. An
 *       untagged line (older answers) asks the agent to prepare it, and the agent decides.
 *   [option: Meta · Tienda en línea]
 *       one answer to the question the agent just asked; a button that sends it.
 *   [notice reconnect instagram: Instagram necesita reconectarse.]
 *       what the agent could not read, and why; with `reconnect <platform>` a link to reconnect it.
 *   [notice calls: Las palabras de esa llamada ya no están guardadas (se guardan 2 semanas).]
 *       a call whose words the brand no longer keeps: the chat draws it right under the answer's
 *       first sentence, and the answer goes on from what stayed (decisions, who, the minute).
 *   [post reel instagram: "5 razones para elegir Sucursal Norte" | why: Repite tu mejor Reel | when: lun 22 · 7 pm]
 *       a content idea, drawn as a card that can go to the planner.
 *
 * Headings named in `CHAT_SECTIONS` ("Lo bueno", "Lo malo", "Qué sigue", "Detalle") are drawn as
 * coloured sections; the detail one is folded.
 */

import {
  jainaClarificationFrameDataSchema,
  jainaClarificationRequestSchema,
} from '../streaming/jaina-clarification';

export const CHAT_ACTION_PRIORITIES = ['high', 'medium', 'low'] as const;
export type ChatActionPriority = (typeof CHAT_ACTION_PRIORITIES)[number];

/** The most rows of each kind one answer shows; any beyond stay in the prose as plain lines. */
export const CHAT_ACTION_MAX = 3;
export const CHAT_OPTION_MAX = 4;
export const CHAT_NOTICE_MAX = 2;
export const CHAT_POST_MAX = 5;

export type ChatAction = {
  priority: ChatActionPriority;
  /** What to do, as the agent wrote it (it may carry prose marks). */
  text: string;
  /** The expected effect, or null when the agent gave none. */
  impact: string | null;
  /** Why, in one sentence, or null. Folded under the row. */
  why: string | null;
  /** A change Continuum can apply, or a task for a person; absent on an untagged (older) line. */
  kind?: ChatActionKind;
  /** Where a change lands; present only on a change. */
  platform?: ChatActionPlatform;
};

export const CHAT_ACTION_KINDS = ['change', 'task'] as const;
export type ChatActionKind = (typeof CHAT_ACTION_KINDS)[number];
/** The platforms Continuum writes to today: a change elsewhere (TikTok) is a task. */
export const CHAT_ACTION_PLATFORMS = ['meta', 'google'] as const;
export type ChatActionPlatform = (typeof CHAT_ACTION_PLATFORMS)[number];

export const CHAT_PLATFORMS = [
  'meta',
  'facebook',
  'instagram',
  'google',
  'youtube',
  'tiktok',
  'linkedin',
] as const;
export type ChatPlatformName = (typeof CHAT_PLATFORMS)[number];

export type ChatNotice = {
  text: string;
  /** The platform whose connection has to be made again, or null when it is not a connection. */
  reconnect: ChatPlatformName | null;
  /** `calls`: a call's words are no longer kept (`[notice calls: …]`). */
  about?: 'calls';
};

export const CHAT_POST_FORMATS = ['reel', 'carousel', 'post', 'story', 'video', 'short'] as const;
export type ChatPostFormat = (typeof CHAT_POST_FORMATS)[number];

export type ChatPost = {
  format: ChatPostFormat;
  platform: ChatPlatformName;
  /** The hook or title, as the agent wrote it. */
  hook: string;
  why: string | null;
  /** When to publish, as written ("lun 22 · 7 pm"), or null. */
  when: string | null;
};

// A list bullet or number may precede a line; nothing else may share it.
const LEAD_IN = String.raw`^\s*(?:[-*+]\s+|\d+[.)]\s+)?`;
const BODY = String.raw`((?:[^[\]\n]|\[[^[\]\n]*\])+?)`;
const line = (head: string) => new RegExp(`${LEAD_IN}\\[${head}:\\s*${BODY}\\s*\\]\\s*$`, 'u');

const ACTION_LINE = line(String.raw`action\s+(high|medium|low)(?:\s+change\s+(meta|google)|\s+(task))?`);
const OPTION_LINE = line('option');
const NOTICE_LINE = line(String.raw`notice(?:\s+reconnect\s+([A-Za-z]+)|\s+(calls))?`);
const POST_LINE = line(String.raw`post\s+([A-Za-z]+)\s+([A-Za-z]+)`);

const SEPARATOR = /\s+\|\s+/u;
const LABELLED = /^(why|por\s+qu[eé]|when|cu[aá]ndo)\s*:\s*/iu;

/** The pieces after ` | `: the labelled ones by label, the rest in order. */
function segments(body: string): { head: string; plain: string[]; why: string; when: string } {
  const [head = '', ...rest] = body.split(SEPARATOR);
  const plain: string[] = [];
  let why = '';
  let when = '';
  for (const piece of rest) {
    const label = LABELLED.exec(piece);
    const value = piece.replace(LABELLED, '').trim();
    if (!label) plain.push(piece.trim());
    else if (/^(when|cu[aá]ndo)$/iu.test(label[1] ?? '')) when = value;
    else why = value;
  }
  return { head: head.trim(), plain: plain.filter(Boolean), why, when };
}

const isPlatform = (value: string): value is ChatPlatformName =>
  (CHAT_PLATFORMS as readonly string[]).includes(value);

const POST_FORMAT_ALIASES: Record<string, ChatPostFormat> = {
  reel: 'reel',
  carousel: 'carousel',
  carrusel: 'carousel',
  post: 'post',
  story: 'story',
  historia: 'story',
  video: 'video',
  short: 'short',
};

/** The action a line holds, or null when the line is not an action line. */
export function parseChatActionLine(text: string): ChatAction | null {
  const match = ACTION_LINE.exec(text);
  if (!match) return null;
  const { head, plain, why } = segments(match[4] ?? '');
  if (!head) return null;
  const platform = match[2] as ChatActionPlatform | undefined;
  return {
    priority: match[1] as ChatActionPriority,
    text: head,
    impact: plain.join(' | ') || null,
    why: why || null,
    ...(platform ? { kind: 'change' as const, platform } : match[3] ? { kind: 'task' as const } : {}),
  };
}

/** The option a line holds, or null. */
export function parseChatOptionLine(text: string): string | null {
  const match = OPTION_LINE.exec(text);
  const option = match?.[1]?.trim() ?? '';
  return option || null;
}

/** The notice a line holds, or null. An unknown platform keeps the notice without its link. */
export function parseChatNoticeLine(text: string): ChatNotice | null {
  const match = NOTICE_LINE.exec(text);
  const body = match?.[3]?.trim() ?? '';
  if (!match || !body) return null;
  if (match[2]) return { text: body, reconnect: null, about: 'calls' };
  const platform = (match[1] ?? '').toLowerCase();
  return { text: body, reconnect: isPlatform(platform) ? platform : null };
}

/** The content idea a line holds, or null when its format or platform is not one the chat knows. */
export function parseChatPostLine(text: string): ChatPost | null {
  const match = POST_LINE.exec(text);
  if (!match) return null;
  const format = POST_FORMAT_ALIASES[(match[1] ?? '').toLowerCase()];
  const platform = (match[2] ?? '').toLowerCase();
  const { head, plain, why, when } = segments(match[3] ?? '');
  if (!format || !isPlatform(platform) || !head) return null;
  return {
    format,
    platform,
    hook: head,
    why: why || plain.join(' | ') || null,
    when: when || null,
  };
}

export type ChatAnswerParts = {
  /** The prose, with every lifted line taken out. */
  body: string;
  actions: ChatAction[];
  options: string[];
  notices: ChatNotice[];
  posts: ChatPost[];
};

type Kind = 'actions' | 'options' | 'notices' | 'posts';

const KINDS: readonly { kind: Kind; max: number; parse: (line: string) => unknown }[] = [
  { kind: 'actions', max: CHAT_ACTION_MAX, parse: parseChatActionLine },
  { kind: 'options', max: CHAT_OPTION_MAX, parse: parseChatOptionLine },
  { kind: 'notices', max: CHAT_NOTICE_MAX, parse: parseChatNoticeLine },
  { kind: 'posts', max: CHAT_POST_MAX, parse: parseChatPostLine },
];

/**
 * The answer with its action, option, notice and post lines taken out, each kind in the order
 * written and at most its cap; any beyond stay in the body as plain text. A lead-in line that only
 * introduced them ("Te propongo:") is kept: it still reads before the rows.
 */
export function splitChatAnswer(markdown: string): ChatAnswerParts {
  const parts: ChatAnswerParts = { body: '', actions: [], options: [], notices: [], posts: [] };
  const kept: string[] = [];
  for (const text of markdown.split('\n')) {
    let lifted = false;
    for (const { kind, max, parse } of KINDS) {
      const value = parse(text);
      if (value === null) continue;
      const list = parts[kind] as unknown[];
      if (list.length < max) {
        list.push(value);
        lifted = true;
      } else {
        kept.push(plainChatLine(text));
        lifted = true;
      }
      break;
    }
    if (!lifted) kept.push(text);
  }
  parts.body = kept
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
  return parts;
}

/** The answer's prose and its action rows apart (the other kinds stay as plain lines). */
export function splitChatActions(markdown: string): { body: string; actions: ChatAction[] } {
  const actions: ChatAction[] = [];
  const kept: string[] = [];
  for (const text of markdown.split('\n')) {
    const action = parseChatActionLine(text);
    if (action && actions.length < CHAT_ACTION_MAX) actions.push(action);
    else kept.push(action ? plainChatLine(text) : text);
  }
  return {
    body: kept
      .join('\n')
      .replace(/\n{3,}/g, '\n\n')
      .trim(),
    actions,
  };
}

const PLATFORM_LABEL: Record<ChatPlatformName, string> = {
  meta: 'Meta',
  facebook: 'Facebook',
  instagram: 'Instagram',
  google: 'Google',
  youtube: 'YouTube',
  tiktok: 'TikTok',
  linkedin: 'LinkedIn',
};

export const chatPlatformLabel = (platform: ChatPlatformName): string => PLATFORM_LABEL[platform];

/** One lifted line read as plain text, for a surface (or a row past the cap) that draws no row. */
export function plainChatLine(text: string): string {
  const action = parseChatActionLine(text);
  if (action) return `- ${action.text}${action.impact ? ` (${action.impact})` : ''}`;
  const option = parseChatOptionLine(text);
  if (option) return `- ${option}`;
  const notice = parseChatNoticeLine(text);
  if (notice) return `> ${notice.text}`;
  const post = parseChatPostLine(text);
  if (post) {
    const when = post.when ? `, ${post.when}` : '';
    const why = post.why ? `: ${post.why}` : '';
    return `- ${post.hook} (${post.format}, ${PLATFORM_LABEL[post.platform]}${when})${why}`;
  }
  return text;
}

/** The answer with every lifted line written as plain text — for surfaces that draw no rows. */
export const stripChatActions = (markdown: string): string =>
  markdown
    .split('\n')
    .map((text) => plainChatLine(text))
    .join('\n');

/**
 * A question the agent asked back instead of acting, drawn the owner's way (2026-12-16):
 * "Ambiguous question → the question, with option buttons". Two sources say it:
 *
 *   - the `data-jaina-clarification` part (`jainaClarificationFrameDataSchema`): the question and
 *     the answers on offer — the paid scaffold's critical decisions ("¿Qué presupuesto…?" with
 *     "Decide tú lo que falte"). Its reply pairs with the question on the Backend, so a tapped
 *     answer is sent as plain text;
 *   - the report's `follow_up_questions` when the report says they ask the person for input
 *     (`CHAT_FOLLOW_UPS_ASK_FOR_INPUT`): on a turn asked to DO something, they are what Jaina
 *     needs to know before it can, and a tapped one is sent as the next ask.
 *
 * Any other follow-ups stay out of the chat: the owner's format has no follow-up suggestions.
 * The Live chat only showed the answer's text, so a scaffold that asked showed nothing to answer
 * (a real turn, 2026-12-25: three good questions written, none shown).
 */
export type ChatClarification = {
  /** The question, or null when the answer's prose already asks (follow-ups). */
  question: string | null;
  /** Each a button that sends it. */
  options: string[];
};

/** The report field that marks its follow-up questions as asking the person, not suggesting. */
export const CHAT_FOLLOW_UPS_ASK_FOR_INPUT = 'follow_ups_ask_for_input' as const;

const textsOf = (value: unknown): string[] =>
  Array.isArray(value)
    ? value.filter((item): item is string => typeof item === 'string' && item.trim() !== '')
    : [];

/**
 * The question a turn asked back: the clarification part's (its frame `data`, or the bare request
 * an older persisted part carries), else the report's follow-ups when they ask for input; null
 * when the turn asked nothing.
 */
export function chatClarificationOf(sources: {
  clarification?: unknown;
  reportMeta?: unknown;
}): ChatClarification | null {
  const frame = jainaClarificationFrameDataSchema.safeParse(sources.clarification);
  const request = frame.success
    ? frame.data.clarification
    : jainaClarificationRequestSchema.safeParse(sources.clarification).data;
  if (request && request.question.trim()) {
    return { question: request.question.trim(), options: textsOf(request.choices) };
  }
  const meta = sources.reportMeta;
  if (typeof meta !== 'object' || meta === null) return null;
  const record = meta as Record<string, unknown>;
  if (record[CHAT_FOLLOW_UPS_ASK_FOR_INPUT] !== true) return null;
  const questions = textsOf(record.follow_up_questions).map((question) => question.trim());
  return questions.length > 0 ? { question: null, options: questions } : null;
}

/**
 * The answer's parts with the question it asked back: the question closes the prose unless the
 * prose already says it, and its answers join the answer's own options (no repeats, at most
 * `CHAT_OPTION_MAX`), so the chat draws them with the option buttons it already has.
 */
export function withChatClarification<T extends { body: string; options: string[] }>(
  parts: T,
  clarification: ChatClarification | null | undefined,
): T {
  if (!clarification) return parts;
  const question = clarification.question;
  const said = (text: string) =>
    text.replace(/[\s¿?¡!.,:;]+/gu, ' ').trim().toLowerCase();
  const asked = question && !said(parts.body).includes(said(question));
  const body = asked ? [parts.body.trim(), question].filter(Boolean).join('\n\n') : parts.body;
  const options = [...new Set([...parts.options, ...clarification.options])].slice(
    0,
    CHAT_OPTION_MAX,
  );
  return { ...parts, body, options };
}

/** The sections a heading can name, in Spanish and English. */
export const CHAT_SECTIONS = {
  good: ['lo bueno', 'good', 'the good'],
  bad: ['lo malo', 'bad', 'the bad'],
  next: ['qué sigue', 'que sigue', 'next', "what's next", 'next steps'],
  detail: ['detalle', 'detail', 'details'],
} as const;
export type ChatSection = keyof typeof CHAT_SECTIONS;

/** Which section a heading names, or null for any other heading. */
export function chatSectionOf(heading: string): ChatSection | null {
  const name = heading
    .replace(/[*_:#]/g, '')
    .trim()
    .toLowerCase();
  for (const [section, names] of Object.entries(CHAT_SECTIONS) as [
    ChatSection,
    readonly string[],
  ][]) {
    if (names.includes(name)) return section;
  }
  return null;
}

const DETAIL_HEADING = /^#{1,6}\s+(.+?)\s*#*\s*$/;

/**
 * The answer split at its "Detalle" heading: what reads open, and what folds (heading excluded).
 * An answer with no such heading folds nothing.
 */
export function splitChatDetail(markdown: string): { open: string; detail: string } {
  const lines = markdown.split('\n');
  const at = lines.findIndex((text) => {
    const heading = DETAIL_HEADING.exec(text.trim());
    return heading ? chatSectionOf(heading[1] ?? '') === 'detail' : false;
  });
  if (at < 0) return { open: markdown, detail: '' };
  return {
    open: lines.slice(0, at).join('\n').trim(),
    detail: lines
      .slice(at + 1)
      .join('\n')
      .trim(),
  };
}

/**
 * A first sentence that is a step of the agent's process, not the answer: "Voy a revisar…",
 * "Reviso tus publicaciones…", "Let me check…". The prompt forbids it; the chat drops it if one
 * still arrives, so the bold first line is always the answer.
 */
export const PROCESS_OPENER =
  /^(?:voy a|vamos a|déjame|dejame|permíteme|permiteme|reviso|consulto|reviso y|estoy revisando|primero,? (?:voy|reviso|consulto)|let me|i'll|i will|i'm going to|checking|first,? (?:i'll|let me))\b[^.!?\n]*[.!?…]?(?:\s+|$)/iu;

/** The answer without a first sentence that only announced a step of the process. */
export function dropProcessOpener(markdown: string): string {
  const text = markdown.trimStart();
  const match = PROCESS_OPENER.exec(text);
  if (!match) return markdown;
  const rest = text.slice(match[0].length).trimStart();
  return rest ? rest : markdown;
}

export type FigureChangeDirection = 'up' | 'down' | 'flat';

/** Which way a written change points: "+18%" up, "−0,7 pp" down, "0%" flat, else null. */
export function figureChangeDirection(change: string): FigureChangeDirection | null {
  const value = change.trim();
  if (/^[+▲↑]/u.test(value)) return 'up';
  if (/^[-−–▼↓]/u.test(value)) return 'down';
  if (/^[=±]|^0+(?:[.,]0+)?\s*(?:%|pp)?$/u.test(value)) return 'flat';
  return null;
}

// ── A call's minute, cited ────────────────────────────────────────────────────────────────────

/**
 * A call's minute cited in an answer, inline in the sentence: `[min 22:02](call:<callId>#1322)`.
 * The chat draws it as a link that opens the call's transcript at that line (or, once the call's
 * words are gone, at what stayed); Jaina writes it from a `read_call` / `search_calls` result. No
 * «Fuentes» footer: the citation lives in the line (answer format of 2026-12-16).
 */
const CALL_CITE = /^call:([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})(?:#(\d{1,6}))?$/i;

export function chatCallCiteHref(callId: string, atSeconds: number | null): string {
  return atSeconds === null ? `call:${callId}` : `call:${callId}#${Math.max(0, Math.floor(atSeconds))}`;
}

export function parseChatCallCite(href: string): { callId: string; atSeconds: number | null } | null {
  const match = CALL_CITE.exec(href.trim());
  if (!match?.[1]) return null;
  return { callId: match[1].toLowerCase(), atSeconds: match[2] === undefined ? null : Number(match[2]) };
}

/** «min 22:02» (or «min 1:02:03»): how an answer names a call's minute. */
export function chatCallMinuteLabel(atSeconds: number): string {
  const whole = Math.max(0, Math.floor(atSeconds));
  const h = Math.floor(whole / 3600);
  const m = String(Math.floor((whole % 3600) / 60)).padStart(2, '0');
  const s = String(whole % 60).padStart(2, '0');
  return `min ${h > 0 ? `${h}:${m}:${s}` : `${m}:${s}`}`;
}
