import { z } from 'zod';

/**
 * The guided conversation on the onboarding review: POST /api/onboarding/conversation.
 * One request is one turn. The answer talks about what the brand's own sources say; it never
 * changes the brand, and a refusal never stops the customer from reviewing by hand.
 */

export const ONBOARDING_CONVERSATION_PATH = '/api/onboarding/conversation';
export const ONBOARDING_CONVERSATION_FEEDBACK_MAX = 600;

export const onboardingConversationLocaleSchema = z.enum(['en', 'es', 'pt-BR']);
export type OnboardingConversationLocale = z.infer<typeof onboardingConversationLocaleSchema>;

export const onboardingConversationRequestSchema = z.strictObject({
  /**
   * Made by the client once per turn and kept for every resend of that turn: the same id and body
   * return the saved answer and are never paid for twice. A new turn needs a new id.
   */
  requestId: z.uuid(),
  brandId: z.uuid(),
  /** The preview run and the `evidence.revision` the customer is looking at. */
  runId: z.uuid(),
  evidenceRevision: z.number().int().positive(),
  locale: onboardingConversationLocaleSchema,
  /** The customer's own words. The first look at the evidence is drawn by the client and is free. */
  feedback: z.string().trim().min(1).max(ONBOARDING_CONVERSATION_FEEDBACK_MAX),
});
export type OnboardingConversationRequest = z.infer<typeof onboardingConversationRequestSchema>;

export const onboardingConversationFieldSchema = z.enum([
  'name',
  'summary',
  'offering',
  'audience',
  'location',
]);
export type OnboardingConversationField = z.infer<typeof onboardingConversationFieldSchema>;

/** A correction to offer the customer. Nothing is saved until they accept it. */
export const onboardingConversationSuggestionSchema = z.strictObject({
  field: onboardingConversationFieldSchema,
  value: z.string().min(1).max(420),
  /** Where the words of `value` were found: in the customer's feedback or in a source. */
  basis: z.enum(['customer', 'source']),
});
export type OnboardingConversationSuggestion = z.infer<
  typeof onboardingConversationSuggestionSchema
>;

export const onboardingConversationAnswerSchema = z.strictObject({
  requestId: z.uuid(),
  /** The evidence this answer is about. Drop the answer when the screen has moved on. */
  runId: z.uuid(),
  evidenceRevision: z.number().int().positive(),
  /** Plain text in the request's language. Never render it as HTML or Markdown. */
  observation: z.string().min(1).max(480),
  question: z.string().min(1).max(240),
  suggestion: onboardingConversationSuggestionSchema.nullable(),
  /** The facts the observation rests on, each with words really found in that fact. */
  sources: z
    .array(z.strictObject({ factId: z.string().min(1), quote: z.string().min(1).max(300) }))
    .min(1)
    .max(4),
});
export type OnboardingConversationAnswer = z.infer<typeof onboardingConversationAnswerSchema>;

/**
 * Why there is no answer. Clients word it by code; `error` is an English fallback.
 * - `invalid_request` 400, `sign_in_required` 401, `read_only` 403
 * - `evidence_changed` 409: a newer run or revision exists; ask again about that one
 * - `evidence_not_ready` 409: nothing about the business has been read yet
 * - `request_reused` 409: this id was used for a different turn; make a new id
 * - `request_in_progress` 409: the first send is still running; resend the same id shortly
 * - `conversation_limit` 409: this brand's conversation is over for good; the review goes on
 * - `answer_failed` 502: this turn is spent; only the customer may start another, with a new id
 * - `unavailable` 503: the conversation is off or could not be checked; the review goes on
 */
export const onboardingConversationRefusalCodeSchema = z.enum([
  'invalid_request',
  'sign_in_required',
  'read_only',
  'evidence_changed',
  'evidence_not_ready',
  'request_reused',
  'request_in_progress',
  'conversation_limit',
  'answer_failed',
  'unavailable',
]);
export type OnboardingConversationRefusalCode = z.infer<
  typeof onboardingConversationRefusalCodeSchema
>;

export const onboardingConversationRefusalSchema = z.strictObject({
  error: z.string().min(1),
  code: onboardingConversationRefusalCodeSchema,
});
export type OnboardingConversationRefusal = z.infer<typeof onboardingConversationRefusalSchema>;
