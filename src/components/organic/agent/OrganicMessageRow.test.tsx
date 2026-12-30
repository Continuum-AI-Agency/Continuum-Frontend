import { afterAll, afterEach, describe, expect, it, mock } from 'bun:test';
import type { HeadlessBatchStatus } from '@continuum/contracts';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, fireEvent } from '@testing-library/react';
import { type ComponentType, useMemo } from 'react';
import { ChatTranscript } from '@/components/chat/ChatTranscript';
import { render, renderHook } from '@/i18n/__tests__/render';
import { collectResults } from './OrganicResultCard';

Object.assign(global.window, {
  SyntaxError: globalThis.SyntaxError,
  Error: globalThis.Error,
  TypeError: globalThis.TypeError,
});

// The render counter rides the one component every row renders, keyed by message id. The
// wrapper renders the REAL ChatMessage, so the process-wide module mock changes nothing
// for any other spec in the same run except that this map fills up.
const rendersById = new Map<string, number>();
const realChatMessage = await import('@/components/chat/ChatMessage');
const RealChatMessage = realChatMessage.ChatMessage;
mock.module('@/components/chat/ChatMessage', () => ({
  ...realChatMessage,
  ChatMessage: (props: Parameters<typeof RealChatMessage>[0]) => {
    rendersById.set(props.id, (rendersById.get(props.id) ?? 0) + 1);
    return <RealChatMessage {...props} />;
  },
}));

// Rows open drafts through the canonical planner opener, which needs an app router.
const realNavigation = await import('next/navigation');
const router = { push: () => {} };
mock.module('next/navigation', () => ({ ...realNavigation, useRouter: () => router }));

const { OpenPlannerDraftProvider } = await import('../openPlannerDraft');
const { NO_ACTIVE_STAGES, OrganicMessageRow, rowRunState, useStableRowActions } = await import(
  './OrganicMessageRow'
);
const { initialPanelState, panelReducer } = await import('./useOrganicAgentReducer');
type RowProps = import('./OrganicMessageRow').OrganicMessageRowProps;
type PanelState = import('./useOrganicAgentReducer').PanelState;

const noop = () => {};
const ACTIONS: RowProps['actions'] = {
  onEnrichDraft: noop,
  onGenerateMedia: noop,
  onRetryJob: noop,
  onPlanDecision: noop,
  onStartBulkRun: noop,
  onUseAsset: noop,
  onSkillSaved: noop,
  onRetryTurn: noop,
};
const THREAD_LENGTH = 60;
const DELTAS = 10;
// Assistant turns that called a tool: the only rows that read run state.
const TOOL_ROWS = new Set(['m1', 'm3']);

function seedState(): PanelState {
  const messages = Array.from({ length: THREAD_LENGTH }, (_, i) => ({
    id: `m${i}`,
    role: i % 2 === 0 ? ('user' as const) : ('assistant' as const),
    content: `turn ${i}`,
    ...(TOOL_ROWS.has(`m${i}`)
      ? { toolCalls: [{ toolCallId: `call-${i}`, toolName: 'generatePosts', args: {} }] }
      : {}),
  }));
  const streamingId = `m${THREAD_LENGTH - 1}`;
  return { ...initialPanelState(), messages, streamingMessageId: streamingId };
}

// The panel's own wiring, minus the panel: the same state slices and the same stable
// actions object it hands every row.
function Transcript({ state, Row }: { state: PanelState; Row: ComponentType<RowProps> }) {
  const pipelineCardsByToolCallId = useMemo(() => {
    const byToolCallId = new Map<string, PanelState['pipeline'][string][]>();
    for (const card of Object.values(state.pipeline)) {
      if (card.toolCallId) byToolCallId.set(card.toolCallId, [card]);
    }
    return byToolCallId;
  }, [state.pipeline]);
  const runState = {
    pipeline: state.pipeline,
    pipelineCardsByToolCallId,
    planItemStatus: state.planItemStatus,
    bulkRuns: state.bulkRuns,
    jobs: state.jobs,
  };
  return (
    <ChatTranscript anchors={[]}>
      {state.messages.map((msg) => (
        <Row
          key={msg.id}
          msg={msg}
          brandId="brand-1"
          isStreamingRow={msg.id === state.streamingMessageId}
          activeStages={NO_ACTIVE_STAGES}
          autoRetryPending={state.pendingAutoRetry === msg.id}
          isStreaming
          inputDisabled
          {...rowRunState(msg, runState)}
          actions={ACTIONS}
        />
      ))}
    </ChatTranscript>
  );
}

