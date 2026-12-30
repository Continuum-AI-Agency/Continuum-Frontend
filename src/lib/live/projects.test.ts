// When an open creative card reads its proposal again: a run or a plan in progress, and free
// sketches being drawn, at growing waits that end.

import { describe, expect, it } from 'bun:test';
import type { LiveProjectProposalResponse } from '@continuum/contracts';
import {
  campaignPlan,
  creativeFixtures as fx,
  creativeProject,
} from '@/components/live/creative/__fixtures__/proposals';
import { proposalPolling, SKETCH_READ_WAITS_MS } from './projects';

const answer = (patch: Partial<LiveProjectProposalResponse>): LiveProjectProposalResponse => ({
  project: creativeProject,
  sessionId: 'thread-demo-1',
  proposal: fx.review,
  previews: null,
  mine: true,
  openUrl: '/organic',
  campaign: null,
  ...patch,
});
const drawing = answer({ previews: { status: 'pending', items: [] } });
const at = (data: LiveProjectProposalResponse | undefined, reads: number, errors = 0) => ({
  data,
  dataUpdateCount: reads,
  errorUpdateCount: errors,
});

describe('proposalPolling', () => {
  it('reads drawing sketches again at growing waits, then gives up', () => {
    const next = proposalPolling();
    const waits = Array.from({ length: SKETCH_READ_WAITS_MS.length + 2 }, (_, i) => next(at(drawing, 7 + i)));
    expect(waits).toEqual([...SKETCH_READ_WAITS_MS, false, false]);
    expect([...SKETCH_READ_WAITS_MS].sort((x, y) => x - y)).toEqual(SKETCH_READ_WAITS_MS);
  });

  it('asking twice about the same read answers the same, and a failed read counts', () => {
    const next = proposalPolling();
    expect([next(at(drawing, 1)), next(at(drawing, 1)), next(at(drawing, 1, 1))]).toEqual([
      SKETCH_READ_WAITS_MS[0] ?? 0,
      SKETCH_READ_WAITS_MS[0] ?? 0,
      SKETCH_READ_WAITS_MS[1] ?? 0,
    ]);
  });

  it('stops when they are ready, unavailable or gone, and starts over for a new revision', () => {
    const next = proposalPolling();
    next(at(drawing, 1));
    next(at(drawing, 5));
    expect(next(at({ ...drawing, proposal: { ...fx.review, revision: fx.review.revision + 1 } }, 6))).toBe(
      SKETCH_READ_WAITS_MS[0] ?? 0,
    );
    for (const status of ['ready', 'unavailable'] as const)
      expect(next(at(answer({ previews: { status, items: [] } }), 7))).toBe(false);
    expect(next(at(answer({}), 8))).toBe(false);
    expect(next(at(undefined, 0))).toBe(false);
  });

  it('follows a run and a plan in progress every 4 s', () => {
    const next = proposalPolling();
    expect(next(at(answer({ proposal: fx.creating }), 40))).toBe(4_000);
    expect(next(at(answer({ proposal: fx.campaignSent, campaign: campaignPlan({ status: 'running' }) }), 41))).toBe(
      4_000,
    );
    expect(next(at(answer({ proposal: fx.scheduled }), 42))).toBe(false);
  });
});
