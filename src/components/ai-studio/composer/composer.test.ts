import { describe, expect, it } from 'bun:test';
import type { AgentMentionReference, AiStudioComposerFrame } from '@continuum/contracts';
import {
  CANVAS_NO_CHANGE_WARNING_CODE,
  composerHistoryMessageSchema,
  ugcTalkingHeadPipelineCandidate,
} from '@continuum/contracts';
import { parseComposerFrame } from '@/lib/ai-studio/composer/streamCanvasComposer';
import {
  applyComposerFrame,
  buildHistoryPayload,
  type CanvasComposerState,
  type ComposerTurn,
  IDLE_COMPOSER_STATE,
  toCanvasComposerReferences,
} from './useCanvasComposer';

// The wire adds the envelope fields to every frame.
const line = (frame: Record<string, unknown>, seq = 0): string =>
  JSON.stringify({ ...frame, eventId: `evt_${seq}`, seq, ts: '2026-07-10T00:00:00.000Z' });

const fold = (frames: AiStudioComposerFrame[], from = IDLE_COMPOSER_STATE): CanvasComposerState =>
  frames.reduce(applyComposerFrame, from);

describe('parseComposerFrame', () => {
  it('parses a frame carrying its envelope', () => {
    const frame = parseComposerFrame(line({ type: 'composer.status', data: { message: 'Hi' } }));
    expect(frame).toMatchObject({ type: 'composer.status', data: { message: 'Hi' } });
  });

  it('drops a malformed line instead of throwing mid-stream', () => {
    expect(parseComposerFrame('{not json')).toBeNull();
    expect(parseComposerFrame('')).toBeNull();
  });

  it('drops a frame type this client does not know, leaving the rest of the run intact', () => {
    // A Backend that ships a new frame first must not blank the whole turn.
    expect(parseComposerFrame(line({ type: 'composer.telepathy', data: {} }))).toBeNull();
  });

  it('rejects a frame whose payload does not match its type', () => {
    expect(
      parseComposerFrame(line({ type: 'composer.graph', data: { nodeCount: 'six' } })),
    ).toBeNull();
  });
});

describe('applyComposerFrame — agent.delegated', () => {
  const delegation = (status: string, extra: Record<string, unknown> = {}) =>
    ({
      type: 'agent.delegated',
      data: {
        callId: 'call-1',
        callerAgent: 'canvas',
        calleeAgent: 'organic',
        query: 'What is working organically?',
        status,
        ...extra,
      },
    }) as unknown as AiStudioComposerFrame;

  it('records a delegation on the turn', () => {
    const state = fold([delegation('running')]);
    expect(state.delegations).toHaveLength(1);
    expect(state.delegations[0]).toMatchObject({ callId: 'call-1', status: 'running' });
  });

  it('folds running → completed into ONE card by callId', () => {
    const state = fold([
      delegation('running'),
      delegation('completed', { calleeSessionId: 'sess_1' }),
    ]);
    expect(state.delegations).toHaveLength(1);
    expect(state.delegations[0]).toMatchObject({
      status: 'completed',
      calleeSessionId: 'sess_1',
    });
  });

  it('keeps distinct calls apart', () => {
    const other = {
      type: 'agent.delegated',
      data: {
        callId: 'call-2',
        callerAgent: 'canvas',
        calleeAgent: 'jaina',
        query: 'And paid?',
        status: 'running',
      },
    } as unknown as AiStudioComposerFrame;

    expect(fold([delegation('running'), other]).delegations).toHaveLength(2);
  });

  it('parses off the wire through the composer frame parser', () => {
    const frame = parseComposerFrame(
      line({
        type: 'agent.delegated',
        data: {
          callId: 'call-1',
          callerAgent: 'canvas',
          calleeAgent: 'organic',
          query: 'q',
          status: 'running',
        },
      }),
    );
    expect(frame).toMatchObject({ type: 'agent.delegated' });
  });

  it('leaves the turn untouched for an unrelated frame', () => {
    const state = fold([
      { type: 'composer.status', data: { message: 'Working' } },
    ] as AiStudioComposerFrame[]);
    expect(state.delegations).toEqual([]);
  });
});