/** Rows rendered per STREAM_DELTA, driven through the real reducer. */
function measureRowRendersPerDelta(Row: ComponentType<RowProps>): number[] {
  let state = seedState();
  const { rerender } = render(<Transcript Row={Row} state={state} />);
  const perDelta: number[] = [];
  for (let i = 0; i < DELTAS; i++) {
    rendersById.clear();
    state = panelReducer(state, { type: 'STREAM_DELTA', delta: ` token${i}` });
    rerender(<Transcript Row={Row} state={state} />);
    perDelta.push([...rendersById.values()].reduce((sum, n) => sum + n, 0));
  }
  return perDelta;
}

// Module mocks are process-wide in bun: hand the next spec the real modules back.
afterAll(() => mock.restore());

describe('OrganicMessageRow render cost', () => {
  it('reads a result once across 12 streaming text deltas', () => {
    const initial = seedState();
    const last = initial.messages.at(-1)!;
    const read = mock(() => ({ kind: 'metrics', metrics: [{ key: 'views', value: 227 }] }));
    const event = {
      toolName: 'getAccountAnalytics',
      toolCallId: 'insights',
      args: {},
      ok: true,
      result: {
        get presentation() {
          return read();
        },
      },
    };
    let state: PanelState = { ...initial, messages: [{ ...last, toolCalls: [event] }] };
    const view = render(<Transcript state={state} Row={OrganicMessageRow} />);
    expect(view.getByText('227')).toBeTruthy();
    for (let i = 0; i < 12; i++) {
      state = panelReducer(state, { type: 'STREAM_DELTA', delta: ' token' });
      view.rerender(<Transcript state={state} Row={OrganicMessageRow} />);
    }
    expect(read).toHaveBeenCalledTimes(1);
  });
  it('matches only the producing tool and exact ref, including out-of-order frames', () => {
    const item = (draftId: string) => ({
      ref: { type: 'draft' as const, draftId },
      kind: 'image' as const,
    });
    const strip = (toolCallId: string) => ({
      type: 'media_strip' as const,
      data: { toolCallId, toolName: 'listDrafts', items: [item('a'), item('b')], total: 4 },
    });
    const calls = [
      {
        toolCallId: 'week',
        toolName: 'listDrafts',
        args: {},
        ok: true,
        result: { presentation: { kind: 'planner', posts: [{ id: 'a', mediaKey: 'draft:a' }] } },
      },
    ];
    expect(collectResults(calls, undefined).results.get('week')?.media.size).toBe(0);
    const { results, remaining } = collectResults(calls, [strip('other'), strip('week')]);
    expect(results.get('week')?.media.get('draft:a')).toEqual(item('a'));
    expect(remaining).toEqual([
      strip('other'),
      { type: 'media_strip', data: { ...strip('week').data, items: [item('b')], total: 3 } },
    ]);
  });
  it('shows attributed evidence, keeps true zeroes and distinguishes ratios from percentage points', () => {
    const state = seedState();
    const event = {
      toolName: 'listCompetitorInstagramPosts',
      toolCallId: 'evidence',
      args: {},
      ok: true,
      result: {
        presentation: {
          kind: 'competitor',
          posts: Array.from({ length: 4 }, (_, i) => ({
            id: String(i),
            platform: 'instagram',
            account: '@atelier',
            caption: 'Detail ' + i,
            permalink: 'https://www.instagram.com/p/sample' + i + '/',
            metrics: [
              { key: 'views', value: 0 },
              { key: 'save_rate', value: 0.02, unit: 'ratio' },
              { key: 'hook_rate', value: 12, unit: 'percent' },
            ],
          })),
        },
      },
    };
    const result = render(
      <Transcript
        state={{ ...state, messages: [{ ...state.messages[1]!, toolCalls: [event] }] }}
        Row={OrganicMessageRow}
      />,
    );
    expect(result.getByText('Competitor posts')).toBeTruthy();
    for (const text of ['@atelier', '0', '2%', '12%'])
      expect(result.getAllByText(text)).toHaveLength(3);
    expect(result.queryByText('Detail 3')).toBeNull();
    expect(result.getAllByRole('link', { name: 'View post' })[1]?.getAttribute('href')).toBe(
      'https://www.instagram.com/p/sample1/',
    );
    fireEvent.click(result.getByText('Show 1 more'));
    expect(result.getByText('Detail 3')).toBeTruthy();
    fireEvent.click(result.getByText('Show less'));
    expect(result.queryByText('Detail 3')).toBeNull();
  });

  it('filters the timeline by calendar day, including multiple posts, then restores undated drafts', () => {
    const state = seedState();
    const event = {
      toolName: 'listDrafts',
      toolCallId: 'week',
      args: {},
      ok: true,
      result: {
        presentation: {
          kind: 'planner',
          posts: [
            { id: 'undated', caption: 'Unscheduled', status: 'draft' },
            { id: 'morning', at: '2027-01-02T08:00:00Z', caption: 'Studio' },
            { id: 'midnight', at: '2027-01-03T01:30:00+02:00', caption: 'Details' },
            { id: 'next', at: '2027-01-04', caption: 'Lookbook' },
          ],
        },
      },
    };
    const open = mock((_id: string | null, _day?: string) => {});
    const result = render(
      <OpenPlannerDraftProvider value={open}>
        <Transcript
          state={{ ...state, messages: [{ ...state.messages[1]!, toolCalls: [event] }] }}
          Row={OrganicMessageRow}
        />
      </OpenPlannerDraftProvider>,
    );
    const day = result.getByRole('button', { name: /Jan.*2.*2 posts/ });
    fireEvent.click(day);
    fireEvent.click(result.getByText('Open Planner'));
    expect(open).toHaveBeenCalledWith(null, '2027-01-02');
    expect(day.getAttribute('aria-pressed')).toBe('true');
    expect(result.getByText('Studio')).toBeTruthy();
    expect(result.getByText('Details')).toBeTruthy();
    expect(result.queryByText('Lookbook')).toBeNull();
    fireEvent.click(result.getByText('All posts'));
    expect(result.getByText('Lookbook')).toBeTruthy();
    fireEvent.click(result.getByText('Show 1 more'));
    expect(result.getByText('Unscheduled')).toBeTruthy();
  });

  it('opens the exact scheduled draft and keeps untrusted or failed result cards inert', () => {
    const open = mock((_id: string | null) => {});
    const state = seedState();
    const event = {
      toolName: 'listDrafts',
      toolCallId: 'week',
      args: {},
      ok: true,
      result: {
        presentation: {
          kind: 'planner',
          posts: [
            {
              id: 'draft-44',
              platform: 'instagram',
              caption: 'Cuff detail',
              status: 'scheduled',
              at: '2027-01-05T15:00:00Z',
            },
          ],
        },
      },
    };
    const view = (call: typeof event) => (
      <OpenPlannerDraftProvider value={open}>
        <Transcript
          state={{ ...state, messages: [{ ...state.messages[1]!, toolCalls: [call] }] }}
          Row={OrganicMessageRow}
        />
      </OpenPlannerDraftProvider>
    );
    const result = render(view(event));
    fireEvent.click(result.getByText('Cuff detail'));
    expect(open).toHaveBeenCalledWith('draft-44');
    expect(result.getByText('Scheduled')).toBeTruthy();
    result.rerender(view({ ...event, ok: false }));
    expect(result.queryByText('Cuff detail')).toBeNull();
    result.rerender(
      view({
        ...event,
        result: {
          presentation: {
            ...event.result.presentation,
            posts: [{ ...event.result.presentation.posts[0]!, id: '<invalid>' }],
          },
        },
      }),
    );
    expect(result.queryByText('Cuff detail')).toBeNull();
  });

  afterEach(() => {
    cleanup();
    rendersById.clear();
  });

  it('shows Canvas coverage and distinct post, trend and trial evidence in the transcript', () => {
    const state = seedState();
    const item = (kind: string, source: string, label: string, refId: string) => ({
      kind,
      source,
      label,
      refId,
      capturedAt: '2026-12-20T12:00:00Z',
    });
    const items = [
      item('top_post', 'getTopPosts', 'Duplicate trial', 'trial'),
      item('own_post_result', 'publishedPostAttribution', '42 saves', 'post'),
      item('trend', 'listTrends', 'Denim repairs', 'trend'),
      item('trial_result', 'trialLedger', 'Winner, 42% hook rate', 'trial'),
    ];
    const evidence = (brandId: string) => ({
      toolCallId: 'evidence',
      toolName: 'gatherAngleEvidence',
      args: {},
      result: { status: 'success', data: { brandId, windowDays: 7, items } },
    });
    const room = {
      toolCallId: 'canvas',
      toolName: 'readCreativeRoom',
      args: {},
      result: { roomId: 'room', total: 50, nodes: [{ selected: true }, { selected: false }] },
    };
    const message = state.messages[1]!;
    const view = (calls: NonNullable<typeof message.toolCalls>) => (
      <Transcript
        state={{ ...state, messages: [{ ...message, toolCalls: calls }] }}
        Row={OrganicMessageRow}
      />
    );
    const { getByText, queryByText, rerender } = render(view([room, evidence('brand-1')]));
    expect(getByText('2 of 50 nodes in context')).toBeTruthy();
    expect(getByText('1 selected on Canvas')).toBeTruthy();
    for (const label of ['42 saves', 'Denim repairs', 'Winner, 42% hook rate']) {
      expect(getByText(label)).toBeTruthy();
    }
    expect(queryByText('Duplicate trial')).toBeNull();
    rerender(view([{ ...room, ok: false }, evidence('brand-2')]));
    expect(queryByText('Denim repairs')).toBeNull();
    expect(queryByText('2 of 50 nodes in context')).toBeNull();
  });

  it('re-renders only the streaming row on a text delta', () => {
    const perDelta = measureRowRendersPerDelta(OrganicMessageRow);
    console.log(`[render-count] memoized rows: ${perDelta.join(',')} per delta`);
    expect(perDelta.every((count) => count <= 1)).toBe(true);
    expect(perDelta.every((count) => count === 1)).toBe(true);
  });

  it('baseline: the same rows unmemoized re-render the whole thread', () => {
    const Unmemoized = (OrganicMessageRow as unknown as { type: ComponentType<RowProps> }).type;
    const perDelta = measureRowRendersPerDelta(Unmemoized);
    console.log(`[render-count] unmemoized rows: ${perDelta.join(',')} per delta`);
    expect(perDelta.every((count) => count === THREAD_LENGTH)).toBe(true);
  });

  it('a pipeline frame re-renders only the turns that read run state', () => {
    let state = seedState();
    const { rerender } = render(<Transcript Row={OrganicMessageRow} state={state} />);
    rendersById.clear();
    state = panelReducer(state, {
      type: 'PIPELINE_CARD',
      card: { jobId: 'job-1', status: 'running', toolCallId: 'call-1', draftId: 'd1' },
    });
    rerender(<Transcript Row={OrganicMessageRow} state={state} />);
    console.log(`[render-count] rows per pipeline frame: ${rendersById.size}`);
    expect([...rendersById.keys()].sort()).toEqual([...TOOL_ROWS].sort());
  });

  it('hands rows one actions object that always calls the latest handler', () => {
    const calls: string[] = [];
    const actionsFor = (tag: string): RowProps['actions'] => ({
      ...ACTIONS,
      onRetryTurn: () => calls.push(tag),
    });
    const { result, rerender } = renderHook(({ actions }) => useStableRowActions(actions), {
      initialProps: { actions: actionsFor('first') },
    });
    const first = result.current;
    rerender({ actions: actionsFor('second') });
    expect(result.current).toBe(first);
    result.current.onRetryTurn('m1');
    expect(calls).toEqual(['second']);
  });

  it('keeps every row content-visibility: auto with an intrinsic size', () => {
    const { container } = render(<Transcript Row={OrganicMessageRow} state={seedState()} />);
    const items = container.querySelectorAll('[data-slot="message-scroller-item"]');
    expect(items.length).toBe(THREAD_LENGTH);
    for (const item of items) {
      expect(item.className).toContain('[content-visibility:auto]');
      expect(item.className).toContain('[contain-intrinsic-size:auto_10rem]');
    }
  });
});

