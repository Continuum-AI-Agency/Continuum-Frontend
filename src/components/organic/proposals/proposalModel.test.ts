import { describe, expect, it } from 'bun:test';
import { creativeProposalSchema } from '@continuum/contracts';
import { PAST, proposalFixture, quoteFixture } from './proposalFixture';
import {
  allowedActions,
  canvasStage,
  costByRef,
  fromLocalInputValue,
  isEditable,
  promptKeyOf,
  proposalGates,
  proposalProgress,
  sameInput,
  shortVersion,
  slotReceipt,
  slotStage,
  toLocalInputValue,
  withNodePrompt,
  withoutPlacement,
  withPlacement,
} from './proposalModel';

const idle = { busy: false, dirty: false, now: Date.parse('2026-12-19T12:00:00Z') };
const states = (proposal = proposalFixture(), context = idle) =>
  proposalGates(proposal, context).map((gate) => `${gate.key}:${gate.state}:${gate.lock ?? '-'}`);
const actions = (proposal = proposalFixture(), context = idle) =>
  [...allowedActions(proposal, context)].sort();

describe('proposal fixture', () => {
  it('is a valid contract proposal', () => {
    expect(creativeProposalSchema.safeParse(proposalFixture()).success).toBe(true);
  });
});

describe('proposalGates', () => {
  it('opens only Run on a priced, saved proposal', () => {
    expect(states()).toEqual(['run:open:-', 'place:locked:needsRun', 'deliver:locked:needsPlace']);
    expect(actions()).toEqual(['reject', 'run']);
  });

  it('keeps Run shut while edits are unsaved, unpriced, expired or busy', () => {
    expect(states(proposalFixture(), { ...idle, dirty: true })[0]).toBe('run:locked:unsaved');
    expect(states(proposalFixture({ quote: null }))[0]).toBe('run:locked:unquoted');
    expect(states(proposalFixture({ quote: quoteFixture({ expires_at: PAST }) }))[0]).toBe(
      'run:locked:quoteExpired',
    );
    expect(states(proposalFixture(), { ...idle, busy: true })[0]).toBe('run:locked:busy');
    expect(actions(proposalFixture(), { ...idle, busy: true })).toEqual([]);
  });

  it('opens Place only while running with at least one slot', () => {
    const running = proposalFixture({
      status: 'running',
      receipts: [
        { status: 'done' },
        { ref: 'hero', status: 'ready', versionId: 'version', assetId: 'asset' },
      ],
    });
    expect(states(running)).toEqual(['run:done:-', 'place:open:-', 'deliver:locked:needsPlace']);
    expect(actions(running)).toEqual(['place', 'reject']);
    const empty = proposalFixture({
      status: 'running',
      input: { ...running.input, placements: [] },
    });
    expect(states(empty)[1]).toBe('place:locked:needsPlacements');
    expect(actions(empty)).toEqual(['reject']);
  });

  it('opens Schedule and Publish together only once placed', () => {
    const placed = proposalFixture({ status: 'placed' });
    expect(states(placed)).toEqual(['run:done:-', 'place:done:-', 'deliver:open:-']);
    expect(actions(placed)).toEqual(['publish', 'reject', 'schedule']);
  });

  it('offers nothing while applying, and closes what was never reached when it ends', () => {
    expect(states(proposalFixture({ status: 'applying' }))).toEqual([
      'run:locked:applying',
      'place:locked:applying',
      'deliver:locked:applying',
    ]);
    expect(actions(proposalFixture({ status: 'applying' }))).toEqual([]);
    expect(states(proposalFixture({ status: 'delivered' }))).toEqual([
      'run:done:-',
      'place:done:-',
      'deliver:done:-',
    ]);
    expect(actions(proposalFixture({ status: 'delivered' }))).toEqual([]);
    for (const status of ['rejected', 'failed'] as const) {
      expect(states(proposalFixture({ status }))).toEqual([
        'run:closed:ended',
        'place:closed:ended',
        'deliver:closed:ended',
      ]);
      expect(actions(proposalFixture({ status }))).toEqual([]);
    }
  });
});

describe('isEditable', () => {
  it('allows edits only on an idle proposed proposal', () => {
    expect(isEditable(proposalFixture(), false)).toBe(true);
    expect(isEditable(proposalFixture(), true)).toBe(false);
    expect(isEditable(proposalFixture({ status: 'running' }), false)).toBe(false);
  });
});

describe('input edits', () => {
  const input = proposalFixture().input;

  it('writes a prompt under the key the node already uses', () => {
    expect(promptKeyOf(input.nodes[0]!)).toBe('text');
    expect(promptKeyOf(input.nodes[1]!)).toBe('positivePrompt');
    const next = withNodePrompt(input, 'hero', 'Golden hour');
    expect(next.nodes[1]?.data).toEqual({ model: 'nano-banana-3', positivePrompt: 'Golden hour' });
    expect(next.nodes[0]).toBe(input.nodes[0]!);
    expect(sameInput(next, input)).toBe(false);
    expect(sameInput(withNodePrompt(input, 'hero', 'A sunlit studio, linen shirt'), input)).toBe(
      true,
    );
  });

  it('gives a node without a prompt a positivePrompt', () => {
    const bare = { ...input, nodes: [{ ref: 'clip', type: 'video' }] };
    expect(promptKeyOf(bare.nodes[0]!)).toBeNull();
    expect(withNodePrompt(bare, 'clip', 'Slow pan').nodes[0]?.data).toEqual({
      positivePrompt: 'Slow pan',
    });
  });

  it('patches and removes one placement by index', () => {
    const patched = withPlacement(input, 0, { caption: 'New caption' });
    expect(patched.placements[0]?.caption).toBe('New caption');
    expect(patched.placements[0]?.platform).toBe('instagram');
    expect(withoutPlacement(input, 0).placements).toEqual([]);
  });
});

