// A brand's name for its Meta purchase reaches translated copy and the board's own sentences, and
// leaves with the page.

import { afterEach, describe, expect, it } from 'bun:test';
import { metaHeadroomEmptySentence, purchaseWordsOf } from '@continuum/contracts';
import { cleanup, render } from '@testing-library/react';
import { NextIntlClientProvider, useTranslations } from 'next-intl';
import es from '../../../../messages/scale/es.json';
import { PurchaseWordsScope } from './PurchaseWordsProvider';

function Lines() {
  const t = useTranslations('scale');
  return (
    <>
      <p>{t('optimizer_metricPurchases')}</p>
      <p>{t('optimizer_metricCPA')}</p>
      <p>{metaHeadroomEmptySentence('purchases')}</p>
    </>
  );
}

const page = (words: ReturnType<typeof purchaseWordsOf>) => (
  <NextIntlClientProvider locale="es" messages={{ scale: es }} timeZone="UTC">
    <PurchaseWordsScope words={words}>
      <Lines />
    </PurchaseWordsScope>
  </NextIntlClientProvider>
);

afterEach(cleanup);

describe('PurchaseWordsScope', () => {
  it('names the result once the words arrive, and gives the platform’s back on leaving', () => {
    const view = render(page(null));
    expect(view.container.textContent).toContain('Compras');

    view.rerender(page(purchaseWordsOf('Citas agendadas')));
    expect(view.container.textContent).toContain('Citas agendadas');
    expect(view.container.textContent).toContain('Costo por cita agendada');
    expect(view.container.textContent).toContain('Sin citas agendadas que ubicar');
    expect(view.container.textContent).not.toMatch(/compra/i);

    view.unmount();
    expect(metaHeadroomEmptySentence('purchases')).toBe('Sin compras que ubicar en 30 días.');
  });
});