describe('applyComposerFrame', () => {
  it('accumulates progress lines in order', () => {
    const state = fold([
      { type: 'composer.status', data: { message: 'Reading your canvas…' } },
      { type: 'composer.status', data: { message: 'Laying out the workflow…' } },
    ] as AiStudioComposerFrame[]);

    expect(state.steps).toEqual(['Reading your canvas…', 'Laying out the workflow…']);
  });

  it('accumulates added node ids across writes but keeps the LATEST counts', () => {
    // A build followed by an edit emits composer.graph twice. Summing the counts
    // would double-report the canvas; dropping the ids would lose the built nodes.
    const state = fold([
      { type: 'composer.graph', data: { nodeCount: 2, edgeCount: 1, addedNodeIds: ['a', 'b'] } },
      { type: 'composer.graph', data: { nodeCount: 3, edgeCount: 2, addedNodeIds: ['c'] } },
    ] as AiStudioComposerFrame[]);

    expect(state.graph).toEqual({ nodeCount: 3, edgeCount: 2, addedNodeIds: ['a', 'b', 'c'] });
  });

  it('surfaces warnings without failing the turn', () => {
    const state = fold([
      { type: 'composer.warning', data: { message: 'no compatible handle from image to video' } },
      { type: 'response.done', data: { summary: 'Built it.', changed: true } },
    ] as AiStudioComposerFrame[]);

    expect(state.status).toBe('done');
    expect(state.warnings).toHaveLength(1);
    expect(state.summary).toBe('Built it.');
    expect(state.changed).toBe(true);
  });

  // A turn that answered without touching the canvas is COMPLETE. The Frontend used to
  // ignore `changed` entirely, so it rendered exactly like a build — same prose, same
  // node count, same Run button — with the no-change notice amber beside it as if
  // something had gone wrong.
  it('reads a turn that changed nothing as an answer, not a build', () => {
    const state = fold([
      { type: 'composer.graph', data: { nodeCount: 4, edgeCount: 3, addedNodeIds: [] } },
      {
        type: 'composer.warning',
        data: {
          message: 'Nothing on your canvas changed this turn.',
          code: CANVAS_NO_CHANGE_WARNING_CODE,
        },
      },
      {
        type: 'response.done',
        data: { summary: 'Your canvas already renders 4:5 — nothing to change.', changed: false },
      },
    ] as AiStudioComposerFrame[]);

    expect(state.status).toBe('done');
    expect(state.changed).toBe(false);
    // The no-change code carries the same fact `changed: false` does. Rendering it as a
    // warning too is what made a correct answer look like a failure.
    expect(state.warnings).toEqual([]);
  });

  it('ends in error when the agent reports one', () => {
    const state = fold([
      { type: 'response.error', data: { message: 'Vertex is unreachable.' } },
    ] as AiStudioComposerFrame[]);

    expect(state.status).toBe('error');
    expect(state.error).toBe('Vertex is unreachable.');
  });

  it('keeps the graph it landed even when the turn later errors — the nodes are real', () => {
    const state = fold([
      { type: 'composer.graph', data: { nodeCount: 2, edgeCount: 1, addedNodeIds: ['a', 'b'] } },
      { type: 'response.error', data: { message: 'The model gave up.' } },
    ] as AiStudioComposerFrame[]);

    expect(state.status).toBe('error');
    expect(state.graph?.nodeCount).toBe(2);
  });

  it('leaves state untouched for a frame it has no opinion on', () => {
    const state = fold([
      { type: 'tool.call', data: { toolCallId: '1', toolName: 'build_canvas', args: {} } },
    ] as AiStudioComposerFrame[]);

    expect(state).toEqual(IDLE_COMPOSER_STATE);
  });

  it('keeps the latest pipeline proposal off the wire, publishing nothing', () => {
    const request = ugcTalkingHeadPipelineCandidate({
      brandProfileId: '11111111-1111-4111-8111-111111111111',
    });
    const capability = {
      contract_version: 2,
      pipeline_id: '33333333-3333-4333-8333-333333333333',
      identity: {
        family_id: '44444444-4444-4444-8444-444444444444',
        revision: 1,
        contract_hash: 'a'.repeat(64),
      },
      name: request.name,
      source: 'brand',
      inputs: [],
      outputs: [{ output_id: 'video', kind: 'asset', label: 'Video', media: 'video', count: 1 }],
      execution_policy: {
        runtime: 'server',
        timeout_seconds: 600,
        max_attempts: 1,
        max_generations: 3,
      },
      cost_policy: {
        currency: 'USD',
        max_amount_minor: null,
        approval: 'within_limit',
        on_exceed: 'refuse',
      },
      quality_policy: {
        minimum_score: 0.7,
        required_checks: ['persona_match'],
        on_failure: 'refuse',
      },
    };
    const proposal = (name: string, seq: number) =>
      parseComposerFrame(
        line(
          {
            type: 'composer.pipeline_proposal',
            data: { request: { ...request, name }, capability: { ...capability, name } },
          },
          seq,
        ),
      );
    const first = proposal('First draft', 1);
    const second = proposal('Checked draft', 2);
    expect(first?.type).toBe('composer.pipeline_proposal');

    const state = fold([first, second] as AiStudioComposerFrame[]);

    expect(state.pipelineProposal?.request.name).toBe('Checked draft');
    expect(state.pipelineProposal?.capability.name).toBe('Checked draft');
    expect(state.pipelineProposal?.outcome).toBeUndefined();
    expect(state.status).toBe('idle');
  });

  it('parses an optimistic composer patch without treating it as narration', () => {
    const frame = parseComposerFrame(
      line({
        type: 'composer.patch',
        data: {
          nodes: [{ id: 'prompt', type: 'string', position: { x: 0, y: 0 }, data: {} }],
          edges: [],
        },
      }),
    );
    expect(frame?.type).toBe('composer.patch');
  });
});

