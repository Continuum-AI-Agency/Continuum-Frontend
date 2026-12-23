// The slim catalog the Live canvas reads in the browser: per module type, the size its catalog
// entry places it at, its archetype, the windows a person can switch it to and whether it reads calendar months.
// Generated from the full LIVE_CATALOG (catalogIndex.gen.ts) so the full catalog never enters the
// client bundle; catalogIndex.test.ts keeps the two in step. Titles live apart
// (catalogTitles.generated.ts), loaded only by what names a type (the call panel).

import type { LiveArchetype, LiveSize, LiveSwitchableRange } from '@continuum/contracts';
import { LIVE_CATALOG_INDEX_DATA } from './catalogIndex.generated';

export type LiveCatalogIndexEntry = {
  size: LiveSize;
  /** What draws it: a module placed before the Backend answers is laid out by it. */
  archetype: LiveArchetype;
  /** The switchable windows; absent when the module is not read over a window. */
  windows?: readonly LiveSwitchableRange[];
  /** The entry takes `since`/`until`: it can be read over a calendar month. */
  months?: true;
};

export function liveCatalogIndexEntry(type: string): LiveCatalogIndexEntry | undefined {
  return Object.hasOwn(LIVE_CATALOG_INDEX_DATA, type) ? LIVE_CATALOG_INDEX_DATA[type] : undefined;
}

/** The size the catalog places this type at; undefined for a type outside the catalog. */
export function liveCatalogSize(type: string): LiveSize | undefined {
  return liveCatalogIndexEntry(type)?.size;
}

/** The archetype the catalog draws this type with; undefined for a type outside the catalog. */
export function liveCatalogArchetype(type: string): LiveArchetype | undefined {
  return liveCatalogIndexEntry(type)?.archetype;
}

const NO_WINDOWS: readonly LiveSwitchableRange[] = [];

/** The windows a person can switch this type to; empty when it is not read over a window. */
export function liveCatalogWindows(type: string): readonly LiveSwitchableRange[] {
  return liveCatalogIndexEntry(type)?.windows ?? NO_WINDOWS;
}

/** Whether this type can be read over a calendar month. */
export function liveCatalogReadsMonths(type: string): boolean {
  return liveCatalogIndexEntry(type)?.months === true;
}

type Titles = Readonly<Record<string, { es: string; en: string }>>;
let titlesLoaded: Titles | null = null;

/** Every type's catalog title, in its own chunk: loaded only by what names a type. */
export async function loadLiveCatalogTitles(): Promise<Titles> {
  titlesLoaded ??= (await import('./catalogTitles.generated')).LIVE_CATALOG_TITLES;
  return titlesLoaded;
}

/** A type's title when the titles chunk has loaded already (the page loads it when idle). */
export function liveCatalogTitleIfLoaded(type: string, locale: 'es' | 'en'): string | undefined {
  return titlesLoaded && Object.hasOwn(titlesLoaded, type)
    ? titlesLoaded[type]?.[locale]
    : undefined;
}
