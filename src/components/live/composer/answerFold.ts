// What the "Ver respuesta completa" button says is behind it (owner pick 1A, 2026-12-28): how many
// parts the full answer adds to the summary the chat shows, and how long they take to read.
// A part is a section of the answer when it has headings ("## Por qué"); otherwise each block
// (a paragraph, a list, a table) after the opening one.

const HEADING = /^#{1,6}\s+\S/;
/** A person reads about 200 words a minute on a screen. */
const WORDS_PER_SECOND = 200 / 60;
/** Reading times are said in steps of 5 s; anything shorter still says 5 s. */
const STEP_SECONDS = 5;

export type AnswerFoldMeasure = { parts: number; seconds: number };

const blocksOf = (markdown: string): string[] =>
  markdown
    .split(/\n{2,}/)
    .map((block) => block.trim())
    .filter((block) => block.length > 0);

/** Words a person reads: tokens holding a letter or a digit (markup and table bars are not). */
export function wordCount(markdown: string): number {
  return markdown.split(/\s+/).filter((token) => /[\p{L}\p{N}]/u.test(token)).length;
}

/** The parts the full answer adds and the seconds they take to read; never fewer than 1 and 5. */
export function measureFold(full: string, summary: string): AnswerFoldMeasure {
  const blocks = blocksOf(full);
  const headings = blocks.filter((block) => HEADING.test(block)).length;
  const parts = Math.max(1, headings > 0 ? headings : blocks.length - 1);
  const hidden = Math.max(0, wordCount(full) - wordCount(summary));
  const seconds = Math.max(
    STEP_SECONDS,
    Math.ceil(hidden / WORDS_PER_SECOND / STEP_SECONDS) * STEP_SECONDS,
  );
  return { parts, seconds };
}
