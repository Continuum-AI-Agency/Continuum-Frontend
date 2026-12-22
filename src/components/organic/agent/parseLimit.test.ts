import { expect, it } from 'bun:test';
import { parseLimit, suggestedLimit } from './parseLimit';

it('uses exact USD cents and rejects ambiguous or malformed limits', () => {
  for (const invalid of ['', '1.001', '1,000.00', '-2', '3e2', '$2', 'Infinity'])
    expect(parseLimit(invalid)).toBeNull();
  expect(parseLimit('0.29')).toBe(29);
  expect(parseLimit('10,9')).toBe(1090);
  expect(parseLimit('0')).toBe(0);
});
it('recognizes a single explicit budget sentence for confirmation, never a price or an ad budget', () => {
  expect(suggestedLimit('Fill next week. Instagram and TikTok. $15 budget.')).toBe(1500);
  expect(suggestedLimit('Presupuesto: $12,50')).toBe(1250);
  expect(suggestedLimit('Orçamento: $12')).toBe(1200);
  for (const phrase of [
    'Spend $15 on ads',
    'No $15 budget.',
    'Budget: $15 per day',
    'Budget: $1,000',
    'Review $500 in spend. $5 budget.',
    'The budget is $45',
    'Budget: $0',
    'Ad campaign. $15 budget.',
  ])
    expect(suggestedLimit(phrase)).toBeNull();
});
