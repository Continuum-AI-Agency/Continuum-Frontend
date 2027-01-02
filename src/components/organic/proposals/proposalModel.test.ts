import { describe, expect, it } from 'bun:test';
import {
  CREATIVE_STEP_FAILURE_TEXT,
  creativeProposalSchema,
  type PublishAccountCandidate,
} from '@continuum/contracts';
import { PAST, proposalFixture, quoteFixture } from './proposalFixture';
import {
  allowedActions,
  autoRepriceKey,
  canvasStage,
  changeCount,
  costByRef,
  type DestinationLock,
  destinationCounts,
  destinationLock,
  fromLocalInputValue,
  isEditable,
  missingHandoffTargets,
  openReviewNotes,
  placementSplit,
  priceChange,
  promptKeyOf,
  proposalGates,
  proposalProgress,
  revisionChanges,
  sameInput,
  shortVersion,
  slotDestination,
  slotReceipt,
  slotStage,
  stepFailure,
  toLocalInputValue,
  withNodePrompt,
  withoutPlacement,
  withPlacement,
  withPlacementAccount,
} from './proposalModel';

const idle = {
  busy: false,
  dirty: false,
  now: Date.parse('2026-12-19T12:00:00Z'),
  destination: null as DestinationLock | null,
};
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

  // INMEDIA E13: the plan was approved with no slots, so the images were paid for and no post was made.
  it('keeps Run shut when the Planner asked for posts and the proposal has no slot', () => {
    const fixture = proposalFixture();
    const empty = proposalFixture({ input: { ...fixture.input, placements: [] } });
    expect(states(empty)[0]).toBe('run:open:-');
    const wantsPosts = { ...idle, wantsPosts: true };
    expect(states(empty, wantsPosts)[0]).toBe('run:locked:needsPlacements');
    expect(actions(empty, wantsPosts)).toEqual(['reject']);
    expect(states(fixture, wantsPosts)[0]).toBe('run:open:-');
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

  it('follows a canvas-only run as its one Canvas step, done only once the receipt says so', () => {
    const roomOnly = (overrides: Parameters<typeof proposalFixture>[0]) => {
      const base = proposalFixture(overrides);
      return { ...base, input: { ...base.input, placements: [] } };
    };
    const states = (proposal: ReturnType<typeof proposalFixture>) =>
      proposalProgress(proposal).steps.map((step) => `${step.key}:${step.state}`);
    expect(states(roomOnly({ status: 'applying' }))).toEqual(['canvas:active']);
    expect(
      states(roomOnly({ status: 'running', receipts: [{ status: 'queued', runId: 'r' }] })),
    ).toEqual(['canvas:active']);
    expect(
      states(roomOnly({ status: 'running', receipts: [{ status: 'done', runId: 'r' }] })),
    ).toEqual(['canvas:done']);
    expect(
      states(roomOnly({ status: 'failed', receipts: [{ status: 'queued', runId: 'r' }] })),
    ).toEqual(['canvas:failed']);
    expect(states(roomOnly({ status: 'failed' }))).toEqual(['canvas:failed']);
  });
});

describe('automatic price refresh', () => {
  const now = Date.parse('2026-12-19T12:00:00Z');
  const expired = proposalFixture({ quote: quoteFixture({ expires_at: PAST }) });

  it('names the clean saved revision whose price expired', () => {
    expect(autoRepriceKey(expired, { now, clean: true })).toBe(`${expired.id}/${expired.revision}`);
  });

  it('never refreshes with local edits, a live or missing price, or after review', () => {
    expect(autoRepriceKey(expired, { now, clean: false })).toBeNull();
    expect(autoRepriceKey(proposalFixture(), { now, clean: true })).toBeNull();
    expect(autoRepriceKey({ ...expired, quote: null }, { now, clean: true })).toBeNull();
    for (const status of ['applying', 'running', 'placed', 'rejected', 'failed'] as const)
      expect(autoRepriceKey({ ...expired, status }, { now, clean: true })).toBeNull();
  });
});

