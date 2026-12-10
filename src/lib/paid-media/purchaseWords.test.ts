import { describe, expect, it } from 'bun:test';
import { purchaseWordsOf } from '@continuum/contracts';
import { createTranslator } from 'next-intl';
import en from '../../../messages/scale/en.json';
import es from '../../../messages/scale/es.json';
import { messagesWithPurchaseWords, renamePurchases } from './purchaseWords';

const words = purchaseWordsOf('Tours programados');
if (!words) throw new Error('no words');

const catalogs = { es, en } as const;
const scaleOf = (locale: 'es' | 'en') =>
  messagesWithPurchaseWords({ scale: catalogs[locale] } as never, words).scale as Record<string, string>;

describe('messagesWithPurchaseWords', () => {
  it('names a counted purchase in the brand’s words, with its plural and its capital', () => {
    const t = createTranslator({ locale: 'es', messages: { scale: scaleOf('es') } as never, namespace: 'scale' as never }) as (
      key: string,
      values?: Record<string, string | number>,
    ) => string;
    expect(t('overviewResultWord', { kind: 'purchases', many: 'yes' })).toBe('tours programados');
    expect(t('overviewResultWord', { kind: 'purchases', many: 'no' })).toBe('tour programado');
    expect(t('overviewResultWord', { kind: 'leads', many: 'no' })).toBe('cliente potencial');
    expect(t('cost_per_result_select_purchases_purchase_lea_069c0b4', { result: 'purchases' })).toBe(
      'Costo por tour programado',
    );
    expect(t('controlHumanized', { value: 'purchase' })).toBe('Tour programado');
    expect(t('optimizer_metricPurchases')).toBe('Tours programados');
    expect(t('optimizer_metricCPA')).toBe('Costo por tour programado');
  });

  it('leaves the verb, Google’s own results and every other message alone', () => {
    const named = scaleOf('es');
    for (const key of [
      'what_this_portfolio_is_what_it_buys_and_what__92db74d',
      'more_budget_buys_c08a670',
      'googleResultLabel',
      'googleTabResultCost',
    ])
      expect(named[key]).toBe((es as Record<string, string>)[key] as string);
  });

  it('leaves no purchase in a Meta result select, and every message still parses', () => {
    for (const locale of ['es', 'en'] as const) {
      const named = scaleOf(locale);
      for (const [key, value] of Object.entries(named)) {
        const before = (catalogs[locale] as Record<string, string>)[key] as string;
        if (before === value) continue;
        // Same braces, so the same selects and placeholders.
        expect(value.replace(/[^{}]/g, '')).toBe(before.replace(/[^{}]/g, ''));
        expect(value.replace(/\bpurchases? \{/g, '')).not.toMatch(/\b(compras?|purchases?)\b/i);
      }
    }
  });

  it('keeps the branch’s own key', () => {
    expect(
      renamePurchases('x', '{n, select, purchases {compras} conversations {conversaciones} other {}}', words),
    ).toBe('{n, select, purchases {tours programados} conversations {conversaciones} other {}}');
  });
});
