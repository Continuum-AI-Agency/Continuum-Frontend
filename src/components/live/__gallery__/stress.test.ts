// The gallery draws the forms that broke on real reads with the stress fixtures that copy those
// shapes, so their visual baselines and the a11y gate hold the hard case, not the easy one.

import { describe, expect, it } from 'bun:test';
import { galleryItems } from './items';

const STRESSED: Readonly<Record<string, string>> = {
  'events-line': 'gallery-timeseries-events',
  gallery: 'gallery-media_grid-expired',
  treemap: 'gallery-table-ads',
  'stacked-100': 'gallery-table-ads',
};

describe('gallery stress fixtures', () => {
  for (const locale of ['en', 'es'] as const) {
    it(`draws the stressed forms with their stress fixture (${locale})`, () => {
      const { items, uncoveredForms } = galleryItems(locale);
      expect(uncoveredForms).toEqual([]);
      for (const [formId, type] of Object.entries(STRESSED)) {
        const item = items.find((entry) => entry.kind === 'form' && entry.formId === formId);
        expect(item?.module.type).toBe(type);
      }
    });

    it(`adds no item and moves no other form (${locale})`, () => {
      const { items } = galleryItems(locale);
      // One item per form: a stress fixture replaces the first fit, never adds an item.
      const forms = items.filter((entry) => entry.kind === 'form');
      expect(new Set(forms.map((entry) => entry.formId)).size).toBe(forms.length);
      for (const entry of forms.filter((form) => !(String(form.formId) in STRESSED)))
        expect(entry.module.type.includes('-events') || entry.module.type.includes('-ads')).toBe(
          false,
        );
    });
  }
});
