// One turn of the onboarding conversation. A turn costs money, so it is sent only when the customer
// asks, and an answer that got lost is asked for again under the same id, which is free.

import {
  ONBOARDING_CONVERSATION_PATH,
  type OnboardingConversationAnswer,
  type OnboardingConversationRefusalCode,
  type OnboardingConversationRequest,
  onboardingConversationAnswerSchema,
  onboardingConversationRefusalCodeSchema,
  onboardingConversationRequestSchema,
} from '@continuum/contracts';
import { ApiError } from '@/lib/api/errors';
import { http } from '@/lib/api/http';

/** A turn takes up to 30 s on the server, which then says itself that it failed. */
const TURN_TIMEOUT_MS = 40_000;

/** `no_answer`: we cannot tell whether the turn ran, because its answer never arrived. */
export type ConversationFailure = OnboardingConversationRefusalCode | 'no_answer';
export type ConversationResult =
  | { ok: true; answer: OnboardingConversationAnswer }
  | { ok: false; reason: ConversationFailure };

const RESENDABLE: readonly ConversationFailure[] = [
  'no_answer',
  'request_in_progress',
  'unavailable',
  'sign_in_required',
];

/** Whether the same turn may still have an answer, so it has to go out again under its own id. */
export const canResend = (reason: ConversationFailure): boolean => RESENDABLE.includes(reason);

/** The turn to send: the saved one when it asks exactly this, so it is never paid for twice. */
export function turnFor(
  saved: string,
  wanted: Omit<OnboardingConversationRequest, 'requestId'>,
): OnboardingConversationRequest {
  const requestId = savedTurnId(saved, wanted) ?? crypto.randomUUID();
  return { ...wanted, requestId };
}

function savedTurnId(
  saved: string,
  wanted: Omit<OnboardingConversationRequest, 'requestId'>,
): string | null {
  if (!saved) return null;
  try {
    const turn = onboardingConversationRequestSchema.parse(JSON.parse(saved));
    const same =
      turn.brandId === wanted.brandId &&
      turn.runId === wanted.runId &&
      turn.evidenceRevision === wanted.evidenceRevision &&
      turn.locale === wanted.locale &&
      turn.feedback === wanted.feedback;
    return same ? turn.requestId : null;
  } catch {
    return null; // Not a turn this build can read, so there is nothing to resend.
  }
}

function failureOf(error: unknown): ConversationFailure {
  if (!(error instanceof ApiError)) return 'no_answer';
  const code = onboardingConversationRefusalCodeSchema.safeParse(error.code);
  if (code.success) return code.data;
  if (error.status === 401) return 'sign_in_required';
  if (error.status === 403) return 'read_only';
  // A gateway gave up waiting; the turn behind it may well have finished.
  return error.status === 502 || error.status === 504 ? 'no_answer' : 'unavailable';
}

/** Never throws: every way this can fail leaves the customer with their own editing. */
export async function sendConversationTurn(
  turn: OnboardingConversationRequest,
  signal?: AbortSignal,
): Promise<ConversationResult> {
  try {
    const answer = await http.request<OnboardingConversationAnswer>({
      path: ONBOARDING_CONVERSATION_PATH,
      method: 'POST',
      body: turn,
      schema: onboardingConversationAnswerSchema,
      signal,
      timeoutMs: TURN_TIMEOUT_MS,
    });
    const mine =
      answer.requestId === turn.requestId &&
      answer.runId === turn.runId &&
      answer.evidenceRevision === turn.evidenceRevision;
    return mine ? { ok: true, answer } : { ok: false, reason: 'no_answer' };
  } catch (error) {
    return { ok: false, reason: failureOf(error) };
  }
}
