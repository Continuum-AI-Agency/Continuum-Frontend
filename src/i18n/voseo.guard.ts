// Finds voseo in the product's Spanish copy. The product speaks Mexican Spanish with «tú»
// («Arrastra», «Prueba de nuevo», «puedes»), never the Rioplatense «vos» («Arrastrá»,
// «Probá de nuevo», «podés»). Read: every value in messages/<namespace>/es.json, and every string literal,
// template text and JSX text in src (tests, fixtures and dev pages aside).
//
// Two kinds of hit. A known voseo form (VOSEO_FORMS: «tenés», «fijate», «pegalo», «Arrastrá»…).
// And a voseo ending: a present «-ás/-és/-ís» or an imperative «-á» stressed on the last
// syllable («archivás», «Conectá»), skipped after an «r» because the «tú» future ends there too
// («podrás», «usará»), and skipped for the real words in ENDING_WORDS («más», «está», «país»).
// «-é» and «-í» endings are not guessed: Jaina speaks in the first person («Revisé», «Elegí
// tres ideas»), so only the unambiguous forms of those are listed. A word followed by a hyphen
// is Portuguese («reconectá-la») and is left alone.

import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { parse } from '@babel/parser';

export type VoseoHit = { file: string; line: number; word: string; text: string };

export const VOSEO_FORMS = new Set([
  // present
  'tenés',
  'podés',
  'querés',
  'sabés',
  'hacés',
  'ponés',
  'decís',
  'venís',
  'preferís',
  'mirás',
  'comprás',
  'preparás',
  'generás',
  'registrás',
  'encontrás',
  'borrás',
  'cerrás',
  'sos',
  // imperatives
  'arrastrá',
  'mirá',
  'borrá',
  'prepará',
  'compará',
  'generá',
  'registrá',
  'cerrá',
  'declará',
  'encontrá',
  'comprá',
  'hacé',
  'poné',
  'tené',
  'volvé',
  'leé',
  'mové',
  'escogé',
  'resolvé',
  'respondé',
  'decí',
  'vení',
  'pedíselo',
  'pedile',
  // imperatives with a pronoun, which «tú» writes with an accent
  'fijate',
  'soltalo',
  'soltala',
  'pegalo',
  'pegala',
  'copialo',
  'copiala',
  'mandalo',
  'mandala',
  'mandame',
  'mandanos',
  'contanos',
  'contame',
  'avisanos',
  'avisame',
  'escribinos',
  'escribime',
  'decime',
  'decinos',
  'dejalo',
  'dejame',
  'probalo',
  'revisalo',
  'aplicalo',
  'aprobalo',
  'ejecutalo',
  'elegilo',
  'subilo',
  'abrilo',
  'guardalo',
  'borralo',
  'miralo',
  'ponelo',
  'hacelo',
  'sacalo',
  'tocalo',
  'usalo',
  'cargalo',
  'arrastralo',
  'vos',
]);

export const ENDING_WORDS = new Set([
  'más',
  'además',
  'jamás',
  'atrás',
  'detrás',
  'demás',
  'estás',
  'compás',
  'gás',
  'inglés',
  'francés',
  'portugués',
  'japonés',
  'holandés',
  'escocés',
  'danés',
  'irlandés',
  'finlandés',
  'interés',
  'después',
  'través',
  'através',
  'revés',
  'cortés',
  'estrés',
  'marqués',
  'estés',
  'país',
  'está',
  'acá',
  'allá',
  'quizá',
  'mamá',
  'papá',
  'sofá',
  'ojalá',
  'panamá',
  'canadá',
  'bogotá',
  'goiás',
  'amapá',
]);

const WORD = /\p{L}+(?!-)/gu;
const PRESENT = /[^r](?:ás|és|ís)$/u;
const IMPERATIVE = /[^r]á$/u;

function voseoWord(word: string): boolean {
  const lower = word.toLowerCase();
  if (VOSEO_FORMS.has(lower)) return lower !== 'vos' || word === 'vos' || word === 'Vos';
  if (lower.length < 4 || ENDING_WORDS.has(lower)) return false;
  return PRESENT.test(lower) || IMPERATIVE.test(lower);
}

