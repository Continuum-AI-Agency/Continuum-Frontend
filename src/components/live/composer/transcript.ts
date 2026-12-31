// How the Live chat holds Jaina's transcript.
//
// One conversation = one thread id. Jaina answers every turn through one stream (the facade sends
// it to the paid runtime, the organic one or both, contracts `jaina-turn.ts`), so the AI SDK's
// messages are the one transcript: the k-th turn on screen is answered by whatever follows the
// k-th user message. The chat keeps its own ordered lines (turns and the Recipe's notes) on top of
// that; nothing here re-folds a stream.

import {
  type ChatClarification,
  chatClarificationOf,
  JAINA_UI_DATA_PART,
  type JainaLeg,
  type LiveCanvasReceipt,
  type LiveChatReference,
  type LiveLocalized,
  type LiveModule,
  type LiveNowResponse,
  type LiveSelection,
  liveCanvasReceiptSchema,
} from '@continuum/contracts';
import { type JainaTurnFacts, jainaTurnFactsOf, lastLegOf } from '@/lib/jaina/turnParts';

export type ChosenTab = { name: string; created: boolean };

export type ChatTurn = {
  kind: 'turn';
  id: string;
  /** What the person typed (or what a pointed-at module asked). */
  text: string;
  selection?: LiveSelection;
  /** What Live already narrowed the selection to (POST /api/live/ask/scope), told to the agent. */
  scope?: string;
  /** Ads the person attached (dragged in or "Ask Jaina"), told to the agent as typed fields. */
  references?: LiveChatReference[];
  /** The old chat task this turn asks Jaina to propose again (Ejecutar's «Proponer de nuevo»). */
  reproposes?: string;
  status: 'sent' | 'failed';
  error?: string;
  /** This turn is the n-th (0-based) user message in Jaina's transcript. */
  index: number;
  /** The canvas the turn's answer lands on: the one on screen when it was sent (null is Now). */
  canvasId?: string | null;
  /** The canvas on screen was locked, so the answer went to Now instead. */
  redirected?: boolean;
  /**
   * That canvas as it stood when the turn was sent: what the turn placed or transformed is read
   * against it, never against a clock, so a skewed server time cannot move a module into the wrong
   * turn. It is also what Undo goes back to.
   */
  before?: LiveNowResponse;
  /** The person took the whole turn back. */
  undone?: boolean;
  /** Put back from the thread's history after a reload: its canvas as it was is not known. */
  restored?: boolean;
  /** Someone else asked it, in a thread shared with them (put back from the thread's history). */
  author?: { name: string | null };
  /** The project tab chosen when Jaina asked, under this turn, where to build the creative. */
  chosenTab?: ChosenTab;
  /** What the turn put on the canvas, frozen once the next Jaina turn is sent. */
  moduleIds?: readonly string[];
};

export type ChatNote = {
  kind: 'note';
  id: string;
  moduleId: string;
  note: LiveLocalized;
};

export type ChatLine = ChatTurn | ChatNote;

export type TurnAnswer = {
  text: string;
  /** Tools the agent read for this turn, in order, once each. */
  tools: string[];
  /** Of those, the ones still running (their result has not come back). */
  pending?: string[];
  streaming: boolean;
  error?: string;
  /** What Jaina changed on the canvas itself (`manage_canvas`). */
  canvas?: LiveCanvasReceipt;
  /** The canvas modules the answer's Live modules were placed as. */
  placed?: string[];
  /** The calls the turn read whole (`call_library` read), by title. */
  callTitles?: string[];
  /**
   * The Ejecutar plans the answer proposed, one per Execution (a re-plan replaces its card). The
   * card parses each with liveExecutionPlanFrameSchema in its own chunk, so the schemas stay out
   * of the page's first load.
   */
  executionPlans?: ExecutionPlanPart[];
  /** What the facade said about the turn: its route, its legs, a plan it needs, organic cards. */
  facts?: JainaTurnFacts;
  /**
   * The question Jaina asked back instead of acting, with the answers on offer (contracts
   * `chatClarificationOf`): drawn as the chat's option buttons.
   */
  clarification?: ChatClarification;
};

type MessageLike = { role: string };
type JainaMessageLike = MessageLike & { parts: ReadonlyArray<unknown>; metadata?: unknown };

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null;

const isSilent = (message: JainaMessageLike) =>
  isRecord(message.metadata) && message.metadata.silent === true;

