// How a mark inside a sentence survives the markdown pass. Marks can sit anywhere a sentence can —
// a list item, a table cell, a bold run — so the answer is not cut up around them: each one is
// written as inline code holding a private-use sentinel, which markdown keeps verbatim, and the
// renderer's inline-code override draws it. One answer is then one markdown pass, however many marks
// it carries.

import { isValidElement, type ReactNode } from 'react';

// Private-use code points: no answer types them.
const OPEN = '\uE000';
const SEP = '\uE001';
/** Two code spans that touch would share a backtick run and read as one; this keeps them apart. */
const WORD_JOINER = '\u2060';

export const proseToken = (...parts: string[]): string =>
  `\`${OPEN}${parts.join(SEP).replace(/`/g, "'")}\``;

/** The parts of a token, or null for the model's own inline code. */
export const readProseToken = (code: string): string[] | null =>
  code.startsWith(OPEN) ? code.slice(OPEN.length).split(SEP) : null;

const FENCE = /^\s*(```|~~~)/;
const INLINE_CODE = /(`+)[\s\S]*?\1/g;

/** The markdown with `encodeRun` applied to its prose; code fences and inline code untouched. */
export function encodeProse(markdown: string, encodeRun: (run: string) => string): string {
  const encode = (run: string) => encodeRun(run).replaceAll(`\`\`${OPEN}`, `\`${WORD_JOINER}\`${OPEN}`);
  let fenced = false;
  return markdown
    .split('\n')
    .map((line) => {
      if (FENCE.test(line)) {
        fenced = !fenced;
        return line;
      }
      if (fenced) return line;
      let out = '';
      let last = 0;
      for (const match of line.matchAll(INLINE_CODE)) {
        out += encode(line.slice(last, match.index)) + match[0];
        last = match.index + match[0].length;
      }
      return out + encode(line.slice(last));
    })
    .join('\n');
}

/** The text of rendered children, through any element the smart-text pass wrapped a token in. */
export const textOf = (children: ReactNode): string => {
  if (typeof children === 'string' || typeof children === 'number') return String(children);
  if (Array.isArray(children)) return children.map(textOf).join('');
  if (isValidElement<{ children?: ReactNode }>(children)) return textOf(children.props.children);
  return '';
};
