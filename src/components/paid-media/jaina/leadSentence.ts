// The lead of an answer is its first sentence — not its first paragraph.
//
// The report path used to set the WHOLE executive summary at the lead size, so a four-sentence
// summary arrived as four sentences of 20px semibold. The lead is the one sentence that answers
// the question; everything after it is body. This splits the two without touching the prose:
// lead + rest always rejoins to the original text (modulo the whitespace between them).

/** Words whose trailing period does not end a sentence, in either answer language. */
const ABBREVIATIONS = new Set([
  'vs',
  'etc',
  'aprox',
  'approx',
  'p.ej',
  'ej',
  'e.g',
  'i.e',
  'sr',
  'sra',
  'dr',
  'no',
  'núm',
  'num',
  'mr',
  'mrs',
  'ms',
]);

/** A first line that is structure, not a sentence: a heading, a list item, a table, a quote. */
const STRUCTURAL_START = /^\s*(?:#{1,6}\s|[-*+]\s|\d+[.)]\s|\||>)/u;

/** A citation marker the sentence owns even though it sits after the full stop. */
const TRAILING_CITATIONS = /^(?:\s*\[cite:[^\]\n]+\])+/u;

const CLOSERS = new Set(['*', '_', ')', '"', '”', '»', "'", '’']);

const wordBefore = (text: string, end: number): string => {
  const match = /([\p{L}.]+)$/u.exec(text.slice(0, end));
  return (match?.[1] ?? '').toLowerCase();
};

/** Where the first sentence ends (exclusive), or -1 when the text is one sentence or less. */
function firstSentenceEnd(text: string): number {
  let depth = 0;
  for (let index = 0; index < text.length; index += 1) {
    const char = text[index];
    if (char === '[') depth += 1;
    else if (char === ']') depth = Math.max(0, depth - 1);
    // A line break ends the lead even without a full stop: the figures come one per line.
    else if (char === '\n') return index;
    else if (depth === 0 && (char === '.' || char === '!' || char === '?')) {
      // A closing emphasis, bracket or quote belongs to the sentence it closes.
      let end = index + 1;
      while (end < text.length && CLOSERS.has(text[end] ?? '')) end += 1;
      const next = text[end];
      if (next !== undefined && !/\s/u.test(next)) continue;
      if (char === '.' && ABBREVIATIONS.has(wordBefore(text, index))) continue;
      if (next === undefined) return -1;
      const citations = TRAILING_CITATIONS.exec(text.slice(end));
      return end + (citations?.[0].length ?? 0);
    }
  }
  return -1;
}

export type LeadSplit = { lead: string; rest: string };

/**
 * Splits an answer into its first sentence and the remainder. A text that opens with a
 * heading, list or table has no lead sentence: it is all body.
 */
export function splitLeadSentence(text: string): LeadSplit {
  const trimmed = text.trim();
  if (!trimmed) return { lead: '', rest: '' };
  if (STRUCTURAL_START.test(trimmed)) return { lead: '', rest: trimmed };
  const end = firstSentenceEnd(trimmed);
  if (end < 0) return { lead: trimmed, rest: '' };
  return { lead: trimmed.slice(0, end).trim(), rest: trimmed.slice(end).trim() };
}