describe('costByRef', () => {
  it('maps quote lines back to refs and sums every run', () => {
    const quote = quoteFixture({
      runs: [quoteFixture().runs[0]!, quoteFixture().runs[0]!],
    });
    const costs = costByRef(quote, { hero: 'node-hero' });
    expect(costs.get('hero')).toEqual({ amountMinor: 80, unknownReason: null });
    expect(costs.has('brief')).toBe(false);
  });

  it('never prices an unpriced or unknown node at zero', () => {
    const run = quoteFixture().runs[0]!;
    const quote = quoteFixture({
      runs: [{ ...run, lines: [...run.lines, { ...run.lines[0]!, amount_minor: null }] }],
      unknown: [{ node_id: 'clip', reason: 'No price row for this model' }],
    });
    const costs = costByRef(quote, { hero: 'node-hero' });
    expect(costs.get('hero')?.amountMinor).toBeNull();
    expect(costs.get('clip')).toEqual({
      amountMinor: null,
      unknownReason: 'No price row for this model',
    });
  });

  it('is empty without a quote', () => {
    expect(costByRef(null, {}).size).toBe(0);
  });
});

describe('positional receipts', () => {
  const ready = { status: 'ready', ref: 'hero', assetId: 'asset-1', versionId: 'v-1' };

  it('reads slot i from receipt i + 1 only when the ref matches', () => {
    expect(slotReceipt(proposalFixture({ receipts: [{ status: 'done' }, ready] }), 0)).toEqual(
      ready,
    );
    expect(
      slotReceipt(proposalFixture({ receipts: [{ status: 'done' }, { ...ready, ref: 'x' }] }), 0),
    ).toBeNull();
    expect(slotReceipt(proposalFixture({ receipts: [ready] }), 0)).toBeNull();
    expect(slotReceipt(proposalFixture({ receipts: [{ status: 'done' }, ready] }), 1)).toBeNull();
  });

  it('reads the Canvas stage from the run receipt', () => {
    const stage = (overrides: Parameters<typeof proposalFixture>[0]) =>
      canvasStage(proposalFixture(overrides));
    expect(stage({})).toBe('notStarted');
    expect(stage({ status: 'applying' })).toBe('starting');
    expect(stage({ status: 'running', receipts: [{ status: 'saved' }] })).toBe('saved');
    expect(stage({ status: 'running', receipts: [{ status: 'queued', runId: 'r' }] })).toBe(
      'running',
    );
    expect(stage({ status: 'failed', receipts: [{ status: 'queued', runId: 'r' }] })).toBe(
      'failed',
    );
    expect(stage({ status: 'placed', receipts: [{ status: 'done', runId: 'r' }] })).toBe('done');
    expect(stage({ status: 'running', receipts: [ready] })).toBe('notStarted');
  });

  it('derives a slot stage only from fields the receipt carries', () => {
    expect(slotStage(null)).toBe('waiting');
    expect(slotStage({ status: 'ready', ref: 'hero' })).toBe('waiting');
    expect(slotStage(ready)).toBe('ready');
    expect(slotStage({ ...ready, status: 'placed', draftId: 'd' })).toBe('placed');
    expect(slotStage({ ...ready, status: 'scheduled', draftId: 'd' })).toBe('scheduled');
    expect(slotStage({ ...ready, status: 'published', draftId: 'd' })).toBe('published');
  });

  it('counts each step and fails the first step not done', () => {
    const progress = proposalProgress(
      proposalFixture({ status: 'failed', receipts: [{ status: 'done' }, ready] }),
    );
    expect(progress.steps.map((step) => [step.key, step.state, step.done, step.total])).toEqual([
      ['canvas', 'done', null, 1],
      ['outputs', 'done', 1, 1],
      ['planner', 'failed', 0, 1],
      ['delivery', 'waiting', 0, 1],
    ]);
    expect(progress.slots[0]?.stage).toBe('ready');
  });
});

describe('time and version helpers', () => {
  it('round-trips a datetime-local value to the same instant', () => {
    const iso = '2027-01-05T15:00:00.000Z';
    const local = toLocalInputValue(iso);
    expect(local).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/);
    expect(fromLocalInputValue(local)).toBe(iso);
    expect(toLocalInputValue('not a date')).toBe('');
    expect(fromLocalInputValue('')).toBeNull();
  });

  it('shortens a version id to eight characters', () => {
    expect(shortVersion('abcdef12-3456-4789-8abc-def012345678')).toBe('abcdef12');
  });
});
