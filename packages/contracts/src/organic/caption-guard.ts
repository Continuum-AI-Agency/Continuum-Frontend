/**
 * The caption guard: what a caption may NOT carry, read from the shape of its text.
 *
 * A multi-platform plan once wrote YouTube's form ("TÍTULO: … / DESCRIPCIÓN: …") into TikTok,
 * Instagram, Facebook and LinkedIn captions, and 16 scheduled posts went out with the labels in
 * them. The same family: a carousel production brief ("Carrusel de 6 láminas individuales
 * ordenadas…") saved as the caption. Both are text the platform posts verbatim, so both are
 * caught here, before any write.
 *
 * This is a deterministic parser of TEXT SHAPE, not an intent classifier: a label only counts as
 * a LINE HEADING (the first thing on its line, before a colon). "El título de la obra: …" in the
 * middle of a sentence, or a sentence that merely mentions a "descripción", is ordinary prose.
 *
 * Pure: no IO. The Backend write funnel (`guardDraftCopy`) and the copywriter's one regeneration
 * both read it.
 */

export type CaptionViolationKind = 'framing_label' | 'production_brief';
/** `line` is 1-based; `label` is the heading as written ("TÍTULO", "Lámina 1"). */
export type CaptionViolation = { kind: CaptionViolationKind; label: string; line: number };
export type CaptionWriteOrigin = 'generated' | 'person';
export type CaptionGuardOutcome = {
  caption: string;
  violations: CaptionViolation[];
  stripped: boolean;
  warning: string | null;
};

type FramingRole = 'title' | 'description' | 'other';

/** Accent- and case-insensitive key: "DESCRIPCIÓN" and "descripcion" are one label. */
function fold(text: string): string {
  return text.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
}

/** Platform framing labels, folded. Each one names a field a platform has, never post copy. */
const FRAMING_LABELS: ReadonlyMap<string, FramingRole> = new Map<string, FramingRole>([
  ['titulo', 'title'],
  ['title', 'title'],
  ['video title', 'title'],
  ['descripcion', 'description'],
  ['description', 'description'],
  ['descricao', 'description'],
  ['caption', 'other'],
  ['copy', 'other'],
  ['texto', 'other'],
  ['texto del post', 'other'],
  ['texto de la publicacion', 'other'],
  ['texto da publicacao', 'other'],
  ['post text', 'other'],
  ['post copy', 'other'],
  ['leyenda', 'other'],
  ['legenda', 'other'],
  ['pie de foto', 'other'],
  ['hashtags', 'other'],
  ['etiquetas', 'other'],
  ['cta', 'other'],
  ['call to action', 'other'],
  ['llamada a la accion', 'other'],
  ['llamado a la accion', 'other'],
  ['chamada para acao', 'other'],
]);

/** Production-note headings: what a slide or scene SHOWS, not what the post SAYS. */
const PRODUCTION_HEADINGS: ReadonlySet<string> = new Set([
  'texto en pantalla',
  'texto en imagen',
  'texto na tela',
  'texto em tela',
  'on-screen text',
  'onscreen text',
  'on screen text',
  'text on screen',
  'overlay text',
  'texto superpuesto',
  'voz en off',
  'voice over',
  'voiceover',
  'locucion',
  'narracion',
  'guion',
  'script',
  'b-roll',
  'nota de produccion',
  'notas de produccion',
  'production note',
  'production notes',
]);

// Leading markdown a model wraps a heading in: "## ", "> ", "- ", "**", "__".
const LEAD = String.raw`^\s*(?:#{1,6}\s*|>\s*|[-•]\s+)?(?:\*\*|__|\*|_)?\s*`;
// A qualifier between the label and the colon: "(Instagram)", "para TikTok", "del video".
const QUALIFIER = String.raw`(?:\s*\([^)\n]{1,40}\)|\s+(?:para|for|de|del|do|da|on|en)\s+(?:el\s+|la\s+|the\s+|o\s+|a\s+)?(?:video|vídeo|post|publicaci[oó]n|publica[cç][aã]o|reel|short|instagram|tiktok|youtube|facebook|linkedin|x|twitter|ig|fb|yt))?`;
const COLON = String.raw`\s*(?:\*\*|__|\*|_)?\s*[:：]\s*(?:\*\*|__|\*|_)?`;
const HEADING = new RegExp(`${LEAD}([\\p{L}][\\p{L}\\s-]{0,30}?)${QUALIFIER}${COLON}`, 'iu');

