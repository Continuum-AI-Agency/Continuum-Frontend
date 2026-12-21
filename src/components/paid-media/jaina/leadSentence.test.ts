import { describe, expect, it } from 'bun:test';
import { splitLeadSentence } from './leadSentence';

describe('splitLeadSentence', () => {
  it('takes the first sentence as the lead and the rest as body', () => {
    expect(
      splitLeadSentence('Campaign A leads on cost per lead. It spent less. Next step: scale it.'),
    ).toEqual({
      lead: 'Campaign A leads on cost per lead.',
      rest: 'It spent less. Next step: scale it.',
    });
  });

  it('keeps a one-sentence answer whole', () => {
    expect(splitLeadSentence('  Campaign A leads on cost per lead.  ')).toEqual({
      lead: 'Campaign A leads on cost per lead.',
      rest: '',
    });
  });

  it('does not split inside a decimal, a prose mark or an abbreviation', () => {
    const text =
      'Cost fell to [positive: 12.50 USD] vs. last week, about 3.5% lower. The rest is body.';
    expect(splitLeadSentence(text)).toEqual({
      lead: 'Cost fell to [positive: 12.50 USD] vs. last week, about 3.5% lower.',
      rest: 'The rest is body.',
    });
  });

  it('ends the lead at a line break, so the figures under it stay body', () => {
    expect(splitLeadSentence('La campaña B rinde mejor\nCosto por conversación: 3 USD')).toEqual({
      lead: 'La campaña B rinde mejor',
      rest: 'Costo por conversación: 3 USD',
    });
  });

  it('keeps a closing bold run and a trailing citation with the sentence they close', () => {
    expect(splitLeadSentence('Spend is **on pace.** [cite:c1] Then more.')).toEqual({
      lead: 'Spend is **on pace.** [cite:c1]',
      rest: 'Then more.',
    });
  });

  it('handles questions and exclamations as sentence ends', () => {
    expect(splitLeadSentence('¿Funciona? Sí, funciona.')).toEqual({
      lead: '¿Funciona?',
      rest: 'Sí, funciona.',
    });
  });

  it('gives a text that opens with a heading, list or table no lead at all', () => {
    for (const text of ['### Summary\nBody.', '- one\n- two', '| a | b |\n|---|---|']) {
      expect(splitLeadSentence(text).lead).toBe('');
      expect(splitLeadSentence(text).rest).toBe(text);
    }
  });

  it('returns nothing for empty text', () => {
    expect(splitLeadSentence('   ')).toEqual({ lead: '', rest: '' });
  });
});
