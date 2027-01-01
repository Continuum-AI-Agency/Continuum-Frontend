// «¿Funcionó?» names the metric a change moved in the page's language: a cost per lead read
// «Cost per lead» on a Spanish page when its key was missing from the words (QA 2026-12-31, P3).

import { describe, expect, it } from 'bun:test';
import { metricName, metricValue } from './format';

describe('metricName', () => {
  it('says the costs and counts an optimizer change moves in Spanish and English', () => {
    expect(metricName('cost_per_lead', 'es')).toBe('Costo por lead');
    expect(metricName('CPL', 'es')).toBe('Costo por lead');
    expect(metricName('cost_per_lead', 'en')).toBe('Cost per lead');
    expect(metricName('cost_per_purchase', 'es')).toBe('Costo por compra');
    expect(metricName('cost_per_conversion', 'es')).toBe('Costo por conversión');
    expect(metricName('purchases', 'es')).toBe('Compras');
    expect(metricName('frequency', 'es')).toBe('Frecuencia');
    expect(metricName(null, 'es')).toBe('—');
  });

  it("says a cost per lead as money in the account's currency", () => {
    expect(metricValue(120, 'cost_per_lead', 'es', 'MXN')).toBe('$120 MXN');
  });
});