describe('buildHistoryPayload', () => {
  const turn = (
    prompt: string,
    state: Partial<CanvasComposerState>,
    id = prompt,
  ): ComposerTurn => ({
    id,
    prompt,
    state: { ...IDLE_COMPOSER_STATE, ...state },
  });

  it('maps finished turns to user/assistant pairs, in order', () => {
    const history = buildHistoryPayload([
      turn('suggest a codename', { status: 'done', summary: 'Nightowl.' }),
      turn('use it', { status: 'done', summary: 'Renamed the node to Nightowl.' }),
    ]);
    expect(history).toEqual([
      { role: 'user', content: 'suggest a codename' },
      { role: 'assistant', content: 'Nightowl.' },
      { role: 'user', content: 'use it' },
      { role: 'assistant', content: 'Renamed the node to Nightowl.' },
    ]);
  });

  it('skips turns still running — they have nothing to remember yet', () => {
    const history = buildHistoryPayload([
      turn('first', { status: 'done', summary: 'Done.' }),
      turn('in flight', { status: 'running' }),
    ]);
    expect(history).toHaveLength(2);
    expect(history[0]?.content).toBe('first');
  });

  it('remembers failures as failures, not silence', () => {
    const history = buildHistoryPayload([
      turn('do the thing', { status: 'error', error: 'Vertex is unreachable.' }),
    ]);
    expect(history[1]?.role).toBe('assistant');
    expect(history[1]?.content).toContain('failed');
    expect(history[1]?.content).toContain('Vertex is unreachable.');
  });

  it('clamps to the schema caps: last 12 messages, 2000 chars each', () => {
    const turns = Array.from({ length: 10 }, (_, i) =>
      turn(`prompt ${i} ${'x'.repeat(3000)}`, { status: 'done', summary: `reply ${i}` }, `t${i}`),
    );
    const history = buildHistoryPayload(turns);
    expect(history).toHaveLength(12);
    // The WINDOW keeps the most recent exchanges.
    expect(history.at(-1)?.content).toBe('reply 9');
    expect(history[0]?.content.length).toBeLessThanOrEqual(2000);
    // Every entry passes the wire schema.
    for (const message of history) {
      expect(composerHistoryMessageSchema.safeParse(message).success).toBe(true);
    }
  });
});

describe('toCanvasComposerReferences', () => {
  it('keeps only exact skill/media references and deduplicates by type + id', () => {
    const references: AgentMentionReference[] = [
      { id: 'skill-1', type: 'skill', label: 'Bold', source: 'canvas' },
      { id: 'asset-1', type: 'media_asset', label: 'Hero', source: 'canvas' },
      { id: 'skill-1', type: 'skill', label: 'Bold duplicate', source: 'canvas' },
      { id: 'doc-1', type: 'document', label: 'Brief', source: 'canvas' },
    ];
    expect(toCanvasComposerReferences(references)).toEqual([
      { id: 'skill-1', type: 'skill', label: 'Bold' },
      { id: 'asset-1', type: 'media_asset', label: 'Hero' },
    ]);
  });

  it('carries signal grabs (trend / event / question) through to the wire', () => {
    const references: AgentMentionReference[] = [
      { id: 'trend-1', type: 'trend', label: 'Quiet luxury', source: 'canvas' },
      { id: 'event-1', type: 'event', label: 'Black Friday', source: 'canvas' },
      { id: 'question-1', type: 'question', label: 'How do I…', source: 'canvas' },
    ];
    expect(toCanvasComposerReferences(references)).toEqual([
      { id: 'trend-1', type: 'trend', label: 'Quiet luxury' },
      { id: 'event-1', type: 'event', label: 'Black Friday' },
      { id: 'question-1', type: 'question', label: 'How do I…' },
    ]);
  });
});

describe('applyComposerFrame — the agent panel', () => {
  const PLAN = {
    steps: [
      { action: 'add', label: 'Lay out three shots', nodeIds: [] },
      { action: 'run', label: 'Generate them', nodeIds: ['gen'] },
    ],
  };
  const result = (toolName: string, payload: unknown, ok = true) =>
    ({
      type: 'tool.result',
      data: { toolCallId: `call-${toolName}`, toolName, ok, result: payload },
    }) as AiStudioComposerFrame;

  it('takes the plan from plan_turn', () => {
    expect(fold([result('plan_turn', PLAN)]).plan).toEqual(PLAN);
  });

  it('takes the nodes to run from run_nodes', () => {
    expect(fold([result('run_nodes', { nodeIds: ['gen'] })]).runRequest).toEqual({
      nodeIds: ['gen'],
    });
  });

  it('ignores a refused call and a result the contract does not accept', () => {
    const state = fold([
      result('plan_turn', PLAN, false),
      result('run_nodes', { nodeIds: [] }),
      result('build_canvas', { nodeIds: ['gen'] }),
    ]);
    expect(state.plan).toBeNull();
    expect(state.runRequest).toBeNull();
  });
});
