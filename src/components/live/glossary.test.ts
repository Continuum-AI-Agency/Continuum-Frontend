// Live's Spanish says its product words one way (finding surfaces-16): the glossary below comes
// from the checked-in Live copy and messages (messages/dashboard/es.json live_*): a canvas is a
// "lienzo", a share link an "enlace", an ad set a "conjunto de anuncios", Meta's Ad Library the
// "Biblioteca de anuncios", the hook rate the "tasa de gancho", and the Planner keeps its product
// name, capitalized. «Canvas», capitalized, is a product name too (owner Q4 a, 2027-01-01: the
// creative engine's Canvas stays as it is named); a lowercase "canvas" in a sentence is a
// "lienzo". The Optimizer is the "Optimizador" in Spanish, as the menu names it (i18n sweep,
// 2027-01-01). A Spanish string in a Live copy file that uses the English term fails here.

import { describe, expect, it } from 'bun:test';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';

const ROOT = import.meta.dir;

/** English terms a Spanish Live string must not use, and the word it uses instead. */
const GLOSSARY: ReadonlyArray<readonly [RegExp, string]> = [
  [/\bcanvas\b/, 'lienzo («Canvas», capitalized, is the product name)'],
  [/\blinks?\b/i, 'enlace'],
  [/\bad sets?\b/i, 'conjunto de anuncios'],
  [/\bAd Library\b/i, 'Biblioteca de anuncios'],
  [/\bhook rate\b/i, 'tasa de gancho'],
  [/\bplanner\b/, 'Planner (product name, capitalized)'],
  [/\bOptimizer\b/, 'Optimizador'],
];

/** A string literal that reads as Spanish. */
const SPANISH = /[áéíóúñ¿¡]|\b(el|la|los|las|del|este|esta|una?|para|con|por|sin|todavía|aquí)\b/i;

function copyFiles(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) copyFiles(path, out);
    // copy.ts and its siblings (errorCopy.ts, actionCopy.ts, cardCopy.ts, navCopy.ts…).
    else if (/(^c|C)opy\.ts$/.test(name)) out.push(path);
  }
  return out;
}

/** The English terms a Spanish literal uses, each with the word it uses instead. */
function englishTermsIn(literal: string): string[] {
  if (!SPANISH.test(literal)) return [];
  return GLOSSARY.filter(([term]) => term.test(literal)).map(([, instead]) => instead);
}

describe('Live’s Spanish product words (surfaces-16)', () => {
  it('«Canvas» is a product name and stays; a lowercase "canvas" is a "lienzo" (Q4 a)', () => {
    expect(englishTermsIn('Aprobando en el Canvas…')).toEqual([]);
    expect(englishTermsIn('Esta marca ya tiene 10 espacios de Canvas.')).toEqual([]);
    expect(englishTermsIn('Abre el canvas de la marca.')).toEqual([
      'lienzo («Canvas», capitalized, is the product name)',
    ]);
  });

  it('the Optimizer is the «Optimizador» in a Spanish sentence; English keeps its name', () => {
    expect(englishTermsIn('Cambios pendientes del Optimizer.')).toEqual(['Optimizador']);
    expect(englishTermsIn('Cambios pendientes del Optimizador.')).toEqual([]);
    expect(englishTermsIn("The Optimizer's pending recommendations.")).toEqual([]);
  });

  it('no Spanish string in a Live copy file uses an English product term', () => {
    const found: string[] = [];
    for (const path of copyFiles(ROOT)) {
      const text = readFileSync(path, 'utf8');
      for (const match of text.matchAll(/'((?:[^'\\\n]|\\.)*)'|`([^`]*)`/g)) {
        // A template's slots are code (`${canvas ? … : …}`), not words.
        const literal = (match[1] ?? match[2] ?? '').replace(/\$\{[^}]*\}/g, ' ');
        for (const instead of englishTermsIn(literal))
          found.push(`${relative(ROOT, path)}: "${literal.slice(0, 80)}" → ${instead}`);
      }
    }
    expect(found).toEqual([]);
  });
});
