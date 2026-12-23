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
} as const;

export type AgentNotice = keyof typeof AGENT_NOTICE_TEXT;

const NOTICE_BY_TEXT = new Map<string, AgentNotice>(
  Object.entries(AGENT_NOTICE_TEXT).map(([notice, text]) => [text, notice as AgentNotice]),
);

type AgentNoticeTranslator = StreamErrorTranslator &
  ((key: 'agentNotice', values: { notice: AgentNotice }) => string);

/** An agent error as the reader sees it: a client notice in their language, else the stream's. */
export function presentAgentError(message: string, translate: AgentNoticeTranslator): string {
  const notice = NOTICE_BY_TEXT.get(message.trim());
  return notice ? translate('agentNotice', { notice }) : friendlyStreamError(message, translate);
}
