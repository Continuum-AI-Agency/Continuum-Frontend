import { describe, expect, it } from 'bun:test';
import { createTranslator } from 'next-intl';
import en from '../../../messages/scale/en.json';
import es from '../../../messages/scale/es.json';
import pt from '../../../messages/scale/pt-BR.json';
import {
  brandGuidelineDraftSchema,
  createBrandGuidelineSchemas,
  EMPTY_BRAND_GUIDELINE_FORM,
} from './brandGuidelines';

for (const [locale, messages] of [
  ['en', en],
  ['pt-BR', pt],
  ['es', es],
] as const) {
  const t = createTranslator({
    locale,
    messages: { scale: messages },
    namespace: 'scale',
    onError(error) {
      throw error;
    },
  });
  describe(`UI schema messages ${locale}`, () => {
    it('preserves guideline validation/data while localizing nested required/color errors', () => {
      const value = {
        ...structuredClone(EMPTY_BRAND_GUIDELINE_FORM),
        purpose: 'Customer wording — sem tradução',
      };
      const local = createBrandGuidelineSchemas(t).brandGuidelineDraftSchema;
      expect(local.parse(value)).toEqual(brandGuidelineDraftSchema.parse(value));
      const invalid = {
        ...value,
        purpose: '',
        colors: { ...value.colors, primary: 'red' },
        tags: { ...value.tags, logo: [{ label: '', description: '' }] },
      };
      const original = JSON.stringify(invalid);
      const result = local.safeParse(invalid);
      expect(result.success).toBe(false);
      if (result.success) throw new Error('Expected validation failure');
      expect(result.error.issues.map((issue) => issue.message)).toEqual([
        t('schemaUi_3'),
        t('schemaUi_0'),
        t('schemaUi_1'),
        t('schemaUi_2'),
      ]);
      expect(JSON.stringify(invalid)).toBe(original);
      expect(
        createBrandGuidelineSchemas(t).brandGuidelineApprovalSchema.safeParse(value).success,
      ).toBe(false);
    });
  });
}
