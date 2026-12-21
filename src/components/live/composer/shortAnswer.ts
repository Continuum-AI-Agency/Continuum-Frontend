// What the Live chat says of a Jaina answer that put modules on the canvas: its first one or two
// sentences (owner: "receipt plus short text"). The modules carry the data and the full answer is
// one click away in Jaina. An answer that ends by asking the person something keeps its question.

const MAX_SENTENCES = 2;
const MAX_CHARS = 320;

export const SENTENCE_END = /(?<=[.!?…][*_)"”»]*)\s+(?=[\p{Lu}\p{N}¿¡"“«*_$(])/u;

const HEADING = /^#{1,6}\s+/;
/** "**Hallazgo**" or "Hallazgo:" alone on its line names what follows; it says nothing by itself. */
const LABEL = /^(?:\*\*[^*]+\*\*:?|[^.!?]{1,40}:)$/;

export function shortAnswer(markdown: string): string {
  const paragraphs = markdown
    .split(/\n{2,}/)
    .map((paragraph) => paragraph.trim())
    .filter((paragraph) => paragraph.length > 0 && !HEADING.test(paragraph));
  const first = paragraphs.findIndex((paragraph) => !LABEL.test(paragraph));
  if (first < 0) return markdown.trim();
  const opening = (paragraphs[first] as string).split('\n').filter((line) => !HEADING.test(line));
  const sentences = opening.join(' ').split(SENTENCE_END);
  let text = sentences[0] ?? '';
  for (const sentence of sentences.slice(1, MAX_SENTENCES)) {
    if (text.length + sentence.length + 1 > MAX_CHARS) break;
    text = `${text} ${sentence}`;
  }
  const last = (paragraphs.at(-1) as string).split(SENTENCE_END).at(-1) ?? '';
  return /\?[*_]*$/.test(last) && !text.includes(last) ? `${text}\n\n${last}` : text;
}
