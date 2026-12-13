// Live paints only with tokens: the --live-* variables (tokens.generated.css, from
// @continuum/contracts live/tokens.ts) and the app's semantic classes (text-success-ink,
// text-destructive-ink, text-warning, bg-primary, text-muted-foreground…). A hard-coded hex colour
// or a Tailwind palette class (text-gray-500, bg-slate-100, text-emerald-700 dark:…) is a colour
// the token source cannot see, so it drifts between light and dark and between web and Claude.
//
// KNOWN_OFFENDERS is a ratchet: files being redesigned elsewhere, with their count today. A count
// may only shrink; a file not listed must have none.
import { describe, expect, it } from 'bun:test';
import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';

const ROOT = import.meta.dir;

const HEX = /#[0-9a-fA-F]{3,8}\b/g;
const PALETTE_CLASS =
  /\b(?:text|bg|border|fill|stroke|ring|from|to|via|outline|decoration|divide|accent|caret|shadow|placeholder)-(?:slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose)-\d{2,3}\b/g;

/** Generated from the token source; the generated region of a module is cut before scanning. */
const GENERATED_FILES = new Set(['tokens.generated.css']);
const GENERATED_REGION =
  /\/\* @generated live-series:start \*\/[\s\S]*?\/\* @generated live-series:end \*\//g;

const KNOWN_OFFENDERS: Readonly<Record<string, number>> = {
  'archetypes/primitives.tsx': 9,
  'archetypes/renderers/Alert.tsx': 8,
  'archetypes/renderers/Comparison.tsx': 4,
  'archetypes/renderers/EventMarks.tsx': 2,
  'archetypes/renderers/Funnel.tsx': 2,
  'archetypes/renderers/Questionnaire.tsx': 4,
  'forms/families/creative.tsx': 4,
  'forms/motion.tsx': 1,
  'forms/svg.tsx': 1,
};

function sourceFiles(dir: string): string[] {
  const out: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name !== '__fixtures__' && entry.name !== 'node_modules')
        out.push(...sourceFiles(path));
    } else if (/\.(tsx?|css)$/.test(entry.name) && !/\.test\.tsx?$/.test(entry.name)) {
      out.push(path);
    }
  }
  return out;
}

/** Every hard-coded colour in one source, as `line: match`. */
function colourOffences(source: string): string[] {
  const cleaned = source.replace(GENERATED_REGION, (region) => region.replace(/[^\n]/g, ' '));
  const found: string[] = [];
  cleaned.split('\n').forEach((line, index) => {
    for (const match of [...line.matchAll(HEX), ...line.matchAll(PALETTE_CLASS)]) {
      found.push(`${index + 1}: ${match[0]}`);
    }
  });
  return found;
}

describe('colourOffences', () => {
  it('finds hex colours and palette classes, dark variants included', () => {
    expect(
      colourOffences('const a = \'#2a78d6\';\n<p className="text-gray-500 dark:text-slate-100" />'),
    ).toEqual(['1: #2a78d6', '2: text-gray-500', '2: text-slate-100']);
    expect(colourOffences('<div className="bg-slate-100 border-sky-500/30" />')).toEqual([
      '1: bg-slate-100',
      '1: border-sky-500',
    ]);
  });

  it('allows tokens and semantic classes', () => {
    expect(
      colourOffences(
        '<p className="text-success-ink text-destructive-ink text-warning bg-primary/30 text-muted-foreground" style={{ color: "var(--live-series-1)" }} />',
      ),
    ).toEqual([]);
  });

  it('skips the generated token region', () => {
    const css =
      '/* @generated live-series:start */\n.palette { --live-series-1: #2a78d6; }\n/* @generated live-series:end */\n.x { color: #fff; }';
    expect(colourOffences(css)).toEqual(['4: #fff']);
  });
});

describe('Live paints only with tokens', () => {
  const offenders = new Map<string, string[]>();
  for (const file of sourceFiles(ROOT)) {
    const rel = relative(ROOT, file);
    if (GENERATED_FILES.has(rel)) continue;
    const found = colourOffences(readFileSync(file, 'utf8'));
    if (found.length > 0) offenders.set(rel, found);
  }

  it('no file outside the known list hard-codes a colour', () => {
    const unexpected = [...offenders].filter(([rel]) => !(rel in KNOWN_OFFENDERS));
    expect(unexpected).toEqual([]);
  });

  it('known offenders only shrink', () => {
    const grown = Object.entries(KNOWN_OFFENDERS)
      .map(([rel, allowed]) => [rel, offenders.get(rel)?.length ?? 0, allowed] as const)
      .filter(([, count, allowed]) => count > allowed);
    expect(grown).toEqual([]);
  });
});
