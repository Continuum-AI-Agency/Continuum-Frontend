// The gallery's pure logic: filtering and grouping the library by use case, and folding the
// configuration choices into the one statement (type + params) the place op takes.

import {
  LIVE_LIBRARY_USE_CASES,
  type LiveLibraryEntry,
  type LiveLibraryUseCase,
  type LiveLocale,
  type LiveParams,
  type LiveRecipeIngredient,
  type LiveRecipeOption,
} from '@continuum/contracts';
import { platformName } from './copy';

export type LibraryFilter = {
  query: string;
  useCase: LiveLibraryUseCase | 'all';
  /** Only modules the brand can read now (connected). */
  onlyReady: boolean;
  locale: LiveLocale;
};

export type LibraryGroup = { useCase: LiveLibraryUseCase; entries: LiveLibraryEntry[] };

const normalize = (text: string) =>
  text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '');

const haystack = (entry: LiveLibraryEntry, locale: LiveLocale) =>
  normalize(
    [
      entry.title[locale],
      entry.question[locale],
      entry.title[locale === 'es' ? 'en' : 'es'],
      entry.type,
      ...entry.needs.map(platformName),
    ].join(' '),
  );

/** The entries that pass the search and readiness filter (not the use-case chip). */
export function matchingEntries(
  entries: readonly LiveLibraryEntry[],
  filter: Omit<LibraryFilter, 'useCase'>,
): LiveLibraryEntry[] {
  const words = normalize(filter.query).split(/\s+/).filter(Boolean);
  return entries.filter((entry) => {
    if (filter.onlyReady && !entry.connected) return false;
    if (words.length === 0) return true;
    const text = haystack(entry, filter.locale);
    return words.every((word) => text.includes(word));
  });
}

/** How many entries each use case holds after the search and readiness filter. */
export function useCaseCounts(
  entries: readonly LiveLibraryEntry[],
): Record<LiveLibraryUseCase, number> {
  const counts = Object.fromEntries(LIVE_LIBRARY_USE_CASES.map((u) => [u, 0])) as Record<
    LiveLibraryUseCase,
    number
  >;
  for (const entry of entries) counts[entry.useCase] += 1;
  return counts;
}

/** Groups in use-case order; inside one, what the brand can read now comes first. */
export function groupLibrary(
  entries: readonly LiveLibraryEntry[],
  filter: LibraryFilter,
): LibraryGroup[] {
  const matches = matchingEntries(entries, filter);
  return LIVE_LIBRARY_USE_CASES.filter((u) => filter.useCase === 'all' || filter.useCase === u)
    .map((useCase) => ({
      useCase,
      entries: matches
        .filter((entry) => entry.useCase === useCase)
        .sort((a, b) => Number(b.connected) - Number(a.connected)),
    }))
    .filter((group) => group.entries.length > 0);
}

export type LibraryStatement = { type: string; params: LiveParams };

/**
 * The statement after picking `option` on `chip`: the option names the type to run (a metric chip
 * may switch to a sibling type) and the params it sets. The chip's own param is replaced (removed
 * when the option leaves it unset: the automatic default); the other chips' picks are kept.
 */
export function pickOption(
  statement: LibraryStatement,
  chip: LiveRecipeIngredient,
  option: LiveRecipeOption,
): LibraryStatement {
  const params: LiveParams = { ...statement.params };
  if (chip.param) delete params[chip.param];
  const ownKeys = chip.param ? [chip.param] : Object.keys(option.params);
  for (const key of ownKeys) {
    const value = option.params[key];
    if (value !== undefined) params[key] = value;
  }
  return { type: option.type, params };
}

/** The option a chip currently shows for a statement. */
export function pickedOption(
  statement: LibraryStatement,
  chip: LiveRecipeIngredient,
): LiveRecipeOption {
  const options = [chip.current, ...chip.alternatives];
  if (chip.param) {
    const held = statement.params[chip.param];
    return options.find((o) => o.params[chip.param ?? ''] === held) ?? chip.current;
  }
  return options.find((o) => o.type === statement.type) ?? chip.current;
}
