import { describe, expect, it } from 'bun:test';
import { measureFold, wordCount } from './answerFold';

describe('what a folded answer holds', () => {
  it('counts the titled parts of an answer with titles', () => {
    const full = [
      'Subió 18% porque el anuncio se cansó.',
      '',
      '## Qué pasó',
      'La frecuencia llegó a 4.6.',
      '',
      '## Por qué',
      'Los otros anuncios siguen igual.',
      '',
      '## Qué haría',
      'Pausarlo.',
    ].join('\n');
    expect(measureFold(full, 'Subió 18% porque el anuncio se cansó.').parts).toBe(3);
  });

  it('counts the paragraphs past the first in an answer without titles', () => {
    const full = ['Uno dos.', '', 'Tres cuatro.', '', 'Cinco seis.'].join('\n');
    expect(measureFold(full, 'Uno dos.').parts).toBe(2);
  });

  it('never says less than one part and five seconds', () => {
    expect(measureFold('Una frase.', 'Una frase.')).toEqual({ parts: 1, seconds: 5 });
  });

  it('times the hidden words at an easy reading pace, in steps of five seconds', () => {
    const summary = 'Resumen corto.';
    // 200 words a minute: 120 hidden words take 36 s, shown as 40 s.
    const hidden = Array.from({ length: 120 }, (_, i) => `palabra${i}`).join(' ');
    expect(measureFold(`${summary}\n\n${hidden}`, summary).seconds).toBe(40);
  });

  it('counts words, not markdown marks or figures alone', () => {
    expect(wordCount('## Qué pasó — **4.6** y $168 · +18%')).toBe(6);
    expect(wordCount('— · |')).toBe(0);
  });
});
