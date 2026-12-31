import { describe, expect, it } from 'bun:test';
import { cardCopyFor } from './cardCopy';
import { executeCopyFor } from './copy';

// Product copy in Spanish says «tú» (es-MX), never «vos». The Ejecutar card and board said
// «Elegí responsable», «Pedíselo… aplicalo», «Probá de nuevo», «escribí… aprobalo» (fase1-prod,
// 2026-12-30), and the board said «Aprobado por vos». Every Spanish string these two copies hold,
// functions called with a sample, is read.

/** Voseo imperatives and present forms these copies used, plus the common ones around them. */
const VOSEO =
  /(?<!\p{L})(elegí|pedí(selo|le)?|aplicalo|aprobalo|ejecutalo|probá|escribí|cargá|volvé|revisá|tenés|podés|querés|mirá|tocá|abrí|usá|agregá|hacé|confirmá|esperá|intentá|asigná|fijate|acá|vos)(?!\p{L})/iu;

function stringsOf(value: unknown, path: string, out: Array<[string, string]>): void {
  if (typeof value === 'string') out.push([path, value]);
  else if (typeof value === 'function') {
    const args = Array.from({ length: value.length }, (_, i) => (i === 0 ? 'Ana' : 2));
    try {
      stringsOf(value(...args), `${path}()`, out);
    } catch {
      // A function that needs a richer argument is not copy text.
    }
  } else if (value && typeof value === 'object')
    for (const [key, inner] of Object.entries(value)) stringsOf(inner, `${path}.${key}`, out);
}

describe('Ejecutar speaks Spanish with «tú»', () => {
  for (const [name, copy] of [
    ['executeCopyFor(es)', executeCopyFor('es')],
    ['cardCopyFor(es)', cardCopyFor('es')],
  ] as const) {
    it(`${name} has no voseo`, () => {
      const strings: Array<[string, string]> = [];
      stringsOf(copy, name, strings);
      expect(strings.length).toBeGreaterThan(20);
      expect(strings.filter(([, text]) => VOSEO.test(text))).toEqual([]);
    });
  }
});

describe('«Proponer de nuevo» writes the old request', () => {
  it("starts with the task's title, without its full stop, and asks for today's values", () => {
    expect(executeCopyFor('es').reproposeRequest('Pausar el anuncio con CTR bajo.')).toBe(
      'Pausar el anuncio con CTR bajo. Propónmelo con los valores de hoy.',
    );
    expect(executeCopyFor('en').reproposeRequest('Raise the bid on the brand campaign')).toBe(
      "Raise the bid on the brand campaign. Propose it with today's values.",
    );
  });
});
