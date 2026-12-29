import { describe, expect, test } from 'bun:test';
import {
  type CustomField,
  customFieldChoiceOptions,
  DEFAULT_CUSTOM_FIELDS,
} from '@continuum/contracts';
import { createTranslator } from 'next-intl';
import en from '../../../messages/library/en.json';
import es from '../../../messages/library/es.json';
import pt from '../../../messages/library/pt-BR.json';
import { displayCollectionName, displayCustomField } from './seededLabels';

const CATALOGS = { en, es, 'pt-BR': pt } as const;
type Locale = keyof typeof CATALOGS;
const LOCALES = Object.keys(CATALOGS) as Locale[];

const translator = (locale: Locale) =>
  createTranslator({
    locale,
    messages: { library: CATALOGS[locale] },
    namespace: 'library',
    onError: (error) => {
      throw error;
    },
  });

const seeded = (index: number, overrides: Partial<CustomField> = {}): CustomField => ({
  id: `00000000-0000-4000-8000-00000000000${index}`,
  brandId: '00000000-0000-4000-8000-000000000099',
  name: DEFAULT_CUSTOM_FIELDS[index].name,
  type: DEFAULT_CUSTOM_FIELDS[index].type,
  options: DEFAULT_CUSTOM_FIELDS[index].options.map((option) => ({ ...option })),
  position: index,
  isDefault: true,
  createdAt: '2026-09-01T00:00:00.000Z',
  updatedAt: '2026-09-01T00:00:00.000Z',
  ...overrides,
});

const VIEW_NAMES: Record<Locale, Record<string, string>> = {
  en: {
    view_needs_my_review: 'Needs my review',
    view_assigned_to_me: 'Assigned to me',
    view_approved: 'Approved',
    view_forge_renders: 'Forge renders',
    forge_renders: 'Forge renders',
  },
  es: {
    view_needs_my_review: 'Necesita mi revisión',
    view_assigned_to_me: 'Asignado a mí',
    view_approved: 'Aprobado',
    view_forge_renders: 'Renderizados de Forge',
    forge_renders: 'Renderizados de Forge',
  },
  'pt-BR': {
    view_needs_my_review: 'Precisa da minha revisão',
    view_assigned_to_me: 'Atribuído a mim',
    view_approved: 'Aprovado',
    view_forge_renders: 'Renderizações do Forge',
    forge_renders: 'Renderizações do Forge',
  },
};

const FIELDS: Record<Locale, { names: string[]; usage: string[] }> = {
  en: {
    names: ['Rating', 'Usage rights', 'Rights expiry'],
    usage: ['Unlimited', 'Licensed — check expiry', 'Internal only', 'Expired'],
  },
  es: {
    names: ['Calificación', 'Derechos de uso', 'Vencimiento de derechos'],
    usage: ['Ilimitado', 'Con licencia: revisa el vencimiento', 'Solo interno', 'Vencido'],
  },
  'pt-BR': {
    names: ['Avaliação', 'Direitos de uso', 'Vencimento dos direitos'],
    usage: ['Ilimitado', 'Licenciado: confira o vencimento', 'Somente interno', 'Expirado'],
  },
};

for (const locale of LOCALES) {
  describe(`seeded Library names in ${locale}`, () => {
    const t = translator(locale);

    test('every seeded view shows in the viewer language', () => {
      for (const [systemKey, shown] of Object.entries(VIEW_NAMES[locale])) {
        expect(displayCollectionName({ systemKey, name: VIEW_NAMES.en[systemKey] }, t)).toBe(shown);
      }
    });

    test('every seeded field and built-in option shows in the viewer language', () => {
      const shown = DEFAULT_CUSTOM_FIELDS.map((_, index) => displayCustomField(seeded(index), t));
      expect(shown.map((field) => field.name)).toEqual(FIELDS[locale].names);
      expect(customFieldChoiceOptions(shown[1]).map((option) => option.label)).toEqual(
        FIELDS[locale].usage,
      );
      expect(customFieldChoiceOptions(shown[0]).map((option) => option.label)).toEqual([
        '★',
        '★★',
        '★★★',
        '★★★★',
        '★★★★★',
      ]);
    });

    test('ids, order and everything a filter reads stay the same', () => {
      const field = seeded(1);
      const shown = displayCustomField(field, t);
      expect(customFieldChoiceOptions(shown).map((option) => option.id)).toEqual(
        customFieldChoiceOptions(field).map((option) => option.id),
      );
      expect({ ...shown, name: field.name, options: field.options }).toEqual(field);
    });
  });
}

describe('names a person typed', () => {
  const t = translator('es');

  test('a collection with no system key keeps its name, even one spelled like a seeded view', () => {
    expect(displayCollectionName({ systemKey: null, name: 'Approved' }, t)).toBe('Approved');
    expect(displayCollectionName({ name: 'Needs my review' }, t)).toBe('Needs my review');
  });

  test('a renamed seeded view and an unknown system view show their stored name', () => {
    expect(displayCollectionName({ systemKey: 'view_approved', name: 'Ready' }, t)).toBe('Ready');
    expect(displayCollectionName({ systemKey: 'view_later', name: 'Later' }, t)).toBe('Later');
  });

  test('a field a person made is untouched, even with the same words and option ids', () => {
    const field = seeded(1, { isDefault: false });
    expect(displayCustomField(field, t)).toBe(field);
  });

  test('a renamed seeded field shows as typed; its built-in options still translate', () => {
    const shown = displayCustomField(seeded(1, { name: 'Clearance' }), t);
    expect(shown.name).toBe('Clearance');
    expect(customFieldChoiceOptions(shown)[0].label).toBe('Ilimitado');
  });

  test('a seeded field renamed to another seeded name shows as typed', () => {
    expect(displayCustomField(seeded(1, { name: 'Rating' }), t).name).toBe('Rating');
    expect(displayCustomField(seeded(0, { name: 'Usage rights' }), t).name).toBe('Usage rights');
  });

  test('a starter field whose built-in options were all replaced keeps its translated name', () => {
    const options = [{ id: 'b7f7c3d2', label: 'Campaign only' }];
    const shown = displayCustomField(seeded(1, { options }), t);
    expect(shown.name).toBe('Derechos de uso');
    expect(customFieldChoiceOptions(shown).map((option) => option.label)).toEqual([
      'Campaign only',
    ]);
  });

  test('a renamed option and an added option show as typed', () => {
    const field = seeded(1);
    const options = [
      { id: 'unlimited', label: 'Anywhere' },
      { id: 'b7f7c3d2', label: 'Expired' },
      ...customFieldChoiceOptions(field).slice(1),
    ];
    expect(
      customFieldChoiceOptions(displayCustomField({ ...field, options }, t)).map((o) => o.label),
    ).toEqual(['Anywhere', 'Expired', ...FIELDS.es.usage.slice(1)]);
  });
});
