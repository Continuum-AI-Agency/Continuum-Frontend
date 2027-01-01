import { describe, expect, it } from 'bun:test';
import path from 'node:path';
import { voseoHits, voseoIn, voseoInCatalog, voseoInSource } from './voseo.guard';

// Spanish product copy says «tú», never «vos» (owner rule; es-MX). New voseo in
// messages/<namespace>/es.json or in a string under src fails here.

// Voseo left in files another open change owns, by count: the count may only fall.
const KNOWN: Record<string, number> = {
  // FE #306 (optimizer-ejecutar) and FE #310 (repropose) change this copy.
  'src/components/live/execute/copy.ts': 4,
};

describe('voseoIn', () => {
  it('flags voseo imperatives, present forms and pronoun imperatives', () => {
    expect(voseoIn('Arrastrá acá un post y recibila')).toEqual(['Arrastrá']);
    expect(voseoIn('Probá de nuevo. Conectá Meta Ads.')).toEqual(['Probá', 'Conectá']);
    expect(voseoIn('Lo que archivás no se borra: podés abrirlo')).toEqual(['archivás', 'podés']);
    expect(voseoIn('¿Qué margen tenés? ¿Querés más?')).toEqual(['tenés', 'Querés']);
    expect(voseoIn('Soltalo para leerlo, o pegalo abajo. Fijate y avisame.')).toEqual([
      'Soltalo',
      'pegalo',
      'Fijate',
      'avisame',
    ]);
    expect(voseoIn('Aprobado por vos')).toEqual(['vos']);
  });

  it('passes the «tú» forms, the future and Jaina speaking in the first person', () => {
    expect(voseoIn('Arrastra aquí un post y recibe la versión de tu marca.')).toEqual([]);
    expect(voseoIn('Prueba de nuevo. Conecta Meta Ads. Suéltalo o pégalo. Avísame.')).toEqual([]);
    expect(voseoIn('Lo que archivas no se borra: puedes abrirlo cuando quieras.')).toEqual([]);
    expect(
      voseoIn('Podrás verlo después; la campaña se publicará y usará más presupuesto.'),
    ).toEqual([]);
    expect(voseoIn('Revisé tus campañas y elegí tres ideas. Se lo pedí al agente.')).toEqual([]);
    expect(voseoIn('Ya está: el país, además, va atrás. Cuando estés listo.')).toEqual([]);
  });

  it('leaves Portuguese hyphenated pronouns alone', () => {
    expect(voseoIn('Ela pode reconectá-la, ou você pode conectar o seu.')).toEqual([]);
  });
});

describe('voseoInSource', () => {
  it('reads string literals, template text and JSX text, never comments', () => {
    const source = [
      '// «Probá de nuevo» was the old copy.',
      "const a = 'Probá de nuevo';",
      'const b = `Para ${name} · copiá el mensaje`;',
      'const c = <p>Arrastrá la pieza</p>;',
    ].join('\n');
    expect(voseoInSource(source, 'x.tsx').map((hit) => [hit.line, hit.word])).toEqual([
      [2, 'Probá'],
      [3, 'copiá'],
      [4, 'Arrastrá'],
    ]);
  });
});

describe('voseoInCatalog', () => {
  it('reads every string value with its key', () => {
    const json = JSON.stringify(
      { a: { b: 'Empezá con un caso de uso', c: 'Empieza aquí' } },
      null,
      2,
    );
    expect(voseoInCatalog(json, 'es.json')).toEqual([
      { file: 'es.json', line: 3, word: 'Empezá', text: 'a.b: Empezá con un caso de uso' },
    ]);
  });
});

describe('Spanish copy speaks «tú»', () => {
  it('has no voseo in messages/<namespace>/es.json or the strings under src', () => {
    const perFile = new Map<string, number>();
    const hits = voseoHits(path.resolve(import.meta.dir, '../..'));
    for (const hit of hits) perFile.set(hit.file, (perFile.get(hit.file) ?? 0) + 1);
    const over = hits.filter((hit) => (perFile.get(hit.file) ?? 0) > (KNOWN[hit.file] ?? 0));
    expect(over.map((hit) => `${hit.file}:${hit.line} «${hit.word}» ${hit.text}`)).toEqual([]);
  }, 60_000);
});
