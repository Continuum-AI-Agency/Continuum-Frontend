import type { AssignmentCommand, OrganicAssignment } from '@continuum/contracts';

export type KnownAssignments = Extract<AssignmentCommand, { action: 'list' }>['known'];
type Jobs = readonly OrganicAssignment[];

const IDLE_MS = 60_000;
// The server answers a held read at once when this user already has too many open.
const NOT_HELD_MS = 4_500;
export const isActive = (j: OrganicAssignment) =>
  ['queued', 'running', 'committing'].includes(j.phase);
const revisions = (jobs: Jobs) => jobs.slice(0, 25).map(({ id, revision }) => ({ id, revision }));
const backoff = (failures: number) => Math.min(IDLE_MS, 1_000 * 2 ** failures);

/** Resolves false as soon as the signal aborts. */
function pause(ms: number, signal: AbortSignal) {
  return new Promise<boolean>((resolve) => {
    if (signal.aborted || !ms) return resolve(!signal.aborted);
    const done = () => {
      clearTimeout(timer);
      signal.removeEventListener('abort', done);
      resolve(!signal.aborted);
    };
    const timer = setTimeout(done, ms);
    signal.addEventListener('abort', done);
  });
}

/**
 * Follow a conversation's tasks until aborted. While work can change, each read carries the
 * revisions on screen and the server holds it until they differ. Otherwise it checks each minute.
 */
export async function watchAssignments({
  read,
  signal,
  chatBusy,
  after,
}: {
  read: (known: KnownAssignments, signal: AbortSignal) => Promise<Jobs>;
  signal: AbortSignal;
  /** The chat model can start a task mid-turn, so a busy chat counts as work. */
  chatBusy: boolean;
  /** Result of the manual write this watch follows: its tasks, or null when it failed. */
  after?: Jobs | null;
}) {
  const live = (jobs: Jobs) => chatBusy || jobs.some(isActive);
  let known = after && live(after) ? revisions(after) : undefined;
  let failures = after === null ? 1 : 0;
  let delay = failures ? backoff(failures) : after && !known ? IDLE_MS : 0;
  while (await pause(delay, signal)) {
    const sent = known;
    const started = Date.now();
    try {
      const jobs = await read(sent, signal);
      const next = revisions(jobs);
      failures = 0;
      known = live(jobs) ? next : undefined;
      const unheld = Date.now() - started < 1_000 && JSON.stringify(sent) === JSON.stringify(next);
      delay = !known ? IDLE_MS : unheld ? NOT_HELD_MS : 0;
    } catch {
      // Ask for a plain read next, so recovery shows at once.
      known = undefined;
      delay = backoff(++failures);
    }
  }
}
