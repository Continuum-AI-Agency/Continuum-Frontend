import { afterEach, beforeEach, expect, mock, spyOn, test } from 'bun:test';
import type { OnboardingConversationAnswer, OnboardingEvidenceFact } from '@continuum/contracts';
import { canResend, sendConversationTurn, turnFor } from '@/lib/onboarding/conversation';
import * as supabase from '@/lib/supabase/client';
import { correctionFrom, type GuideView, statementOf, stillFits } from './statement';

const wanted = {
  brandId: '00000000-0000-4000-8000-0000000000b2',
  runId: '00000000-0000-4000-8000-0000000000c3',
  evidenceRevision: 3,
  locale: 'en' as const,
  feedback: 'We also sell wholesale.',
};
const answerTo = (requestId: string): OnboardingConversationAnswer => ({
  requestId,
  runId: wanted.runId,
  evidenceRevision: wanted.evidenceRevision,
  observation: 'You roast coffee.',
  question: 'Anything else?',
  suggestion: { field: 'summary', value: 'Roasts coffee, also wholesale.', basis: 'customer' },
  sources: [{ factId: 'summary:1', quote: 'Roasts coffee' }],
});

let respond: () => Response | Promise<Response> = () => new Response(null, { status: 500 });
beforeEach(() => {
  spyOn(supabase, 'createSupabaseBrowserClient').mockReturnValue({
    auth: { getSession: async () => ({ data: { session: { access_token: 'test' } } }) },
  } as unknown as ReturnType<typeof supabase.createSupabaseBrowserClient>);
  spyOn(globalThis, 'fetch').mockImplementation((async () => respond()) as unknown as typeof fetch);
});
afterEach(() => mock.restore());

test('the same words about the same evidence go out again under the same id', () => {
  const first = turnFor('', wanted);
  expect(turnFor(JSON.stringify(first), wanted)).toEqual(first);
});

test('other words, another revision or an unreadable turn get a new id', () => {
  const first = turnFor('', wanted);
  const saved = JSON.stringify(first);
  expect(turnFor(saved, { ...wanted, feedback: 'No.' }).requestId).not.toBe(first.requestId);
  expect(turnFor(saved, { ...wanted, evidenceRevision: 4 }).requestId).not.toBe(first.requestId);
  expect(turnFor('{broken', wanted).requestId).not.toBe(first.requestId);
});

test('an answer to this turn is taken, an answer to another one is not', async () => {
  const turn = turnFor('', wanted);
  respond = () => Response.json(answerTo(turn.requestId));
  expect(await sendConversationTurn(turn)).toEqual({ ok: true, answer: answerTo(turn.requestId) });
  respond = () => Response.json(answerTo(crypto.randomUUID()));
  expect(await sendConversationTurn(turn)).toEqual({ ok: false, reason: 'no_answer' });
});

test('every refusal and every lost answer comes back as a reason', async () => {
  const turn = turnFor('', wanted);
  const reasonFor = async (next: typeof respond) => {
    respond = next;
    const result = await sendConversationTurn(turn);
    return result.ok ? null : result.reason;
  };
  const refuse = (status: number, code: string) => () =>
    Response.json({ error: 'No.', code }, { status });
  expect(await reasonFor(refuse(409, 'conversation_limit'))).toBe('conversation_limit');
  expect(await reasonFor(refuse(502, 'answer_failed'))).toBe('answer_failed');
  expect(await reasonFor(() => new Response('Bad gateway', { status: 502 }))).toBe('no_answer');
  expect(await reasonFor(() => new Response('', { status: 404 }))).toBe('unavailable');
  expect(await reasonFor(() => Promise.reject(new TypeError('offline')))).toBe('no_answer');
  expect(await reasonFor(() => Response.json({ nonsense: true }))).toBe('no_answer');
});

test('only a turn that may still have an answer keeps its id', () => {
  expect(canResend('no_answer')).toBe(true);
  expect(canResend('request_in_progress')).toBe(true);
  expect(canResend('answer_failed')).toBe(false);
  expect(canResend('evidence_changed')).toBe(false);
});

const fact = (
  field: OnboardingEvidenceFact['field'],
  value: string,
  basis: OnboardingEvidenceFact['basis'] = 'observed',
): OnboardingEvidenceFact => ({
  id: `${field}:1`,
  field,
  value,
  basis,
  source_ids: ['site'],
  quote: null,
});
const brand = { name: 'Café Luna', overview: 'Roasts coffee.', audience: '' };

test('the statement says where each line comes from', () => {
  const facts = [fact('summary', 'Roasts coffee.'), fact('audience', 'Home baristas', 'inferred')];
  expect(statementOf(brand, facts, []).lines).toMatchObject([
    { field: 'summary', basis: 'observed', sourceIds: ['site'] },
    { field: 'audience', value: 'Home baristas', basis: 'inferred' },
  ]);
  expect(statementOf(brand, facts, ['overview']).lines[0]?.basis).toBe('confirmed');
});

test('a value no source holds is called our reading, never a fact', () => {
  const [line] = statementOf(brand, [fact('summary', 'Coffee.')], []).lines;
  expect(line).toMatchObject({ value: 'Roasts coffee.', basis: 'inferred', sourceIds: [] });
});

const view: GuideView = {
  runId: wanted.runId,
  evidenceRevision: 3,
  factIds: ['summary:1'],
  brand,
};

test('an answer outlives a new color, not a new run, a lost fact or a new value', () => {
  const answer = answerTo(crypto.randomUUID());
  const more = { ...view, evidenceRevision: 4, factIds: ['summary:1', 'color:1'] };
  expect(stillFits(answer, view, more)).toBe(true);
  expect(stillFits(answer, view, { ...view, runId: crypto.randomUUID() })).toBe(false);
  expect(stillFits(answer, view, { ...view, factIds: [] })).toBe(false);
  expect(stillFits(answer, view, { ...view, brand: { ...brand, overview: 'Tea.' } })).toBe(false);
  expect(stillFits(answer, view, null)).toBe(false);
});

test('a place or an offering is added to what the customer already says', () => {
  expect(
    correctionFrom({ field: 'location', value: 'Puebla' }, brand, 'Location: Puebla.'),
  ).toEqual({ overview: 'Roasts coffee. Location: Puebla.' });
  expect(correctionFrom({ field: 'audience', value: 'Cafés' }, brand, '')).toEqual({
    targetAudience: 'Cafés',
  });
});
