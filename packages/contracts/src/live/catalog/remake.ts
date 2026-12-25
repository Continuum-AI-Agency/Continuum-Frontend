// Continuum Live V3 — lane remake (F28 Rehacer con un gesto): its module catalog entries.
//
// None, on purpose. The remake is a gesture, not a placeable module: the reference's structure is a
// display-only pair of modules (`remake-beats`, a `table`; `remake-facts`, a `narrative`) that the
// Backend returns from /api/live/remake/inspection and the existing archetype renderers draw inside
// the cost dialog. A catalog entry would have to re-run the read (the post is fetched and described,
// ~1 min, and it writes a describer pass) every time a canvas refreshed it. See remake.ts.

import type { LiveCatalogEntry } from '../catalog';

export const LIVE_REMAKE_CATALOG: readonly LiveCatalogEntry[] = [];
