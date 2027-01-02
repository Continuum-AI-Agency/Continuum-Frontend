import { describe, expect, test } from 'bun:test';
import { billingPaymentRequiredOf } from '@continuum/contracts';
import { createTranslator } from 'next-intl';
import es from '../../../messages/common/es.json';
import { BillingApiRequestError, promoErrorMessage } from './billingApi';
import { paymentRequiredToast } from './paymentRequired';

// A billing refusal raised outside React (the http layer) used to toast in English on every
// locale: the title, the Backend's sentence and the button. With the screen's translator it
// speaks Spanish.
const t = createTranslator({ locale: 'es', messages: { common: es }, namespace: 'common' });

const paidMedia = billingPaymentRequiredOf({
  error: 'product_required',
  product: 'paid_media',
  planCode: 'paid_media',
  brandId: '00000000-0000-4000-8000-0000000c1e41',
});
const exhausted = billingPaymentRequiredOf({
  error: 'credits_exhausted',
  product: 'studio',
  planCode: 'organic_studio',
});
const unsold = billingPaymentRequiredOf({
  error: 'product_required',
  product: 'mcp',
  planCode: null,
});

describe('paymentRequiredToast in Spanish', () => {
  test('a product the plan lacks names it and the plan that adds it', () => {
    const toast = paymentRequiredToast(paidMedia, () => {}, undefined, t);
    expect(toast.title).toBe('Canales Pagos no está en tu plan');
    expect(toast.description).toBe(
      'El plan de esta marca no incluye Canales Pagos. Agrega el plan Performance Plus para usarlo.',
    );
    expect(toast.action?.label).toBe('Mejorar plan');
    expect(`${toast.title} ${toast.description}`).not.toContain("isn't on your plan");
  });

  test('spent Canvas credits offer a pack in Spanish', () => {
    const toast = paymentRequiredToast(exhausted, () => {}, undefined, t);
    expect(toast.title).toBe('Sin créditos de Canvas');
    expect(toast.description).not.toBe(exhausted.message);
    expect(toast.action?.label).toBe('Comprar créditos');
  });

  test('a product no plan sells says who to ask, with no button', () => {
    const toast = paymentRequiredToast(unsold, () => {}, undefined, t);
    expect(toast.title).toBe('Conexiones MCP no está en tu plan');
    expect(toast.description).toBe(
      'El plan de esta marca no incluye Conexiones MCP. Contáctanos para agregarlo.',
    );
    expect(toast.action).toBeUndefined();
  });
});

describe('promoErrorMessage in Spanish', () => {
  const refused = (status: number, code: string) => new BillingApiRequestError(status, code, code);

  test('each refusal reads in Spanish', () => {
    const say = (error: unknown) => promoErrorMessage(error, (key) => t(key));
    expect(say(refused(404, 'promo_code_not_found'))).toBe(
      'Ese código no es válido para esta marca.',
    );
    expect(say(refused(409, 'promo_code_used'))).toBe('Este código ya se usó.');
    expect(say(refused(400, 'invalid_request'))).toBe('Escribe un código promocional.');
    expect(say(new Error('network'))).toBe('No se pudo verificar ese código. Inténtalo de nuevo.');
  });
});
