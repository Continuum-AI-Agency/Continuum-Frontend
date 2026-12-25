// Continuum Live V3 — lane calllive (F38 Live durante la llamada): its module catalog entries.
//
// None of its own. A question heard on the call is placed as the catalog read that answers it, or
// as the V2 `call-question` module (catalog/agency.ts), which reads the call's stored words back —
// the same modules the post-call session places, so a live call and its review show one thing.

import type { LiveCatalogEntry } from '../catalog';

export const LIVE_CALLLIVE_CATALOG: readonly LiveCatalogEntry[] = [];
