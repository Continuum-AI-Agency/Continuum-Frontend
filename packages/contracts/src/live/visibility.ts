// Continuum Live — who a module or canvas is for, and how much it explains (V2, F11 / F40).
//
// A leaf (zod only) so module.ts, canvas.ts and share.ts can all use it without an import cycle.
//
//   visibility  `agency` — only the agency's people see it (the default for every existing row);
//               `client` — it also shows in the client view and in a client snapshot.
//   explain     `expert` — figures as the trade reads them (CPA, ROAS, frequency);
//               `client` — the same figures with one plain sentence each (F11).
//
// DEPRECATED (owner decision 2026-12-13, one writing mode): neither enum decides anything any
// more. A client sees Now's shared base and the account's boards, cleaned of internal things
// (catalog/client-copy.ts liveIsClientSafe, the Backend's clientBoard), and every snapshot is
// written once, in the expert copy. Both stay so requests and stored rows that still carry them
// parse; who sees a board is canvas.ts LiveBoardVisibility.

import { z } from 'zod';

/** @deprecated 2026-12-13 — accepted, ignored (see the header). */
export const liveVisibilitySchema = z.enum(['agency', 'client']);
export type LiveVisibility = z.infer<typeof liveVisibilitySchema>;

/** What a row without a visibility column (V1) is treated as. */
export const LIVE_DEFAULT_VISIBILITY: LiveVisibility = 'agency';

/** @deprecated 2026-12-13 — accepted, ignored: one writing for everyone (the expert copy). */
export const liveExplainLevelSchema = z.enum(['expert', 'client']);
export type LiveExplainLevel = z.infer<typeof liveExplainLevelSchema>;