describe('revision changes', () => {
  const base = proposalFixture();
  const slot = base.input.placements[0]!;
  const earlier = (overrides: Partial<NonNullable<typeof base.previous>> = {}) => ({
    revision: 1,
    baseRevision: base.baseRevision,
    input: base.input,
    quote: base.quote,
    ...overrides,
  });
  const changesOf = (overrides: Parameters<typeof proposalFixture>[0]) => {
    const proposal = proposalFixture(overrides);
    return revisionChanges(proposal, proposal.quote);
  };

  it('compares only against an older revision of the same proposal', () => {
    expect(changesOf({})).toBeNull();
    expect(changesOf({ previous: earlier({ revision: 2 }) })).toBeNull();
    expect(changesOf({ previous: earlier({ revision: 3 }) })).toBeNull();
  });

  it('counts nothing when only the price expiry moved', () => {
    const changes = changesOf({ previous: earlier({ quote: quoteFixture({ expires_at: PAST }) }) });
    expect(changes && changeCount(changes)).toBe(0);
    expect(priceChange(changes)).toBeNull();
  });

  it('reads a prompt, model, setting and input change on the same node', () => {
    const changes = changesOf({
      input: {
        ...base.input,
        nodes: [
          { ref: 'brief', type: 'text', data: { text: 'Spring linen, warm light' } },
          {
            ref: 'hero',
            type: 'imageGeneration',
            data: {
              model: 'nano-banana-4',
              positivePrompt: 'A sunlit studio',
              aspectRatio: '4:5',
            },
          },
        ],
        connections: [{ from_ref: 'brief', to_ref: 'hero', fromHandle: 'image', role: 'style' }],
      },
      previous: earlier(),
    });
    expect(changes?.nodes).toEqual([
      {
        kind: 'changed',
        ref: 'hero',
        type: 'imageGeneration',
        fields: [
          { field: 'prompt', before: 'A sunlit studio, linen shirt', after: 'A sunlit studio' },
          { field: 'model', before: 'nano-banana-3', after: 'nano-banana-4' },
          { field: 'setting', key: 'aspectRatio', before: null, after: '4:5' },
          { field: 'inputs', before: 'brief (prompt)', after: 'brief:image (style)' },
        ],
      },
    ]);
  });

  it('reads edits to existing nodes by their steps and reviewed summary', () => {
    const edit = (count: number) => ({
      kind: 'timeline' as const,
      ref: 'reel',
      operations: Array.from({ length: count }, (_, at) => ({ op: 'trim', at })),
    });
    const summary = (text: string) => [{ ref: 'reel', label: 'Reel', summary: text }];
    const changes = changesOf({
      input: { ...base.input, edits: [edit(3)] },
      editReview: summary('Trim three clips'),
      previous: earlier({
        input: { ...base.input, edits: [edit(2)] },
        editReview: summary('Trim two clips'),
      }),
    });
    expect(changes?.nodes).toEqual([
      {
        kind: 'changed',
        ref: 'reel',
        type: 'timelineEditor',
        fields: [
          {
            field: 'steps',
            before: 2,
            after: 3,
            summaryBefore: 'Trim two clips',
            summaryAfter: 'Trim three clips',
          },
        ],
      },
    ]);
  });

  it('reads an edited post as one change, and a moved post as removed and added', () => {
    const edited = changesOf({
      input: {
        ...base.input,
        placements: [{ ...slot, caption: 'New words', scheduledAt: '2027-01-06T15:00:00.000Z' }],
      },
      previous: earlier(),
    });
    expect(edited?.slots).toEqual([
      {
        kind: 'changed',
        placement: { ...slot, caption: 'New words', scheduledAt: '2027-01-06T15:00:00.000Z' },
        fields: [
          {
            field: 'scheduledAt',
            before: slot.scheduledAt,
            after: '2027-01-06T15:00:00.000Z',
          },
          { field: 'caption', before: slot.caption, after: 'New words' },
        ],
      },
    ]);
    const moved = changesOf({
      input: { ...base.input, placements: [{ ...slot, ref: 'brief', platform: 'facebook' }] },
      previous: earlier(),
    });
    expect(moved?.slots.map((change) => change.kind)).toEqual(['added', 'removed']);
  });

  it('matches an existing Planner draft by its id even when its piece changed', () => {
    const draft = { ...slot, draftId: '33333333-3333-4333-8333-333333333333' };
    const moved = changesOf({
      input: { ...base.input, placements: [{ ...draft, platform: 'facebook' }] },
      previous: earlier({ input: { ...base.input, placements: [draft] } }),
    });
    expect(moved?.slots.map((change) => change.kind)).toEqual(['added', 'removed']);
    const changes = changesOf({
      input: { ...base.input, placements: [{ ...draft, ref: 'brief' }] },
      previous: earlier({ input: { ...base.input, placements: [draft] } }),
    });
    expect(changes?.slots).toEqual([
      {
        kind: 'changed',
        placement: { ...draft, ref: 'brief' },
        fields: [{ field: 'ref', before: 'hero', after: 'brief' }],
      },
    ]);
  });

  it('reports the old and new price, and offers the earlier one only when an amount moved', () => {
    const changes = changesOf({
      quote: quoteFixture({ expected_minor: 55 }),
      previous: earlier(),
    });
    expect(changes?.price).toEqual({
      before: { expectedMinor: 40, worstCaseMinor: 120, unknown: 0 },
      after: { expectedMinor: 55, worstCaseMinor: 120, unknown: 0 },
    });
    expect(priceChange(changes)?.before.expectedMinor).toBe(40);
    const unpricedBefore = changesOf({ previous: earlier({ quote: null }) });
    expect(unpricedBefore?.price?.before).toBeNull();
    expect(priceChange(unpricedBefore)).toBeNull();
    const withheld = proposalFixture({ previous: earlier() });
    expect(revisionChanges(withheld, null)?.price?.after).toBeNull();
  });

  it('notes a new title and a newer Canvas base', () => {
    const changes = changesOf({
      baseRevision: 5,
      input: { ...base.input, title: 'Summer drop hero' },
      previous: earlier({ baseRevision: 4 }),
    });
    expect(changes?.title).toEqual({ before: 'Spring drop hero', after: 'Summer drop hero' });
    expect(changes?.canvasMoved).toBe(true);
    expect(changes && changeCount(changes)).toBe(2);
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

describe('existing Planner drafts in a proposal', () => {
  const DRAFT = 'aaaaaaaa-aaaa-4aaa-8aaa-000000000001';
  const base = proposalFixture().input;
  const target = { ...base.placements[0]!, draftId: DRAFT, draftRevision: 'r1' };
  const input = {
    ...base,
    placements: [target, { ...base.placements[0]!, scheduledAt: '2027-01-06T15:00:00.000Z' }],
  };

  it('counts updates apart from new posts', () => {
    expect(placementSplit(input)).toEqual({ updates: 1, created: 1 });
  });

  it('keeps an existing draft on its Planner time while its caption stays editable', () => {
    const moved = withPlacement(input, 0, {
      scheduledAt: '2030-01-01T00:00:00.000Z',
      caption: 'Nuevo',
    });
    expect(moved.placements[0]).toEqual({ ...target, caption: 'Nuevo' });
    const fresh = withPlacement(input, 1, { scheduledAt: '2030-01-01T00:00:00.000Z' });
    expect(fresh.placements[1]?.scheduledAt).toBe('2030-01-01T00:00:00.000Z');
  });

  it('names each selected post the proposal leaves out, in selection order', () => {
    const selected = [
      { draftId: 'aaaaaaaa-aaaa-4aaa-8aaa-000000000009', label: 'Facebook · lun 4' },
      { draftId: DRAFT, label: 'Instagram · lun 4' },
    ];
    expect(missingHandoffTargets(input, selected)).toEqual([selected[0]]);
    expect(missingHandoffTargets(input, [])).toEqual([]);
  });

  it('names the post whose time has no slot when its network has fewer slots than posts', () => {
    const planned = (label: string, scheduledAt: string) => ({
      draftId: label,
      label,
      slot: { platform: 'instagram' as const, scheduledAt },
    });
    const fresh = {
      placements: [{ ...input.placements[1]!, platform: 'instagram' as const, draftId: undefined }],
    };
    const at = fresh.placements[0]!.scheduledAt;
    const later = new Date(Date.parse(at) + 3_600_000).toISOString();
    const targets = [planned('one', at), planned('two', later)];
    expect(missingHandoffTargets(fresh, targets)).toEqual([targets[1]!]);
  });

  it('a slot moved to another time still covers its post; a network it lacks does not', () => {
    const at = input.placements[1]!.scheduledAt;
    const moved = new Date(Date.parse(at) + 3_600_000).toISOString();
    const planned = (platform: 'instagram' | 'facebook') => ({
      draftId: platform,
      label: platform,
      slot: { platform, scheduledAt: at },
    });
    const fresh = {
      placements: [
        {
          ...input.placements[1]!,
          platform: 'instagram' as const,
          draftId: undefined,
          scheduledAt: moved,
        },
      ],
    };
    const targets = [planned('instagram'), planned('facebook')];
    expect(missingHandoffTargets(fresh, targets)).toEqual([targets[1]!]);
  });
});

describe('openReviewNotes', () => {
  const base = proposalFixture();
  const slot = base.input.placements[0]!;
  const week = proposalFixture({
    input: {
      ...base.input,
      nodes: [...base.input.nodes, { ref: 'martes', type: 'imageGeneration', data: {} }],
      placements: [
        slot,
        { ...slot, platform: 'facebook', accountId: 'fb-account-1' },
        {
          ...slot,
          ref: 'martes',
          caption: 'La primavera ya llegó.',
          scheduledAt: '2027-01-06T15:00:00.000Z',
        },
      ],
    },
    review: {
      notes: [
        { kind: 'repeatedHook', ref: 'martes', slots: [2], other: 'hero', otherSlot: 0 },
        { kind: 'unsourcedPromo', ref: 'hero', slots: [0, 1], text: '30% de descuento' },
        { kind: 'repeatedScene', ref: 'martes', slots: [] },
      ],
      sourced: [],
    },
  });

  it('returns the saved notes for the shown slots before spend', () => {
    expect(openReviewNotes(week, week.input)).toEqual(week.review!.notes);
  });

  it('follows a slot when an earlier one is removed and drops a note whose posts are gone', () => {
    const withoutInstagram = withoutPlacement(week.input, 0);
    expect(openReviewNotes(week, withoutInstagram)).toEqual([
      { kind: 'repeatedHook', ref: 'martes', slots: [1], other: 'hero' },
      { kind: 'unsourcedPromo', ref: 'hero', slots: [0], text: '30% de descuento' },
      { kind: 'repeatedScene', ref: 'martes', slots: [] },
    ]);
    const onlyHero = {
      ...week.input,
      placements: week.input.placements.slice(0, 2),
      nodes: base.input.nodes,
    };
    expect(openReviewNotes(week, onlyHero).map((note) => note.kind)).toEqual(['unsourcedPromo']);
  });

  it('keeps a note while the person edits that caption, and shows nothing once the run starts', () => {
    const edited = withPlacement(week.input, 0, { caption: 'Primavera sin descuentos.' });
    expect(openReviewNotes(week, edited)).toEqual(week.review!.notes);
    expect(openReviewNotes({ ...week, status: 'running' }, week.input)).toEqual([]);
    expect(openReviewNotes(proposalFixture(), base.input)).toEqual([]);
  });
});

describe('stepFailure', () => {
  it('reads the recorded failure by kind, never by its stored sentence', () => {
    const failed = (error: string) => proposalFixture({ status: 'failed', error });
    expect(stepFailure(failed(CREATIVE_STEP_FAILURE_TEXT.approval_interrupted))).toEqual({
      kind: 'approval_interrupted',
      recovery: 'check_canvas_and_planner',
      retrySafe: false,
    });
    expect(stepFailure(failed(CREATIVE_STEP_FAILURE_TEXT.run_interrupted))?.retrySafe).toBe(true);
    expect(stepFailure(failed('relation "x" does not exist'))?.kind).toBe('step_stopped');
  });

  it('warns about a partial placement while the finished drafts stay', () => {
    const partial = proposalFixture({
      status: 'running',
      error: CREATIVE_STEP_FAILURE_TEXT.placement_partial,
    });
    expect(stepFailure(partial)).toEqual({
      kind: 'placement_partial',
      recovery: 'check_planner',
      retrySafe: true,
    });
    expect(stepFailure(proposalFixture({ status: 'running' }))).toBeNull();
    expect(stepFailure(proposalFixture({ status: 'proposed', error: 'x' }))).toBeNull();
  });
});

describe('destinations', () => {
  const candidate = (
    id: string,
    handle: string,
    overrides: Partial<PublishAccountCandidate> = {},
  ): PublishAccountCandidate => ({
    id,
    platform: 'instagram',
    handle,
    displayName: null,
    avatarUrl: null,
    needsReauth: false,
    isDefault: false,
    ...overrides,
  });
  const studio = candidate('ig-1', 'studio', {
    aliases: [{ id: 'ig-1-twin', needsReauth: false }],
  });
  const other = candidate('ig-2', 'other');
  const slot = { platform: 'instagram' as const, accountId: 'ig-1' };

  it('is ready only when a new post goes to the chosen "Post to" account', () => {
    expect(slotDestination(slot, [studio, other], { instagram: 'ig-1' }, false)).toEqual({
      status: 'ready',
      platform: 'instagram',
      label: '@studio',
      chosenLabel: null,
    });
    // A twin link of the chosen account is that account.
    expect(slotDestination(slot, [studio], { instagram: 'ig-1-twin' }, false).status).toBe('ready');
  });

  it('never follows a later choice: a different "Post to" is not_reviewed and names both', () => {
    expect(slotDestination(slot, [studio, other], { instagram: 'ig-2' }, false)).toEqual({
      status: 'not_reviewed',
      platform: 'instagram',
      label: '@studio',
      chosenLabel: '@other',
    });
  });

  it('separates no choice with one account (missing) from several (ambiguous)', () => {
    expect(slotDestination(slot, [studio], {}, false).status).toBe('missing');
    expect(slotDestination(slot, [studio, other], {}, false).status).toBe('ambiguous');
  });

  it('blocks an expired account and one that is no longer the brand’s', () => {
    expect(
      slotDestination(slot, [{ ...studio, needsReauth: true }], { instagram: 'ig-1' }, false)
        .status,
    ).toBe('reconnect');
    expect(slotDestination(slot, [other], { instagram: 'ig-2' }, false)).toMatchObject({
      status: 'not_reviewed',
      label: null,
    });
    // Same id on another network is not this slot's account.
    expect(
      slotDestination(slot, [{ ...studio, platform: 'facebook' }], { instagram: 'ig-1' }, false)
        .status,
    ).toBe('not_reviewed');
  });

  it('keeps an existing draft on its own account whatever "Post to" says', () => {
    expect(
      slotDestination({ ...slot, draftId: 'd1' }, [studio, other], { instagram: 'ig-2' }, false)
        .status,
    ).toBe('ready');
  });

  it('reads as checking while accounts load, and that locks too', () => {
    const checking = slotDestination(slot, [], {}, true);
    expect(checking.status).toBe('checking');
    expect(destinationLock([checking])).toBe('checking');
  });

  it('reports the most serious lock across slots, null when all are ready', () => {
    const ready = slotDestination(slot, [studio], { instagram: 'ig-1' }, false);
    const missing = slotDestination(slot, [studio], {}, false);
    const expired = slotDestination(slot, [{ ...studio, needsReauth: true }], {}, false);
    expect(destinationLock([ready])).toBeNull();
    expect(destinationLock([ready, missing])).toBe('missing');
    expect(destinationLock([missing, expired])).toBe('reconnect');
  });

  it('counts each network and account once', () => {
    const ready = slotDestination(slot, [studio], { instagram: 'ig-1' }, false);
    expect(destinationCounts([ready, ready])).toEqual([
      { platform: 'instagram', label: '@studio', count: 2 },
    ]);
  });

  it('locks place and deliver, never run, on a destination problem', () => {
    const blocked = { ...idle, destination: 'not_reviewed' as const };
    expect(states(proposalFixture(), blocked)[0]).toBe('run:open:-');
    expect(
      states(
        proposalFixture({
          status: 'running',
          receipts: [
            { status: 'done' },
            { ref: 'hero', status: 'ready', versionId: 'v', assetId: 'a' },
          ],
        }),
        blocked,
      )[1],
    ).toBe('place:locked:destinationNotReviewed');
    expect(states(proposalFixture({ status: 'placed' }), blocked)[2]).toBe(
      'deliver:locked:destinationNotReviewed',
    );
    expect(actions(proposalFixture({ status: 'placed' }), blocked)).toEqual(['reject']);
  });

  it('changes a new slot’s account on purpose, never an existing draft’s', () => {
    const input = proposalFixture().input;
    expect(withPlacementAccount(input, 0, 'ig-2').placements[0]?.accountId).toBe('ig-2');
    const existing = {
      ...input,
      placements: [{ ...input.placements[0]!, draftId: '33333333-3333-4333-8333-333333333333' }],
    };
    expect(withPlacementAccount(existing, 0, 'ig-2').placements[0]?.accountId).toBe('ig-account-1');
  });
});
