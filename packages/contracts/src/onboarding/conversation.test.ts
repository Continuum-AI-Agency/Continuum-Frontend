import { describe, expect, test } from 'bun:test';
import {
  ONBOARDING_CONVERSATION_FEEDBACK_MAX,
  onboardingConversationAnswerSchema,
  onboardingConversationRefusalSchema,
  onboardingConversationRequestSchema,
} from './conversation';

const id = '6d3f8b8a-d793-43ab-88f1-e5ef47e147c9';
const request = {
  requestId: id,
  brandId: id,
  runId: id,
  evidenceRevision: 1,
  locale: 'pt-BR',
  feedback: ' We sell to hotels. ',
};
const answer = {
  requestId: id,
  runId: id,
  evidenceRevision: 1,
  observation: 'You roast coffee in Quito.',
  question: 'Do you also sell to hotels?',
  suggestion: { field: 'audience', value: 'hotels', basis: 'customer' },
  sources: [{ factId: 'summary:1', quote: 'roast coffee' }],
};

describe('onboarding conversation contract', () => {
  test('a request carries trimmed customer words', () => {
    expect(onboardingConversationRequestSchema.parse(request).feedback).toBe('We sell to hotels.');
  });

  test('empty, missing, null or overlong feedback is refused', () => {
    const tooLong = 'x'.repeat(ONBOARDING_CONVERSATION_FEEDBACK_MAX + 1);
    for (const feedback of ['', '  \n', null, undefined, tooLong])
      expect(onboardingConversationRequestSchema.safeParse({ ...request, feedback }).success).toBe(
        false,
      );
  });

  test('a request cannot bring its own evidence, model or limit', () => {
    for (const extra of [{ evidence: {} }, { model: 'other' }, { limitMicros: 1 }])
      expect(onboardingConversationRequestSchema.safeParse({ ...request, ...extra }).success).toBe(
        false,
      );
  });

  test('an answer needs a source, and corrects only a known field', () => {
    expect(onboardingConversationAnswerSchema.safeParse(answer).success).toBe(true);
    expect(
      onboardingConversationAnswerSchema.safeParse({ ...answer, suggestion: null }).success,
    ).toBe(true);
    for (const bad of [
      { sources: [] },
      { suggestion: { ...answer.suggestion, field: 'logo' } },
      { observation: 'x'.repeat(481) },
    ])
      expect(onboardingConversationAnswerSchema.safeParse({ ...answer, ...bad }).success).toBe(
        false,
      );
  });

  test('a refusal has a known code', () => {
    expect(
      onboardingConversationRefusalSchema.safeParse({ error: 'No.', code: 'conversation_limit' })
        .success,
    ).toBe(true);
    expect(
      onboardingConversationRefusalSchema.safeParse({ error: 'No.', code: 'other' }).success,
    ).toBe(false);
  });
});