describe('OrganicMessageRow headless batch card', () => {
  afterEach(() => cleanup());

  it('renders the batch card and opens a piece through the planner opener', () => {
    const draftId = '33333333-3333-4333-8333-333333333333';
    const status: HeadlessBatchStatus = {
      batchId: '22222222-2222-4222-8222-222222222222',
      brandId: '11111111-1111-4111-8111-111111111111',
      createdAt: '2026-10-18T10:00:00.000Z',
      capUsd: 9,
      expectedUsd: 3.5,
      maxUsd: 15,
      holdUsd: 9,
      items: [
        {
          index: 0,
          format: 'reel',
          draftId,
          jobId: null,
          state: 'failed',
          reason: 'nothing_planned',
          holdUsd: 9,
          redirected: true,
          cover: null,
          outputCount: 0,
        },
      ],
      counts: { queued: 0, running: 0, needs_cast_approval: 0, ready: 0, failed: 1 },
      cast: { needed: false, drafts: [], approved: true },
      done: true,
    };
    const openPlannerDraft = mock((_draftId: string) => {});
    const { container, getByRole } = render(
      <QueryClientProvider client={new QueryClient()}>
        <OpenPlannerDraftProvider value={openPlannerDraft}>
          <ChatTranscript anchors={[]}>
            <OrganicMessageRow
              msg={{
                id: 'a1',
                role: 'assistant',
                content: 'Started the batch.',
                uiCards: [{ type: 'headless_batch', data: status }],
              }}
              brandId="brand-1"
              isStreamingRow={false}
              activeStages={NO_ACTIVE_STAGES}
              autoRetryPending={false}
              isStreaming={false}
              inputDisabled={false}
              pipeline={{}}
              pipelineCardsByToolCallId={new Map()}
              planItemStatus={{}}
              bulkRuns={{}}
              jobs={{}}
              actions={ACTIONS}
            />
          </ChatTranscript>
        </OpenPlannerDraftProvider>
      </QueryClientProvider>,
    );
    expect(container.querySelector('[data-slot="headless-batch-card"]')).toBeTruthy();
    fireEvent.click(getByRole('button', { name: 'Open in Calendar for Reel 1' }));
    expect(openPlannerDraft).toHaveBeenCalledWith(draftId);
  });
});