/** The messages after the k-th user message and before the next one. */
function answerSlice<T extends MessageLike>(
  messages: readonly T[],
  index: number,
  skip: (m: T) => boolean,
): T[] | null {
  let seen = -1;
  let start = -1;
  for (let i = 0; i < messages.length; i += 1) {
    const message = messages[i];
    if (!message || message.role !== 'user' || skip(message)) continue;
    seen += 1;
    if (seen === index) {
      start = i + 1;
      break;
    }
  }
  if (start < 0) return null;
  const out: T[] = [];
  for (let i = start; i < messages.length; i += 1) {
    const message = messages[i];
    if (!message) continue;
    if (message.role === 'user' && !skip(message)) break;
    if (message.role === 'assistant') out.push(message);
  }
  return out;
}

const unique = (values: string[]) => [...new Set(values.filter(Boolean))];

function jainaPartText(part: unknown): string {
  return isRecord(part) && part.type === 'text' && typeof part.text === 'string' ? part.text : '';
}

/** The title of the call a finished `call_library` read returned (its envelope's `data.title`). */
function callTitleOf(part: unknown): string {
  if (
    jainaPartTool(part) !== 'call_library' ||
    !isRecord(part) ||
    part.state !== 'output-available'
  )
    return '';
  const output = part.output;
  const data = isRecord(output) && isRecord(output.data) ? output.data : null;
  return data && typeof data.title === 'string' && typeof data.call_id === 'string'
    ? data.title
    : '';
}

function jainaPartTool(part: unknown): string {
  if (!isRecord(part) || typeof part.type !== 'string') return '';
  if (part.type === 'dynamic-tool') return typeof part.toolName === 'string' ? part.toolName : '';
  return part.type.startsWith('tool-') ? part.type.slice('tool-'.length) : '';
}

const SETTLED = new Set(['output-available', 'output-error', 'output-denied']);

/** The tool a part is still waiting on, or ''. */
function jainaPartPending(part: unknown): string {
  const tool = jainaPartTool(part);
  if (!tool || !isRecord(part)) return '';
  return typeof part.state === 'string' && SETTLED.has(part.state) ? '' : tool;
}

function canvasReceiptOf(part: unknown): LiveCanvasReceipt | null {
  if (!isRecord(part) || part.type !== JAINA_UI_DATA_PART.liveCanvas) return null;
  const receipt = liveCanvasReceiptSchema.safeParse(part.data);
  return receipt.success ? receipt.data : null;
}

/** A `data-jaina-execution-plan` part as it arrived: its card id and its frame, still unparsed. */
export type ExecutionPlanPart = { partId: string; data: unknown };

function executionPlanOf(part: unknown): ExecutionPlanPart | null {
  if (!isRecord(part) || part.type !== JAINA_UI_DATA_PART.executionPlan) return null;
  const data = part.data;
  return isRecord(data) && typeof data.partId === 'string' && data.partId
    ? { partId: data.partId, data }
    : null;
}

/** One card per Execution, in the order they first appeared, each the latest version of itself. */
export function executionPlansOf(parts: readonly unknown[]): ExecutionPlanPart[] {
  const byPart = new Map<string, ExecutionPlanPart>();
  for (const part of parts) {
    const plan = executionPlanOf(part);
    if (plan) byPart.set(plan.partId, plan);
  }
  return [...byPart.values()];
}

/** The prose of a report or checkpoint part (a reloaded answer), or ''. */
function reportSummaryOf(part: unknown): string {
  if (!isRecord(part) || !isRecord(part.data)) return '';
  const data = part.data;
  if (part.type === JAINA_UI_DATA_PART.reportMeta && typeof data.executive_summary === 'string')
    return data.executive_summary.trim();
  if (part.type === JAINA_UI_DATA_PART.checkpointSummary && typeof data.summary === 'string')
    return data.summary.trim();
  return '';
}

/** The data of the last part of a type, or undefined. */
function lastDataOf(parts: readonly unknown[], type: string): unknown {
  const part = parts.findLast((candidate) => isRecord(candidate) && candidate.type === type);
  return isRecord(part) ? part.data : undefined;
}

/** The canvas module a `live_module` block of the answer was placed as, or ''. */
function placedModuleOf(part: unknown): string {
  if (!isRecord(part) || part.type !== JAINA_UI_DATA_PART.reportBlock || !isRecord(part.data))
    return '';
  const block = part.data;
  return block.category === 'live_module' && typeof block.canvas_module_id === 'string'
    ? block.canvas_module_id
    : '';
}

