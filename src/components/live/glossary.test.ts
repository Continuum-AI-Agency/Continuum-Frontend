// Live's Spanish says its product words one way (finding surfaces-16): the glossary below comes
// from the checked-in Live copy and messages (messages/dashboard/es.json live_*): a canvas is a
// "lienzo", a share link an "enlace", an ad set a "conjunto de anuncios", Meta's Ad Library the
// "Biblioteca de anuncios", the hook rate the "tasa de gancho", and the Planner keeps its product
// name, capitalized. A Spanish string in a Live copy file that uses the English term fails here.

import { describe, expect, it } from 'bun:test';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';

const ROOT = import.meta.dir;

/** English terms a Spanish Live string must not use, and the word it uses instead. */
const GLOSSARY: ReadonlyArray<readonly [RegExp, string]> = [
  [/\bcanvas\b/i, 'lienzo'],
  [/\blinks?\b/i, 'enlace'],
  [/\bad sets?\b/i, 'conjunto de anuncios'],
  [/\bAd Library\b/i, 'Biblioteca de anuncios'],
  [/\bhook rate\b/i, 'tasa de gancho'],
  [/\bplanner\b/, 'Planner (product name, capitalized)'],
];

/** A string literal that reads as Spanish. */
const SPANISH = /[áéíóúñ¿¡]|\b(el|la|los|las|del|este|esta|una?|para|con|por|sin|todavía|aquí)\b/i;

function copyFiles(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) copyFiles(path, out);
    else if (name === 'copy.ts') out.push(path);
  }
  return out;
}

describe('Live’s Spanish product words (surfaces-16)', () => {
  it('no Spanish string in a Live copy file uses an English product term', () => {
    const found: string[] = [];
    for (const path of copyFiles(ROOT)) {
      const text = readFileSync(path, 'utf8');
      for (const match of text.matchAll(/'((?:[^'\\\n]|\\.)*)'|`([^`]*)`/g)) {
        // A template's slots are code (`${canvas ? … : …}`), not words.
        const literal = (match[1] ?? match[2] ?? '').replace(/\$\{[^}]*\}/g, ' ');
        if (!SPANISH.test(literal)) continue;
        for (const [term, instead] of GLOSSARY)
          if (term.test(literal))
            found.push(`${relative(ROOT, path)}: "${literal.slice(0, 80)}" → ${instead}`);
      }
    }
    expect(found).toEqual([]);
  });
});
