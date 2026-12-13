/**
 * live:i18n:check — the Live dashboard's English and Spanish messages say the same things.
 *
 *   cd Continuum-Frontend && bun run live:i18n:check
 *
 * Compares messages/dashboard/en.json with es.json (every key), plus every `live_*` key in the other
 * message namespaces (messages/<namespace>/{en,es}.json), and reports:
 *   missing      a key one language has and the other does not
 *   empty        a value that is blank (or not a string)
 *   placeholders ICU arguments ({name}, {count, plural, …}) or rich-text tags (<b>…</b>) that
 *                differ between the languages, including the argument's type (plural vs select)
 *   invalid      a message whose ICU syntax does not parse (unbalanced braces)
 * Exit 1 when anything is found, with a short report; exit 0 with a one-line summary otherwise.
 * pt-BR is out of scope (Live speaks en/es only, lib/live/liveLocale.ts).
 */

import { existsSync, readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';

const FRONTEND = path.resolve(import.meta.dir, '..');
const MESSAGES = path.join(FRONTEND, 'messages');
const LOCALES = ['en', 'es'] as const;
type Locale = (typeof LOCALES)[number];

export type Problem = {
  kind: 'missing' | 'empty' | 'placeholders' | 'invalid';
  file: string;
  key: string;
  detail: string;
};

type Catalog = Map<string, unknown>;

function flatten(value: unknown, prefix: string, out: Catalog): Catalog {
  if (value && typeof value === 'object' && !Array.isArray(value)) {
    for (const [key, child] of Object.entries(value)) {
      flatten(child, prefix ? `${prefix}.${key}` : key, out);
    }
  } else {
    out.set(prefix, value);
  }
  return out;
}

function readCatalog(namespace: string, locale: Locale): Catalog | null {
  const file = path.join(MESSAGES, namespace, `${locale}.json`);
  if (!existsSync(file)) return null;
  return flatten(JSON.parse(readFileSync(file, 'utf8')), '', new Map());
}

/**
 * The ICU arguments of a message as `name:type` (type `none` for a plain `{name}`), plus its
 * rich-text tags as `<tag>`, sorted. Plural/select option bodies are parsed for nested arguments.
 * Apostrophe quoting follows ICU: `''` is a literal apostrophe, `'{…}'` quotes syntax.
 */
export function icuSignature(message: string): string[] {
  const found = new Set<string>();
  let index = 0;

  const fail = (why: string): never => {
    throw new Error(`${why} at ${index}`);
  };

  function skipQuoted(): boolean {
    if (message[index] !== "'") return false;
    if (message[index + 1] === "'") {
      index += 2;
      return true;
    }
    const next = message[index + 1];
    if (next === '{' || next === '}' || next === '#' || next === '<') {
      const close = message.indexOf("'", index + 1);
      index = close === -1 ? message.length : close + 1;
      return true;
    }
    return false;
  }

  function readWord(): string {
    while (/\s/.test(message[index] ?? '')) index += 1;
    const start = index;
    while (index < message.length && !/[\s,{}]/.test(message[index] as string)) index += 1;
    return message.slice(start, index);
  }

  function parseText(depth: number): void {
    while (index < message.length) {
      if (skipQuoted()) continue;
      const char = message[index];
      if (char === '{') {
        index += 1;
        parseArgument();
        continue;
      }
      if (char === '}') {
        if (depth === 0) fail('unbalanced }');
        return;
      }
      if (char === '<') {
        const tag = /^<\/?([A-Za-z][\w-]*)\s*\/?>/.exec(message.slice(index));
        if (tag) {
          found.add(`<${tag[1]}>`);
          index += tag[0].length;
          continue;
        }
      }
      index += 1;
    }
    if (depth > 0) fail('unclosed {');
  }

  function parseArgument(): void {
    const name = readWord();
    if (!name) fail('empty argument');
    while (/\s/.test(message[index] ?? '')) index += 1;
    if (message[index] === '}') {
      found.add(`${name}:none`);
      index += 1;
      return;
    }
    if (message[index] !== ',') fail(`bad argument ${name}`);
    index += 1;
    const type = readWord();
    found.add(`${name}:${type}`);
    while (/\s/.test(message[index] ?? '')) index += 1;
    if (message[index] === '}') {
      index += 1;
      return;
    }
    if (message[index] !== ',') fail(`bad ${type} argument ${name}`);
    index += 1;
    if (type === 'plural' || type === 'select' || type === 'selectordinal') {
      for (;;) {
        while (/\s/.test(message[index] ?? '')) index += 1;
        if (message[index] === '}') {
          index += 1;
          return;
        }
        if (index >= message.length) fail(`unclosed ${type} ${name}`);
        const selector = readWord();
        if (!selector) fail(`empty selector in ${name}`);
        while (/\s/.test(message[index] ?? '')) index += 1;
        if (message[index] !== '{') fail(`option ${selector} of ${name} has no body`);
        index += 1;
        parseText(1);
        if (message[index] !== '}') fail(`unclosed option ${selector} of ${name}`);
        index += 1;
      }
    }
    // A style argument ({n, number, ::percent}): skip to its closing brace.
    let depth = 1;
    while (index < message.length && depth > 0) {
      if (message[index] === '{') depth += 1;
      if (message[index] === '}') depth -= 1;
      index += 1;
    }
    if (depth > 0) fail(`unclosed ${type} ${name}`);
  }

  parseText(0);
  return [...found].sort();
}

function signatureOf(message: string): { ok: true; args: string[] } | { ok: false; error: string } {
  try {
    return { ok: true, args: icuSignature(message) };
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : String(error) };
  }
}

