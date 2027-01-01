// A figure past its time says when it was read (owner 2026-12-29, fresh-data rule: no old figure
// passes for today's). A locked module keeps its figure (a lock means "this does not change") and
// is named frozen, with its date (Q7: "dejarlo así, pero marcarlo como viejo con su fecha … cuando
// pase de su tiempo"); any other ready module past its cadence says the date its figures are from,
// which the open's re-read normally replaces, and which stays when that re-read did not come (QA
// 2026-12-31, QE-24: a board whose reads were days old said nothing of it). Claude says the same
// through live_show's `stale` + `as_of` (Backend nowFreshness fellBehind).
//
// The cadence follows the Backend's (App/live/nowFreshness.ts LIVE_READ_CADENCE_MS) by the module's
// family, so the browser never loads the catalog: performance 1 h, content 3 h (organic; creative
// reads, 6 h there, are flagged a little sooner), the rest 6 h; a read over a closed past window a
// day. A read dated by its day alone holds that day's figures, so its time runs from the day's end.
// Like the Backend, an unlocked executable form (a draft) or Watchman alert (a moment, dated by its
// own firedAt) is never aged. Pure.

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

/** How long a read of this type stays current: its family's cadence, a day over a closed window. */
export function readCadenceMs(
  type: string,
  params: LiveModule['params'] | undefined,
  now: number,
): number {
  const until = params?.until;
  const closed =
    typeof until === 'string' &&
    DAY.test(until) &&
    until < new Date(now).toISOString().slice(0, 10);
  return closed ? CLOSED_WINDOW_CADENCE_MS : FROZEN_CADENCE_MS[liveFamilyOf(type)];
}

/** `asOf` when a read taken then is past `cadenceMs` at `now`; null when current or unknown. */
export function pastCadence(
  asOf: string | null | undefined,
  cadenceMs: number,
  now: number | null,
): string | null {
  if (!asOf || now === null) return null;
  const at = DAY.test(asOf) ? Date.parse(`${asOf}T00:00:00Z`) + 24 * HOUR_MS : Date.parse(asOf);
  if (Number.isNaN(at)) return null;
  return now - at > cadenceMs ? asOf : null;
}

/** When a ready module's figure was read, once it is past its cadence; null otherwise. */
export function agedAsOf(
  module: Pick<LiveModule, 'type' | 'locked' | 'archetype' | 'origin' | 'params' | 'envelope'>,
  now: number,
): string | null {
  if (module.envelope.status !== 'ready') return null;
  if (!module.locked && (module.archetype === 'executable_form' || module.origin === 'watchman'))
    return null;
  return pastCadence(module.envelope.asOf, readCadenceMs(module.type, module.params, now), now);
}
