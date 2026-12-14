// The rules a custom field's stored value must satisfy. The value column is jsonb, so the
// database cannot tell a single_select holding an option id the field never defined from one
// that is real, nor a date holding "banana" from a date. validateFieldValue is the only thing
// standing between a governed vocabulary and a bag of junk, so the Backend's PUT and the
// Frontend's editor read the one copy.

import {
  type CustomField,
  type CustomFieldValue,
  customFieldChoiceOptions,
  DEFAULT_RATING_MAX,
  MAX_CUSTOM_FIELD_LONG_TEXT_LENGTH,
  MAX_CUSTOM_FIELD_TEXT_LENGTH,
  MAX_CUSTOM_FIELD_URL_LENGTH,
  MAX_CUSTOM_FIELD_USERS,
} from './custom-fields';

const ISO_DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const URL_PATTERN = /^https?:\/\/\S+$/i;

export type FieldValueSpec = Pick<CustomField, 'type' | 'options'>;

export type FieldValueCheck = { ok: true; value: CustomFieldValue } | { ok: false; reason: string };

// Rejects a date that parses as a string but is not a day on the calendar
// (2026-02-31, 2026-13-01) — a regex alone would let both through.
function isCalendarDate(value: string): boolean {
  if (!ISO_DATE_PATTERN.test(value)) return false;
  const [year, month, day] = value.split('-').map(Number);
  const parsed = new Date(Date.UTC(year, month - 1, day));
  return (
    parsed.getUTCFullYear() === year &&
    parsed.getUTCMonth() === month - 1 &&
    parsed.getUTCDate() === day
  );
}

/**
 * Narrows an untrusted value against the field's DECLARED type, returning the
 * value normalized for storage. An empty value of any shape (null, "", [])
 * normalizes to null — "cleared" has exactly one representation, so `is_empty`
 * cannot be defeated by writing an empty string.
 */
export function validateFieldValue(field: FieldValueSpec, value: unknown): FieldValueCheck {
  if (value === null || value === undefined) return { ok: true, value: null };

  const optionIds = new Set(customFieldChoiceOptions(field).map((option) => option.id));

  switch (field.type) {
    case 'single_select': {
      if (typeof value !== 'string') {
        return { ok: false, reason: 'This field takes a single option id' };
      }
      if (value.length === 0) return { ok: true, value: null };
      if (!optionIds.has(value)) {
        return { ok: false, reason: `"${value}" is not an option on this field` };
      }
      return { ok: true, value };
    }
    case 'multi_select': {
      if (!Array.isArray(value)) {
        return { ok: false, reason: 'This field takes an array of option ids' };
      }
      const selected: string[] = [];
      for (const entry of value) {
        if (typeof entry !== 'string') {
          return { ok: false, reason: 'Option ids must be strings' };
        }
        if (!optionIds.has(entry)) {
          return { ok: false, reason: `"${entry}" is not an option on this field` };
        }
        if (!selected.includes(entry)) selected.push(entry);
      }
      return selected.length === 0 ? { ok: true, value: null } : { ok: true, value: selected };
    }
    case 'text': {
      if (typeof value !== 'string') return { ok: false, reason: 'This field takes text' };
      const trimmed = value.trim();
      if (trimmed.length === 0) return { ok: true, value: null };
      if (trimmed.length > MAX_CUSTOM_FIELD_TEXT_LENGTH) {
        return {
          ok: false,
          reason: `Text is longer than ${MAX_CUSTOM_FIELD_TEXT_LENGTH} characters`,
        };
      }
      return { ok: true, value: trimmed };
    }
    case 'date': {
      if (typeof value !== 'string') {
        return { ok: false, reason: 'This field takes an ISO date (YYYY-MM-DD)' };
      }
      const trimmed = value.trim();
      if (trimmed.length === 0) return { ok: true, value: null };
      if (!isCalendarDate(trimmed)) {
        return { ok: false, reason: `"${value}" is not a valid ISO date (YYYY-MM-DD)` };
      }
      return { ok: true, value: trimmed };
    }
    case 'status': {
      if (typeof value !== 'string') return { ok: false, reason: 'This field takes a status id' };
      if (value.length === 0) return { ok: true, value: null };
      if (!optionIds.has(value)) {
        return { ok: false, reason: `"${value}" is not a status on this field` };
      }
      return { ok: true, value };
    }
    case 'number': {
      if (typeof value !== 'number' || !Number.isFinite(value)) {
        return { ok: false, reason: 'This field takes a number' };
      }
      return { ok: true, value };
    }
    case 'checkbox': {
      if (typeof value !== 'boolean')
        return { ok: false, reason: 'This field takes true or false' };
      return { ok: true, value };
    }
    case 'rating': {
      const max = ratingMax(field);
      // 0 stars is "not rated": the one cleared representation is null.
      if (value === 0) return { ok: true, value: null };
      if (typeof value !== 'number' || !Number.isInteger(value) || value < 1 || value > max) {
        return { ok: false, reason: `A rating is a whole number from 1 to ${max}` };
      }
      return { ok: true, value };
    }
    case 'user': {
      if (typeof value !== 'string') return { ok: false, reason: 'This field takes a user id' };
      if (value.length === 0) return { ok: true, value: null };
      if (!UUID_PATTERN.test(value)) return { ok: false, reason: `"${value}" is not a user id` };
      return { ok: true, value };
    }
    case 'user_multi': {
      if (!Array.isArray(value))
        return { ok: false, reason: 'This field takes a list of user ids' };
      const people: string[] = [];
      for (const entry of value) {
        if (typeof entry !== 'string' || !UUID_PATTERN.test(entry)) {
          return { ok: false, reason: `"${String(entry)}" is not a user id` };
        }
        if (!people.includes(entry)) people.push(entry);
      }
      if (people.length > MAX_CUSTOM_FIELD_USERS) {
        return { ok: false, reason: `At most ${MAX_CUSTOM_FIELD_USERS} people` };
      }
      return people.length === 0 ? { ok: true, value: null } : { ok: true, value: people };
    }
    case 'long_text': {
      if (typeof value !== 'string') return { ok: false, reason: 'This field takes text' };
      const trimmed = value.trim();
      if (trimmed.length === 0) return { ok: true, value: null };
      if (trimmed.length > MAX_CUSTOM_FIELD_LONG_TEXT_LENGTH) {
        return {
          ok: false,
          reason: `Text is longer than ${MAX_CUSTOM_FIELD_LONG_TEXT_LENGTH} characters`,
        };
      }
      return { ok: true, value: trimmed };
    }
    case 'url': {
      if (typeof value !== 'string') return { ok: false, reason: 'This field takes a link' };
      const trimmed = value.trim();
      if (trimmed.length === 0) return { ok: true, value: null };
      if (trimmed.length > MAX_CUSTOM_FIELD_URL_LENGTH || !URL_PATTERN.test(trimmed)) {
        return { ok: false, reason: `"${value}" is not an http(s) link` };
      }
      return { ok: true, value: trimmed };
    }
    default:
      // The row's type column is cast, not parsed, on the way out of the DB.
      return { ok: false, reason: 'Unknown field type' };
  }
}

/** The top of a rating field's scale. */
export function ratingMax(field: Pick<CustomField, 'options'>): number {
  const options = field.options;
  return !Array.isArray(options) && typeof options.max === 'number'
    ? options.max
    : DEFAULT_RATING_MAX;
}