describe('OrganicMessageRow approval reply', () => {
  afterEach(() => cleanup());

  // Both would re-send the prompt before the approval, which nobody asked for again.
  it('offers neither Retry nor Regenerate on a reply to an approval', () => {
    const row = (msg: RowProps['msg']) => (
      <ChatTranscript anchors={[]}>
        <OrganicMessageRow
          msg={msg}
          brandId="brand-1"
          isStreamingRow={false}
          activeStages={NO_ACTIVE_STAGES}
          autoRetryPending={false}
          isStreaming={false}
          inputDisabled={false}
          pipeline={{}}
          pipelineCardsByToolCallId={new Map()}
          planItemStatus={{}}
          bulkRuns={{}}
          jobs={{}}
          actions={ACTIONS}
        />
      </ChatTranscript>
    );
    const failed = { id: 'r1', role: 'assistant' as const, content: '', error: 'Upstream hiccup' };
    const answered = { id: 'r2', role: 'assistant' as const, content: 'Published.' };

    const view = render(row(failed));
    expect(view.queryByRole('button', { name: 'Retry' })).toBeTruthy();
    view.rerender(row({ ...failed, approvalReply: true }));
    expect(view.getByText('Generation failed')).toBeTruthy();
    expect(view.queryByText('Upstream hiccup')).toBeNull();
    expect(view.queryByRole('button', { name: 'Retry' })).toBeNull();

    view.rerender(row(answered));
    expect(view.queryByRole('button', { name: 'Regenerate response' })).toBeTruthy();
    view.rerender(row({ ...answered, approvalReply: true }));
    expect(view.queryByRole('button', { name: 'Copy message' })).toBeTruthy();
    expect(view.queryByRole('button', { name: 'Regenerate response' })).toBeNull();
  });

  // A shared conversation: who asked is said above someone else's question, never above yours.
  it('names the teammate above a question they asked, and nobody above the reader’s own', () => {
    const row = (msg: RowProps['msg']) => (
      <ChatTranscript anchors={[]}>
        <OrganicMessageRow
          msg={msg}
          brandId="brand-1"
          isStreamingRow={false}
          activeStages={NO_ACTIVE_STAGES}
          autoRetryPending={false}
          isStreaming={false}
          inputDisabled={false}
          pipeline={{}}
          pipelineCardsByToolCallId={new Map()}
          planItemStatus={{}}
          bulkRuns={{}}
          jobs={{}}
          actions={ACTIONS}
        />
      </ChatTranscript>
    );
    const question = { id: 'q1', role: 'user' as const, content: 'Which reels this week?' };

    const view = render(row({ ...question, author: { name: 'Ana' } }));
    expect(view.getByTestId('organic-asked-by').textContent).toBe('Ana asked');
    view.rerender(row({ ...question, author: { name: null } }));
    expect(view.getByTestId('organic-asked-by').textContent).toBe('A teammate asked');
    view.rerender(row(question));
    expect(view.queryByTestId('organic-asked-by')).toBeNull();
    view.rerender(row({ id: 'a1', role: 'assistant', content: 'Two reels.', author: { name: 'Ana' } }));
    expect(view.queryByTestId('organic-asked-by')).toBeNull();
  });
});

