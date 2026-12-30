// A locked module keeps its figure (a lock means "this does not change"), so it is never read again
// on open; once that figure is past its time the card says so, with the date it was read (owner
// 2026-12-29, Q7: "dejarlo así, pero marcarlo como viejo con su fecha … cuando pase de su tiempo").
// Claude says the same through live_show's `stale` + `as_of` (Backend nowFreshness fellBehind).
//
// The cadence follows the Backend's (App/live/nowFreshness.ts LIVE_READ_CADENCE_MS) by the module's
// family, so the browser never loads the catalog: performance 1 h, content 3 h (organic; creative
// reads, 6 h there, are flagged a little sooner), the rest 6 h; a read over a closed past window a
// day. Pure.

import type { LiveModule } from '@continuum/contracts';
import { type LiveFamily, liveFamilyOf } from '../layout/families';

const HOUR_MS = 3_600_000;

export const FROZEN_CADENCE_MS: Readonly<Record<LiveFamily, number>> = {
  performance: HOUR_MS,
  content: 3 * HOUR_MS,
  competition: 6 * HOUR_MS,
  operations: 6 * HOUR_MS,
  other: 6 * HOUR_MS,
};

const CLOSED_WINDOW_CADENCE_MS = 24 * HOUR_MS;

const DAY = /^\d{4}-\d{2}-\d{2}$/;

/** When a locked module's figure was read, once it is past its time; null otherwise. */
export function frozenAsOf(
  module: Pick<LiveModule, 'type' | 'locked' | 'params' | 'envelope'>,
  now: number,
): string | null {
  if (!module.locked || module.envelope.status !== 'ready') return null;
  const asOf = module.envelope.asOf;
  const at = Date.parse(asOf ?? '');
  if (!asOf || Number.isNaN(at)) return null;
  const until = module.params.until;
  const closed =
    typeof until === 'string' &&
    DAY.test(until) &&
    until < new Date(now).toISOString().slice(0, 10);
  const cadence = closed ? CLOSED_WINDOW_CADENCE_MS : FROZEN_CADENCE_MS[liveFamilyOf(module.type)];
  return now - at > cadence ? asOf : null;
}
