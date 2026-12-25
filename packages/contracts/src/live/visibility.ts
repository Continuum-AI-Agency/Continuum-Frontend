// Continuum Live — who a module or canvas is for, and how much it explains (V2, F11 / F40).
//
// A leaf (zod only) so module.ts, canvas.ts and share.ts can all use it without an import cycle.
//
//   visibility  `agency` — only the agency's people see it (the default for every existing row);
//               `client` — it also shows in the client view and in a client snapshot.
//   explain     `expert` — figures as the trade reads them (CPA, ROAS, frequency);
//               `client` — the same figures with one plain sentence each (F11).

import { z } from 'zod';

export const liveVisibilitySchema = z.enum(['agency', 'client']);
export type LiveVisibility = z.infer<typeof liveVisibilitySchema>;

/** What a row without a visibility column (V1) is treated as. */
export const LIVE_DEFAULT_VISIBILITY: LiveVisibility = 'agency';

export const liveExplainLevelSchema = z.enum(['expert', 'client']);
export type LiveExplainLevel = z.infer<typeof liveExplainLevelSchema>;