describe('OrganicMessageRow ghost draft (bug #417)', () => {
  afterEach(() => cleanup());

  // A completed post_generation job whose draft row was deleted from the calendar: the
  // turn must not link to the dead id, and its card must offer the way back.
  it('never links a missing draft and routes Recreate / Open Calendar to the right handlers', () => {
    const deadDraftId = '7f95aaaa-0000-4000-8000-000000000000';
    const msg: RowProps['msg'] = {
      id: 'a1',
      role: 'assistant',
      content: 'Wrote your post.',
      toolCalls: [{ toolCallId: 'call-1', toolName: 'generatePosts', args: {} }],
    };
    let state = panelReducer(initialPanelState(), {
      type: 'HYDRATE_JOBS',
      jobs: [
        {
          jobId: 'job-1',
          brandId: 'brand-1',
          status: 'completed',
          toolCallId: 'call-1',
          draftId: deadDraftId,
        },
      ],
    });
    // The Backend's durable read now says the row is gone.
    state = panelReducer(state, {
      type: 'SYNC_GENERATION_SUMMARIES',
      summaries: [{ jobId: 'job-1', brandId: 'brand-1', status: 'completed', draftMissing: true }],
    });
    const onRetryJob = mock((_jobId: string) => {});
    const openPlannerDraft = mock((_draftId: string | null) => {});
    const card = state.pipeline['job-1'];
    const { getByRole, queryByText, getAllByText } = render(
      <QueryClientProvider client={new QueryClient()}>
        <OpenPlannerDraftProvider value={openPlannerDraft}>
          <ChatTranscript anchors={[]}>
            <OrganicMessageRow
              msg={msg}
              brandId="brand-1"
              isStreamingRow={false}
              activeStages={NO_ACTIVE_STAGES}
              autoRetryPending={false}
              isStreaming={false}
              inputDisabled={false}
              pipeline={state.pipeline}
              pipelineCardsByToolCallId={new Map([['call-1', [card]]])}
              planItemStatus={state.planItemStatus}
              bulkRuns={{}}
              jobs={state.jobs}
              actions={{ ...ACTIONS, onRetryJob }}
            />
          </ChatTranscript>
        </OpenPlannerDraftProvider>
      </QueryClientProvider>,
    );

    expect(getAllByText('This post wasn’t saved').length).toBeGreaterThan(0);
    expect(queryByText('Draft ready')).toBeNull();
    expect(queryByText('View post')).toBeNull();
    expect(queryByText('Open in Calendar')).toBeNull();
    expect(queryByText('Open in AI Studio')).toBeNull();

    fireEvent.click(getByRole('button', { name: 'Recreate draft' }));
    expect(onRetryJob).toHaveBeenCalledWith('job-1');
    fireEvent.click(getByRole('button', { name: 'Open Calendar' }));
    expect(openPlannerDraft).toHaveBeenCalledWith(null);
  });
});

