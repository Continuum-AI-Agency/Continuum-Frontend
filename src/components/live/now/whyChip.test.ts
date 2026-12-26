// The "why" chip is one short line, like the demo's ("Lo pediste ayer en Claude"). Modules stored
// before the Backend shortened it still carry the tool name and the card's own question.

import { describe, expect, it } from 'bun:test';
import { whyChip } from './LiveModuleFrame';

describe('whyChip', () => {
  it('keeps only where a stored emission came from, without tool names or the question', () => {
    expect(
      whyChip('Jaina leyó get_top_adsets en este turno: ¿Qué conjuntos aguantan más presupuesto?'),
    ).toBe('Por tu conversación con Jaina');
    expect(
      whyChip(
        'Claude leyó paid_manage · hierarchy en este turno: ¿La estructura de la cuenta ayuda o estorba? — 4 campañas',
      ),
    ).toBe('Por tu conversación con Claude');
    // The Organic agent is Jaina now: a reason stored under its name reads as hers.
    expect(
      whyChip('The Organic agent read analytics_query · account this turn: How is it going?'),
    ).toBe('From your conversation with Jaina');
    expect(whyChip('El agente orgánico leyó analytics_query en este turno: ¿Qué publico?')).toBe(
      'Por tu conversación con Jaina',
    );
  });

  it('leaves a reason someone wrote by hand as it is', () => {
    expect(whyChip('Porque ayer preguntaste por Meta')).toBe('Porque ayer preguntaste por Meta');
    expect(whyChip('Por tu conversación con Claude')).toBe('Por tu conversación con Claude');
  });
});