const NUMBERED_UNITS = String.raw`l[aá]minas?|slides?|diapositivas?|im[aá]genes|images|tarjetas|cards|fotos|photos|p[aá]ginas|pages|escenas|scenes|cenas`;
// "Carrusel de 6 láminas…", "Carousel of 5 slides", "Carrossel com 4 imagens".
const CAROUSEL_OPENER = new RegExp(
  `${LEAD}((?:carrusel|carousel|carrossel)\\s+(?:de|of|com|with)\\s+\\d{1,2}\\s+(?:${NUMBERED_UNITS}|imagens))\\b`,
  'iu',
);
// "Lámina 1:", "Slide 2 -", "Escena 3 —", "Diapositiva 4)".
const NUMBERED_PIECE = new RegExp(
  `${LEAD}((?:l[aá]mina|slide|diapositiva|escena|scene|cena|toma|shot)\\s*#?\\d{1,2})\\s*(?:\\*\\*|__)?\\s*(?:[:：)]|\\s[-–—]\\s?)\\s*(?:\\*\\*|__)?`,
  'iu',
);

type LineHit = {
  violation: CaptionViolation;
  role: FramingRole | null;
  /** What stays of the line once the heading is gone; null drops the whole line. */
  rest: string | null;
};

function readLine(text: string, line: number): LineHit | null {
  const carousel = CAROUSEL_OPENER.exec(text);
  if (carousel) {
    // The whole line describes the production, not the post: nothing of it is copy.
    return {
      violation: { kind: 'production_brief', label: carousel[1].trim(), line },
      role: null,
      rest: null,
    };
  }
  const piece = NUMBERED_PIECE.exec(text);
  if (piece) {
    return {
      violation: { kind: 'production_brief', label: piece[1].trim(), line },
      role: null,
      rest: text.slice(piece[0].length).trim(),
    };
  }
  const heading = HEADING.exec(text);
  if (!heading) return null;
  const label = heading[1].trim();
  const key = fold(label);
  const rest = text.slice(heading[0].length).trim();
  if (PRODUCTION_HEADINGS.has(key)) {
    return { violation: { kind: 'production_brief', label, line }, role: null, rest };
  }
  const role = FRAMING_LABELS.get(key);
  if (!role) return null;
  return { violation: { kind: 'framing_label', label, line }, role, rest };
}

function scan(caption: string): { lines: string[]; hits: Map<number, LineHit> } {
  const lines = caption.split(/\r?\n/);
  const hits = new Map<number, LineHit>();
  lines.forEach((text, index) => {
    const hit = readLine(text, index + 1);
    if (hit) hits.set(index, hit);
  });
  return { lines, hits };
}

export function findCaptionViolations(caption: string): CaptionViolation[] {
  if (!caption) return [];
  return [...scan(caption).hits.values()].map((hit) => hit.violation);
}

