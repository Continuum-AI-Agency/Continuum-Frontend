import { describe, expect, test } from 'bun:test';
import { ArchetypeDataSchemas, LIVE_ARCHETYPES_LIST, liveModuleSchema } from '@continuum/contracts';
import { previewModule, samplePayload } from './samples';

describe('library sample payloads', () => {
  test('every archetype has a sample that matches its schema, in both languages', () => {
    for (const archetype of LIVE_ARCHETYPES_LIST) {
      for (const locale of ['es', 'en'] as const) {
        const parsed = ArchetypeDataSchemas[archetype].safeParse(samplePayload(archetype, locale));
        expect({ archetype, locale, ok: parsed.success }).toEqual({ archetype, locale, ok: true });
      }
    }
  });

  test('a preview module is a valid module of the entry type, never a brand', () => {
    const module = previewModule({
      type: 'paid-meta-funnel',
      archetype: 'funnel',
      title: 'Embudo',
      size: 'L',
      locale: 'es',
    });
    expect(liveModuleSchema.safeParse(module).success).toBe(true);
    expect(module.type).toBe('paid-meta-funnel');
    expect(module.brandId.startsWith('00000000-0000-4000')).toBe(true);
  });

  test('previews of two types do not share an id', () => {
    const a = previewModule({ type: 'a', archetype: 'kpi_strip', title: 'A', size: 'M', locale: 'en' });
    const b = previewModule({ type: 'b', archetype: 'kpi_strip', title: 'B', size: 'M', locale: 'en' });
    expect(a.id).not.toBe(b.id);
  });
});