export function compareCatalogs(
  file: string,
  catalogs: Record<Locale, Catalog>,
  keep: (key: string) => boolean = () => true,
): Problem[] {
  const problems: Problem[] = [];
  const keys = new Set<string>();
  for (const locale of LOCALES)
    for (const key of catalogs[locale].keys()) if (keep(key)) keys.add(key);
  for (const key of [...keys].sort()) {
    const values = {} as Record<Locale, string>;
    let complete = true;
    for (const locale of LOCALES) {
      if (!catalogs[locale].has(key)) {
        problems.push({ kind: 'missing', file, key, detail: `missing in ${locale}` });
        complete = false;
        continue;
      }
      const value = catalogs[locale].get(key);
      if (typeof value !== 'string' || value.trim() === '') {
        problems.push({ kind: 'empty', file, key, detail: `empty in ${locale}` });
        complete = false;
        continue;
      }
      values[locale] = value;
    }
    if (!complete) continue;
    const signatures = LOCALES.map((locale) => ({
      locale,
      signature: signatureOf(values[locale]),
    }));
    for (const { locale, signature } of signatures) {
      if (!signature.ok)
        problems.push({ kind: 'invalid', file, key, detail: `${locale}: ${signature.error}` });
    }
    const [en, es] = signatures.map(({ signature }) => (signature.ok ? signature.args : null));
    if (en && es && en.join('|') !== es.join('|')) {
      problems.push({
        kind: 'placeholders',
        file,
        key,
        detail: `en {${en.join(', ')}} vs es {${es.join(', ')}}`,
      });
    }
  }
  return problems;
}

function main(): number {
  const problems: Problem[] = [];
  let checked = 0;
  const namespaces = readdirSync(MESSAGES, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
    .sort();
  for (const namespace of namespaces) {
    const en = readCatalog(namespace, 'en');
    const es = readCatalog(namespace, 'es');
    const isDashboard = namespace === 'dashboard';
    const keep = (key: string) =>
      isDashboard || key.split('.').some((part) => part.startsWith('live_'));
    if (!en || !es) {
      const present = en ?? es;
      if (present && [...present.keys()].some(keep)) {
        problems.push({
          kind: 'missing',
          file: `messages/${namespace}`,
          key: '*',
          detail: `no ${en ? 'es' : 'en'}.json`,
        });
      }
      continue;
    }
    const file = `messages/${namespace}/{en,es}.json`;
    checked += new Set([...en.keys(), ...es.keys()].filter(keep)).size;
    problems.push(...compareCatalogs(file, { en, es }, keep));
  }

  if (problems.length === 0) {
    console.log(
      `live:i18n:check ok — ${checked} keys compared (dashboard + live_* in every namespace), en/es agree.`,
    );
    return 0;
  }
  const byKind = new Map<string, number>();
  for (const problem of problems) byKind.set(problem.kind, (byKind.get(problem.kind) ?? 0) + 1);
  console.log(
    `live:i18n:check — ${problems.length} problems in ${checked} keys (${[...byKind]
      .map(([kind, n]) => `${kind} ${n}`)
      .join(', ')})`,
  );
  const SHOWN = 60;
  for (const problem of problems.slice(0, SHOWN)) {
    console.log(
      `  ${problem.kind.padEnd(12)} ${problem.file}  ${problem.key}  — ${problem.detail}`,
    );
  }
  if (problems.length > SHOWN) console.log(`  … and ${problems.length - SHOWN} more`);
  return 1;
}

if (import.meta.main) process.exit(main());
