import { friendlyStreamError, type StreamErrorTranslator } from '@/lib/organic/streamErrorMessage';

// Sentences the client itself writes into a turn's or a job's `error` when the stream gives it
// none. They live in reducer state (and tests compare against them), so they stay fixed English
// there; the row that draws them swaps each one for the reader's own words via `agentNotice`.
export const AGENT_NOTICE_TEXT = {
  empty_turn: 'The agent stopped without replying. Retry to ask again.',
  stalled:
    'Timed out waiting for progress. If the job is still running, this will update when it reports back.',
  job_failed: 'Job failed',
  pipeline_failed: 'Pipeline failed',
  turn_signed_out: 'Your session expired. Sign in again.',
  turn_no_access: "You don't have access to this brand.",
  turn_busy: 'Too many questions at once. Try again in a moment.',
  turn_too_long: 'This message is too long. Shorten it and send it again.',
  turn_refused: "This question couldn't start. Try again.",
} as const;

export type AgentNotice = keyof typeof AGENT_NOTICE_TEXT;

const NOTICE_BY_TEXT = new Map<string, AgentNotice>(
  Object.entries(AGENT_NOTICE_TEXT).map(([notice, text]) => [text, notice as AgentNotice]),
);

type AgentNoticeTranslator = StreamErrorTranslator &
  ((key: 'agentNotice', values: { notice: AgentNotice }) => string);

/**
 * Why Jaina refused a studio turn before answering, read from the facade's HTTP status (and, for
 * a 400, which field it named). The body is the facade's diagnostic for the log; the reader gets
 * one of these notices in their own words, never that text.
 */
export function refusedTurnNotice(status: number, body = ''): AgentNotice {
  if (status === 401) return 'turn_signed_out';
  if (status === 403) return 'turn_no_access';
  if (status === 429) return 'turn_busy';
  if (status === 413) return 'turn_too_long';
  if (status === 400 && namesQuery(body)) return 'turn_too_long';
  return 'turn_refused';
}

/** A 400 whose issues name the question: the only field a person can fix is its length. */
function namesQuery(body: string): boolean {
  try {
    const parsed: unknown = JSON.parse(body);
    const issues =
      parsed && typeof parsed === 'object' ? Reflect.get(parsed, 'issues') : undefined;
    return (
      Array.isArray(issues) &&
      issues.some(
        (issue) => issue && typeof issue === 'object' && Reflect.get(issue, 'path') === 'query',
      )
    );
  } catch {
    // Not the facade's JSON (a gateway page): nothing names the question.
    return false;
  }
}

/** The client notice a message is, if it is one. */
export function agentNoticeOf(message: string): AgentNotice | undefined {
  return NOTICE_BY_TEXT.get(message.trim());
}

/** An agent error as the reader sees it: a client notice in their language, else the stream's. */
export function presentAgentError(message: string, translate: AgentNoticeTranslator): string {
  const notice = agentNoticeOf(message);
  return notice ? translate('agentNotice', { notice }) : friendlyStreamError(message, translate);
}
