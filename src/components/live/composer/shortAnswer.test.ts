import { describe, expect, it } from 'bun:test';
import { shortAnswer } from './shortAnswer';

describe('shortAnswer', () => {
  it('keeps the first two sentences of the opening paragraph', () => {
    const text =
      'Tu costo por tour programado bajó 43% esta semana, a $281 MXN. La campaña NORTE explica casi todo. El resto se mantuvo.\n\nDetalle largo que no va.';
    expect(shortAnswer(text)).toBe(
      'Tu costo por tour programado bajó 43% esta semana, a $281 MXN. La campaña NORTE explica casi todo.',
    );
  });

  it('skips headings and a label alone on its line, and keeps decimals whole', () => {
    expect(
      shortAnswer('## Resumen\n\n**Hallazgo**\n\nEl CPA subió 1.5 veces. Fue por Reels. Más.'),
    ).toBe('El CPA subió 1.5 veces. Fue por Reels.');
  });

  it('keeps a closing question to the person', () => {
    expect(
      shortAnswer(
        'Quité dos módulos. Dejé el resto.\n\nOtra cosa.\n\n¿Quieres que fije el de gasto?',
      ),
    ).toBe('Quité dos módulos. Dejé el resto.\n\n¿Quieres que fije el de gasto?');
  });
});