describe('OrganicMessageRow under Chrome page translation', () => {
  afterEach(() => cleanup());

  const clarifyingRow = ({
    streaming,
    onReply,
    previousAnswer,
  }: {
    streaming: boolean;
    onReply?: (reply: string) => Promise<void>;
    previousAnswer?: string;
  }) => (
    <ChatTranscript anchors={[]}>
      <OrganicMessageRow
        msg={{
          id: 'r1',
          role: 'assistant',
          content: 'Where should we post?\n[option: Instagram]\n[option: YouTube]',
        }}
        brandId="brand-1"
        isStreamingRow={false}
        activeStages={NO_ACTIVE_STAGES}
        autoRetryPending={false}
        isStreaming={streaming}
        inputDisabled={false}
        onReply={onReply}
        previousAnswer={previousAnswer}
        pipeline={{}}
        pipelineCardsByToolCallId={new Map()}
        planItemStatus={{}}
        bulkRuns={{}}
        jobs={{}}
        actions={ACTIONS}
      />
    </ChatTranscript>
  );

  it('only offers choices for an unanswered question while a reply can be sent', async () => {
    const onReply = mock(async (_reply: string) => {});
    const view = render(clarifyingRow({ streaming: true, onReply }));
    expect(view.queryByRole('checkbox')).toBeNull();
    view.rerender(clarifyingRow({ streaming: false, onReply }));
    fireEvent.click(view.getByText('YouTube'));
    expect(onReply).not.toHaveBeenCalled();
    await act(async () => {
      fireEvent.click(view.getByRole('button', { name: 'Send message' }));
    });
    expect(onReply.mock.calls).toEqual([['Plan for YouTube.']]);
    view.rerender(clarifyingRow({ streaming: false }));
    expect(view.queryByRole('checkbox')).toBeNull();
  });

  it('reopens a restored answer and sends the change into the same conversation', async () => {
    const onReply = mock(async (_reply: string) => {});
    const view = render(
      clarifyingRow({ streaming: true, onReply, previousAnswer: 'Plan for Instagram.' }),
    );
    const instagram = () => view.getByRole('checkbox', { name: 'Instagram' });
    expect(instagram().getAttribute('aria-checked')).toBe('true');
    const change = () => view.getByRole('button', { name: 'Change answer' }) as HTMLButtonElement;
    expect(change().disabled).toBe(true);
    view.rerender(
      clarifyingRow({ streaming: false, onReply, previousAnswer: 'Plan for Instagram.' }),
    );
    fireEvent.click(change());
    fireEvent.click(view.getByText('YouTube'));
    await act(async () => {
      fireEvent.click(view.getByRole('button', { name: 'Send change' }));
    });
    expect(onReply.mock.calls).toEqual([
      [
        'Change my earlier answer to “Where should we post?”: Plan for Instagram, YouTube. Keep my other answers.',
      ],
    ]);
  });

  // A translated copy of a reply still streaming freezes on its first words: React keeps writing
  // into the text nodes Chrome replaced. The finished reply is translatable again.
  it('keeps a streaming reply untranslated, and lets the settled reply be translated', () => {
    const row = (isStreamingRow: boolean) => (
      <ChatTranscript anchors={[]}>
        <OrganicMessageRow
          msg={{ id: 'r1', role: 'assistant', content: 'Mon: reel.' }}
          brandId="brand-1"
          isStreamingRow={isStreamingRow}
          activeStages={NO_ACTIVE_STAGES}
          autoRetryPending={false}
          isStreaming={isStreamingRow}
          inputDisabled={false}
          pipeline={{}}
          pipelineCardsByToolCallId={new Map()}
          planItemStatus={{}}
          bulkRuns={{}}
          jobs={{}}
          actions={ACTIONS}
        />
      </ChatTranscript>
    );

    const view = render(row(true));
    // The wrapper that holds the reply's prose, tool calls and cards.
    expect(view.container.querySelector('div.space-y-2')?.getAttribute('translate')).toBe('no');
    view.rerender(row(false));
    expect(view.container.querySelector('div.space-y-2')?.hasAttribute('translate')).toBe(false);
  });
});
