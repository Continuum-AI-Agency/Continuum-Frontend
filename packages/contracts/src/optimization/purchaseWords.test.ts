import { afterEach, describe, expect, it } from 'bun:test';
import { metaBranchesSingleSentence, metaHeadroomEmptySentence } from './boardCopy/metaViewsCopy';
import { purchaseWordsFromFacts, purchaseWordsOf, setPurchaseCopyWords } from './purchaseWords';

afterEach(() => setPurchaseCopyWords(null));

describe('purchaseWordsOf', () => {
  it('reads the plural a person types, its singular and its article', () => {
    expect(purchaseWordsOf('tours programados.')).toEqual({
      many: 'Tours programados',
      one: 'tour programado',
      the: 'los',
    });
    expect(purchaseWordsOf('Citas agendadas')).toEqual({
      many: 'Citas agendadas',
      one: 'cita agendada',
      the: 'las',
    });
    expect(purchaseWordsOf('Inscripciones')?.one).toBe('inscripción');
    expect(purchaseWordsOf(' ')).toBeNull();
  });
});

describe('purchaseWordsFromFacts', () => {
  const fact = (text: string, createdAt: string, archived = false) => ({
    text,
    createdAt,
    archived,
    questionKey: 'meta_purchase_name',
  });
  it('takes the newest answer that still stands', () => {
    const words = purchaseWordsFromFacts([
      fact('En Meta, una compra es: Visitas.', '2026-01-01'),
      fact('En Meta, una compra es: Tours programados.', '2026-02-01'),
      fact('En Meta, una compra es: Pedidos.', '2026-03-01', true),
    ]);
    expect(words?.many).toBe('Tours programados');
    expect(purchaseWordsFromFacts([])).toBeNull();
  });
});

describe('the board sentences', () => {
  const single = () =>
    metaBranchesSingleSentence('purchases', { label: 'Norte', cost: '$10', resultShare: '13%' }, null);
  it('say the brand’s word while its page is mounted, and the platform’s after', () => {
    expect(single()).toBe('Norte trae el 13% de las compras, a $10.');
    setPurchaseCopyWords(purchaseWordsOf('Tours programados'));
    expect(single()).toBe('Norte trae el 13% de los tours programados, a $10.');
    expect(metaHeadroomEmptySentence('purchases')).toBe('Sin tours programados que ubicar en 30 días.');
    expect(metaHeadroomEmptySentence('leads')).toBe('Sin leads que ubicar en 30 días.');
  });
});
