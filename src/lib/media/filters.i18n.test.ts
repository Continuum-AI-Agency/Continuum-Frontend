import { describe, expect, it } from 'bun:test';
import { createTranslator } from 'next-intl';
import es from '../../../messages/library/es.json';
import { type LibraryChipUi, libraryKindLabel, structuredFilterChips } from './filters';

const spanish: LibraryChipUi = {
  translate: createTranslator({ locale: 'es', messages: es }) as LibraryChipUi['translate'],
  locale: 'es',
};

describe('library filter chips in Spanish', () => {
  it('names format groups, technical toggles and dates in the UI language', () => {
    const labels = structuredFilterChips(
      {
        families: ['design', 'archive'],
        ranges: { createdAt: { after: '2026-03-05T00:00:00.000Z' } },
        technical: { hasAlpha: true, hasLocation: false },
      },
      [],
      spanish,
    ).map((chip) => chip.label);

    expect(labels).toContain('Diseño');
    expect(labels).toContain('Transparencia');
    expect(labels).toContain('Sin ubicación');
    const added = labels.find((label) => label.startsWith('Agregado desde'));
    expect(added).toBeDefined();
    expect(added).toMatch(/mar/);

    const joined = labels.join(' | ');
    for (const english of ['Design', 'Archive', 'Transparency', 'No location', 'Added since']) {
      expect(joined).not.toContain(english);
    }
  });

  it('falls back to the translated word for an unknown custom field', () => {
    const [chip] = structuredFilterChips(
      { fieldRanges: [{ fieldId: 'missing', min: 2 }] },
      [],
      spanish,
    );
    expect(chip?.label.startsWith('Campo')).toBe(true);
    expect(chip?.label).not.toContain('Field');
  });

  it('labels media kinds from the catalog', () => {
    expect(libraryKindLabel('image', spanish.translate)).not.toBe('Image');
  });
});