/** Jaina's answer to the `index`-th turn, or null before its user message lands. */
export function jainaAnswer(
  messages: readonly JainaMessageLike[],
  index: number,
  live: { busy: boolean; isLastTurn: boolean; error?: string },
): TurnAnswer | null {
  const slice = answerSlice(messages, index, isSilent);
  if (!slice) return null;
  const parts = slice.flatMap((message) => [...message.parts]);
  const canvas = parts.map(canvasReceiptOf).findLast((receipt) => receipt !== null);
  const placed = unique(parts.map(placedModuleOf));
  const callTitles = unique(parts.map(callTitleOf));
  const executionPlans = executionPlansOf(parts);
  // A reloaded report answer carries its prose in the report, not as streamed text.
  const text =
    parts.map(jainaPartText).join('').trim() || parts.map(reportSummaryOf).find(Boolean) || '';
  const facts = jainaTurnFactsOf(parts);
  const clarification = chatClarificationOf({
    clarification: lastDataOf(parts, JAINA_UI_DATA_PART.clarification),
    reportMeta: lastDataOf(parts, JAINA_UI_DATA_PART.reportMeta),
  });
  const said =
    facts.route ||
    facts.legs.length > 0 ||
    facts.plans.length > 0 ||
    facts.organic.length > 0 ||
    facts.progress !== null;
  return {
    text,
    tools: unique(parts.map(jainaPartTool)),
    ...(live.busy && live.isLastTurn ? { pending: unique(parts.map(jainaPartPending)) } : {}),
    streaming: live.busy && live.isLastTurn,
    ...(live.isLastTurn && live.error ? { error: live.error } : {}),
    ...(canvas ? { canvas } : {}),
    ...(placed.length > 0 ? { placed } : {}),
    ...(callTitles.length > 0 ? { callTitles } : {}),
    ...(executionPlans.length > 0 ? { executionPlans } : {}),
    ...(said ? { facts } : {}),
    ...(clarification ? { clarification } : {}),
  };
}

/**
 * The leg the next follow-up continues with (the request's `lastLeg`): read off the last answer
 * the transcript holds, so a reload knows it as well as the live chat does.
 */
export function lastLegOfTranscript(messages: readonly JainaMessageLike[]): JainaLeg | undefined {
  for (let i = messages.length - 1; i >= 0; i -= 1) {
    const message = messages[i];
    if (!message || message.role !== 'assistant') continue;
    const leg = lastLegOf(jainaTurnFactsOf(message.parts));
    if (leg) return leg;
  }
  return undefined;
}

/** How many turns the transcript already holds — the index the next turn will answer at. */
export function jainaTurnCount(messages: readonly JainaMessageLike[]): number {
  return messages.filter((message) => message.role === 'user' && !isSilent(message)).length;
}

type ModuleLike = Pick<
  LiveModule,
  'id' | 'seq' | 'sessionRef' | 'state' | 'origin' | 'type' | 'params' | 'envelope' | 'turn'
>;

const readOf = (module: ModuleLike): string =>
  JSON.stringify([module.type, module.params, module.envelope]);

/**
 * The modules a turn of this conversation changed on the canvas, in canvas order: every live
 * module that was not there when the turn was sent, and every one it wrote since (placed again,
 * folded into, transformed or re-read). A module counts when this session wrote it or Jaina was
 * its last writer — a read of Jaina's folds into a module another conversation placed. A row the
 * layout alone rewrote (a new turn ages every older module, which moves its seq) is not the
 * turn's work: its canvas turn and what it shows are the same.
 */
export function turnModuleIds(
  modules: readonly ModuleLike[],
  sessionId: string,
  before: readonly ModuleLike[],
): string[] {
  const held = new Map(before.map((module) => [module.id, module]));
  return modules
    .filter((module) => {
      if (module.state === 'removed') return false;
      // The organic runtime writes `origin: 'organic'` under the same thread: still this turn's.
      const ours = module.sessionRef?.sessionId === sessionId || module.origin === 'jaina';
      if (!ours) return false;
      const was = held.get(module.id);
      if (!was || was.state === 'removed') return true;
      if (was.seq === module.seq) return false;
      return was.turn !== module.turn || readOf(was) !== readOf(module);
    })
    .map((module) => module.id);
}