/** The voseo words in one piece of copy. */
export function voseoIn(text: string): string[] {
  const found: string[] = [];
  for (const match of text.matchAll(WORD)) {
    const next = text[(match.index ?? 0) + match[0].length];
    if (next === '-') continue;
    if (voseoWord(match[0])) found.push(match[0]);
  }
  return found;
}

type Node = { type: string; loc?: { start: { line: number } }; [key: string]: unknown };

function walk(node: Node, visit: (node: Node) => void): void {
  visit(node);
  for (const [key, value] of Object.entries(node)) {
    if (key === 'loc' || key === 'leadingComments' || key === 'trailingComments') continue;
    for (const child of Array.isArray(value) ? value : [value])
      if (typeof (child as Node | null)?.type === 'string') walk(child as Node, visit);
  }
}

/** Voseo in a source file's strings: literals, template text and JSX text, never comments. */
export function voseoInSource(source: string, file: string): VoseoHit[] {
  if (!/[áéí]|(?:lo|la|me|nos|te)\b|\bvos\b/u.test(source)) return [];
  const program = parse(source, {
    sourceType: 'module',
    plugins: file.endsWith('.tsx') ? ['typescript', 'jsx'] : ['typescript'],
    errorRecovery: true,
  }).program as unknown as Node;
  const hits: VoseoHit[] = [];
  walk(program, (node) => {
    const text =
      node.type === 'StringLiteral' || node.type === 'JSXText'
        ? (node.value as string)
        : node.type === 'TemplateElement'
          ? ((node.value as { cooked?: string | null }).cooked ?? '')
          : null;
    if (!text) return;
    for (const word of voseoIn(text))
      hits.push({ file, line: node.loc?.start.line ?? 0, word, text: text.trim().slice(0, 120) });
  });
  return hits;
}

/** Voseo in a Spanish catalog: every string value, keyed by its JSON path. */
export function voseoInCatalog(json: string, file: string): VoseoHit[] {
  const hits: VoseoHit[] = [];
  const lines = json.split('\n');
  const visit = (value: unknown, key: string) => {
    if (typeof value === 'string') {
      for (const word of voseoIn(value)) {
        const line = lines.findIndex((text) => text.includes(JSON.stringify(value).slice(1, -1)));
        hits.push({ file, line: line + 1, word, text: `${key}: ${value.slice(0, 100)}` });
      }
    } else if (value && typeof value === 'object')
      for (const [inner, child] of Object.entries(value))
        visit(child, key ? `${key}.${inner}` : inner);
  };
  visit(JSON.parse(json), '');
  return hits;
}

const SKIPPED_DIRS = new Set(['node_modules', '__tests__', '__fixtures__', '(dev)', 'dev-preview']);
const SKIPPED_FILE = /\.(test|spec|stories|bench|d|dev|guard)\.tsx?$|\.testing\.tsx?$/;

function sourceFiles(dir: string, out: string[]): string[] {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.isDirectory()) {
      if (!SKIPPED_DIRS.has(entry.name)) sourceFiles(path.join(dir, entry.name), out);
    } else if (/\.tsx?$/.test(entry.name) && !SKIPPED_FILE.test(entry.name))
      out.push(path.join(dir, entry.name));
  }
  return out;
}

/** Every voseo hit in the Frontend: each messages/<namespace>/es.json and the strings under src. */
export function voseoHits(frontendRoot: string): VoseoHit[] {
  const hits: VoseoHit[] = [];
  const messages = path.join(frontendRoot, 'messages');
  for (const entry of readdirSync(messages, { withFileTypes: true })) {
    const file = path.join(messages, entry.name, 'es.json');
    if (!entry.isDirectory()) continue;
    let json: string;
    try {
      json = readFileSync(file, 'utf8');
    } catch {
      continue;
    }
    hits.push(...voseoInCatalog(json, path.relative(frontendRoot, file)));
  }
  for (const file of sourceFiles(path.join(frontendRoot, 'src'), []))
    hits.push(...voseoInSource(readFileSync(file, 'utf8'), path.relative(frontendRoot, file)));
  return hits;
}
