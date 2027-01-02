// The names the product itself writes into every brand's Library (the ready-made views, the
// product's boards, the starter fields and their options) are stored in English. This is
// where they turn into the viewer's language, at display time only: the stored rows, the
// filters and the saved views never change.
//
// A name is translated only when the row says the product wrote it, never because its words
// match:
//   - a collection carries a stable `systemKey`;
//   - a field has no such key, so `isDefault` stands in for it (only the server's seed sets
//     it), together with the seed's type and its fixed option ids (an option a person adds
//     gets a random id).
// The seeded English is then compared only to notice a rename, which shows as typed.

import {
  type CustomField,
  DEFAULT_CUSTOM_FIELDS,
  type MediaCollection,
} from '@continuum/contracts';
import type { LibraryMessageKey } from '@/lib/media/filters';

export type LibraryTranslate = (key: LibraryMessageKey) => string;

type SeededName = { stored: string; key: LibraryMessageKey };

const SYSTEM_COLLECTIONS: Readonly<Record<string, SeededName>> = {
  view_needs_my_review: { stored: 'Needs my review', key: 'seededViewNeedsMyReview' },
  view_assigned_to_me: { stored: 'Assigned to me', key: 'seededViewAssignedToMe' },
  view_approved: { stored: 'Approved', key: 'approved_87b42e40' },
  view_forge_renders: { stored: 'Forge renders', key: 'sourceForge' },
  forge_renders: { stored: 'Forge renders', key: 'sourceForge' },
};

/** A collection's name in the viewer's language when the product named it, else as typed. */
export function displayCollectionName(
  collection: Pick<MediaCollection, 'name'> & Partial<Pick<MediaCollection, 'systemKey'>>,
  translate: LibraryTranslate,
): string {
  const seeded = SYSTEM_COLLECTIONS[collection.systemKey ?? ''];
  return seeded && seeded.stored === collection.name ? translate(seeded.key) : collection.name;
}

const FIELD_NAME_KEYS: Readonly<Record<string, LibraryMessageKey>> = {
  Rating: 'rating_9f295304',
  'Usage rights': 'seededFieldUsageRights',
  'Rights expiry': 'seededFieldRightsExpiry',
};

// Rating's options are stars, which read the same in every language.
const OPTION_KEYS: Readonly<Record<string, LibraryMessageKey>> = {
  unlimited: 'seededOptionUnlimited',
  licensed: 'seededOptionLicensed',
  internal: 'internal_only_eb9b3c65',
  expired: 'shareExpired',
};

type SeedShape = Pick<CustomField, 'name' | 'type' | 'options'>;

const choices = (field: SeedShape) => (Array.isArray(field.options) ? field.options : []);

/** The seed a field came from: by its fixed option ids, or by name once none of them is left. */
function seedOf(field: CustomField) {
  if (!field.isDefault) return undefined;
  const sameType = DEFAULT_CUSTOM_FIELDS.filter((seed) => seed.type === field.type);
  const ids = new Set(choices(field).map((option) => option.id));
  return (
    sameType.find((seed) => seed.options.some((option) => ids.has(option.id))) ??
    sameType.find((seed) => seed.name === field.name)
  );
}

/**
 * The field as the viewer reads it: a starter field's name and built-in options in their
 * language, everything a person typed or renamed as it is stored. For display only: a write
 * must start from the stored field, or the translation would be saved over it.
 */
export function displayCustomField(field: CustomField, translate: LibraryTranslate): CustomField {
  const seed = seedOf(field);
  if (!seed) return field;
  const nameKey = seed.name === field.name ? FIELD_NAME_KEYS[seed.name] : undefined;
  const seededLabels = new Map(seed.options.map((option) => [option.id, option.label]));
  return {
    ...field,
    name: nameKey ? translate(nameKey) : field.name,
    options: Array.isArray(field.options)
      ? field.options.map((option) => {
          const key = OPTION_KEYS[option.id];
          return key && seededLabels.get(option.id) === option.label
            ? { ...option, label: translate(key) }
            : option;
        })
      : field.options,
  };
}
