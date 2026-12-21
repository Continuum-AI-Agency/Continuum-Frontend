// What a Meta "purchase" is for a business, in its own words.
//
// Meta has one event name for very different results: a shop's purchase is a sale, a gym's is a booked
// tour. A brand says which in its context (the learned fact that answers `meta_purchase_name`), and
// every surface then names the result the way the team does. The event keeps its platform key in
// every read and every write; only the words a person reads change.
//
// The board's sentences (boardCopy, accountReading) are pure functions many callers share, so the
// page showing one brand registers that brand's words here while it is mounted, as the Live route
// registers its language. A server, which answers many brands at once, never registers any.

import type { LearnedFact } from '../live/facts';

/** "Tours programados" / "tour programado", and its Spanish article. */
export type PurchaseWords = { many: string; one: string; the: 'los' | 'las' };

/** The context question whose answer names the brand's Meta purchase. */
export const PURCHASE_NAME_QUESTION = 'meta_purchase_name';

const singularWord = (word: string): string => {
  if (/^tours$/i.test(word)) return word.slice(0, -1);
  if (/ciones$/i.test(word)) return word.replace(/ciones$/i, 'ción');
  if (/[aeiouáéíóú]s$/i.test(word) && word.length > 3) return word.slice(0, -1);
  return word;
};

/** "Tours programados." → many "Tours programados", one "tour programado", the "los". */
export function purchaseWordsOf(answer: string): PurchaseWords | null {
  const many = answer.trim().replace(/[.\s]+$/, '');
  if (!many || many.length > 60) return null;
  const one = many.split(/\s+/).map(singularWord).join(' ').toLowerCase();
  const noun = one.split(' ')[0] ?? '';
  return {
    many: many.charAt(0).toUpperCase() + many.slice(1),
    one,
    the: /(a|ción|sión|dad)$/i.test(noun) ? 'las' : 'los',
  };
}

/** The newest unarchived answer among a brand's facts; null when it never gave one. */
export function purchaseWordsFromFacts(
  facts: readonly Pick<LearnedFact, 'text' | 'questionKey' | 'archived' | 'createdAt'>[],
): PurchaseWords | null {
  const fact = facts
    .filter((candidate) => candidate.questionKey === PURCHASE_NAME_QUESTION && !candidate.archived)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0];
  return fact ? purchaseWordsOf(fact.text.slice(fact.text.lastIndexOf(':') + 1)) : null;
}

const PLATFORM: { one: string; many: string; the: 'los' | 'las' } = {
  one: 'compra',
  many: 'compras',
  the: 'las',
};
let registered: PurchaseWords | null = null;

/** The page showing one brand registers its words; null gives the platform's back. */
export function setPurchaseCopyWords(words: PurchaseWords | null): void {
  registered = words;
}

/** The brand's words on the page showing it; null everywhere else. */
export const brandPurchaseWords = (): PurchaseWords | null => registered;

/** The words a Spanish sentence uses for a purchase: "las compras" / "los tours programados". */
export const purchaseCopyWords = (): { one: string; many: string; the: 'los' | 'las' } =>
  registered
    ? { one: registered.one, many: registered.many.toLowerCase(), the: registered.the }
    : PLATFORM;
