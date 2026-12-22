// The slim catalog the Live canvas reads in the browser: per module type, the size its catalog
// entry places it at, the windows a person can switch it to and whether it reads calendar months.
// Generated from the full LIVE_CATALOG (catalogIndex.gen.ts) so the full catalog never enters the
// client bundle; catalogIndex.test.ts keeps the two in step. Titles live apart
// (catalogTitles.generated.ts), loaded only by what names a type (the call panel).

import type { LiveSize, LiveSwitchableRange } from '@continuum/contracts';
import { LIVE_CATALOG_INDEX_DATA } from './catalogIndex.generated';

export type LiveCatalogIndexEntry = {
  size: LiveSize;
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

const NO_WINDOWS: readonly LiveSwitchableRange[] = [];

/** The windows a person can switch this type to; empty when it is not read over a window. */
export function liveCatalogWindows(type: string): readonly LiveSwitchableRange[] {
  return liveCatalogIndexEntry(type)?.windows ?? NO_WINDOWS;
}

/** Whether this type can be read over a calendar month. */
export function liveCatalogReadsMonths(type: string): boolean {
  return liveCatalogIndexEntry(type)?.months === true;
}

/** Every type's catalog title, in its own chunk: loaded only by what names a type. */
export async function loadLiveCatalogTitles(): Promise<
  Readonly<Record<string, { es: string; en: string }>>
> {
  return (await import('./catalogTitles.generated')).LIVE_CATALOG_TITLES;
}