function tidy(lines: readonly string[]): string {
  return lines
    .join('\n')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/**
 * The section a TITLE/DESCRIPTION heading opens: the text after the label, and when the label
 * stands alone, the lines below it up to the next heading (a title stops at its first line).
 */
function sectionText(
  lines: readonly string[],
  hits: ReadonlyMap<number, LineHit>,
  start: number,
  role: FramingRole,
): string | null {
  const parts: string[] = [];
  const own = hits.get(start)?.rest;
  if (own) parts.push(own);
  for (let index = start + 1; index < lines.length; index++) {
    if (hits.has(index)) break;
    if (role === 'title' && parts.length > 0) break;
    parts.push(lines[index]);
  }
  const text = tidy(parts);
  return text.length > 0 ? text : null;
}

/**
 * Deterministic strip: drops the label, KEEPS the text after it. A carousel opener line ("Carrusel
 * de 6 láminas…") is production prose with nothing to keep, so the whole line goes. The TITLE and
 * DESCRIPTION sections are also returned separately so a YouTube draft can store them in
 * `copy.title` / `copy.description`.
 */
export function stripCaptionFraming(caption: string): {
  caption: string;
  title: string | null;
  description: string | null;
  removed: CaptionViolation[];
} {
  if (!caption) return { caption, title: null, description: null, removed: [] };
  const { lines, hits } = scan(caption);
  if (hits.size === 0) return { caption, title: null, description: null, removed: [] };

  let title: string | null = null;
  let description: string | null = null;
  const kept: string[] = [];
  for (const [index, text] of lines.entries()) {
    const hit = hits.get(index);
    if (!hit) {
      kept.push(text);
      continue;
    }
    if (hit.role === 'title' && title === null) title = sectionText(lines, hits, index, 'title');
    if (hit.role === 'description' && description === null) {
      description = sectionText(lines, hits, index, 'description');
    }
    if (hit.rest) kept.push(hit.rest);
  }
  return {
    caption: tidy(kept),
    title,
    description,
    removed: [...hits.values()].map((hit) => hit.violation),
  };
}

function quoted(violations: readonly CaptionViolation[], kind: CaptionViolationKind): string[] {
  const labels = violations
    .filter((violation) => violation.kind === kind)
    .map((violation) => `"${violation.label}${kind === 'framing_label' ? ':' : ''}"`);
  return [...new Set(labels)];
}

/** The instruction fed back to the copywriter on the one regeneration. Empty when nothing broke. */
export function captionViolationFeedback(violations: CaptionViolation[]): string {
  if (violations.length === 0) return '';
  const framing = quoted(violations, 'framing_label');
  const brief = quoted(violations, 'production_brief');
  return [
    'The last caption cannot be posted as written.',
    framing.length > 0
      ? `It starts lines with field labels (${framing.join(', ')}). A platform posts the caption verbatim, so those labels would be published.`
      : null,
    brief.length > 0
      ? `It reads as a production brief (${brief.join(', ')}): slide-by-slide or scene notes describe how the post is made, not what it says.`
      : null,
    'Rewrite copy.caption as only the text this platform posts: no "TITLE:", "DESCRIPTION:", "CAPTION:", "HASHTAGS:" or "CTA:" headings, no slide, scene or on-screen-text notes.',
    'A YouTube title and description go in copy.title and copy.description, never as headings inside copy.caption.',
  ]
    .filter((line): line is string => line !== null)
    .join(' ');
}

function personWarning(violations: readonly CaptionViolation[]): string {
  const framing = quoted(violations, 'framing_label');
  const brief = quoted(violations, 'production_brief');
  const parts = [
    framing.length > 0
      ? `starts lines with ${framing.join(', ')}, which would be posted as written`
      : null,
    brief.length > 0 ? `reads as a production brief (${brief.join(', ')}), not post copy` : null,
  ].filter((part): part is string => part !== null);
  return `This caption ${parts.join(' and ')}. Saved as you wrote it; remove those lines so only the post text goes out.`;
}

/** generated → stripped (stripped:true, warning null); person → caption returned UNCHANGED with a warning. */
export function assertPublishableCaption(
  caption: string,
  origin: CaptionWriteOrigin,
): CaptionGuardOutcome {
  const violations = findCaptionViolations(caption);
  if (violations.length === 0) return { caption, violations, stripped: false, warning: null };
  if (origin === 'person') {
    return { caption, violations, stripped: false, warning: personWarning(violations) };
  }
  return {
    caption: stripCaptionFraming(caption).caption,
    violations,
    stripped: true,
    warning: null,
  };
}

function nonEmpty(value: unknown): string | null {
  return typeof value === 'string' && value.trim().length > 0 ? value.trim() : null;
}

/** YouTube's own copy: content_json.copy.title / copy.description (strings or null). */
export function youtubeCopyOf(copy: unknown): { title: string | null; description: string | null } {
  if (!copy || typeof copy !== 'object' || Array.isArray(copy)) {
    return { title: null, description: null };
  }
  const record = copy as Record<string, unknown>;
  return { title: nonEmpty(record.title), description: nonEmpty(record.description) };
}
