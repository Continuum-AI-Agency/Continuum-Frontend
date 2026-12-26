import { afterEach, beforeEach, describe, expect, it, mock } from 'bun:test';
import { act, cleanup } from '@testing-library/react';
import { registerToastSink } from '@/components/ui/toast-imperative';
import { renderHook } from '@/i18n/__tests__/render';
import { useCanvasRealtime } from './useCanvasRealtime';

let subscribeStatusSequence: string[] = ['SUBSCRIBED'];
let maybeSingleResponses: any[] = [null];
let maybeSingleCallCount = 0;
let upsertSingleResponse: any = null;
let lastUpsertPayload: any = null;
/** When set, a write's round trip waits for it: a save that stays in flight. */
let writeGate: Promise<void> | null = null;
let writeCount = 0;

const mockSignRequest = mock(async () => ({ items: [] }) as any);

const mockChannel = {
  on: mock(() => mockChannel),
  subscribe: mock((callback: any) => {
    setTimeout(() => {
      subscribeStatusSequence.forEach((status) => callback(status));
    }, 0);
    return mockChannel;
  }),
  send: mock(() => {}),
  track: mock(() => Promise.resolve()),
  presenceState: mock(() => ({})),
  unsubscribe: mock(() => {}),
};

/**
 * The db channel's handler, fed a `postgres_changes`-shaped payload for one event.
 *
 * The db half joins the trigger-fed `canvas_sessions:<brand>` topic, so the row arrives as
 * a broadcast `{ operation, record }`; this adapter keeps the cases below in the row's own
 * terms. The peer channel binds named broadcast events, the db topic binds `*`.
 */
const dbHandlerFor = (event: 'INSERT' | 'UPDATE' | 'DELETE') => {
  const call = (mockChannel.on as any).mock.calls.find(
    (c: any) => c[0] === 'broadcast' && c[1]?.event === '*',
  );
  if (!call) throw new Error('no row-broadcast binding registered');
  const deliver = call[2] as (message: any) => void;
  return (payload: any) =>
    deliver({
      event,
      payload: {
        operation: payload.eventType ?? event,
        record: (payload.eventType ?? event) === 'DELETE' ? payload.old : payload.new,
        old_record: {},
      },
    });
};

const createMockQueryBuilder = () => {
  let isWrite = false;
  const captureWrite = (payload: any) => {
    isWrite = true;
    lastUpsertPayload = Array.isArray(payload) ? payload[0] : payload;
    return queryBuilder;
  };
  const queryBuilder: any = {
    select: mock(() => queryBuilder),
    eq: mock(() => queryBuilder),
    order: mock(() => queryBuilder),
    maybeSingle: mock(() => {
      if (isWrite) {
        writeCount += 1;
        return (writeGate ?? Promise.resolve()).then(() => ({
          data: upsertSingleResponse,
          error: null,
        }));
      }
      maybeSingleCallCount += 1;
      const nextValue = maybeSingleResponses.length > 0 ? maybeSingleResponses.shift() : null;
      return Promise.resolve({ data: nextValue ?? null, error: null });
    }),
    single: mock(() => Promise.resolve({ data: upsertSingleResponse, error: null })),
    insert: mock(captureWrite),
    update: mock(captureWrite),
    upsert: mock(captureWrite),
  };
  return queryBuilder;
};

const mockSupabase: any = {
  auth: {
    getSession: mock(() => Promise.resolve({ data: { session: { access_token: 'test-token' } } })),
  },
  realtime: { setAuth: mock(() => Promise.resolve()) },
  channel: mock(() => mockChannel),
  removeChannel: mock(() => {}),
  schema: mock(() => mockSupabase),
  from: mock(() => createMockQueryBuilder()),
};

mock.module('@/lib/supabase/client', () => ({
  createSupabaseBrowserClient: () => mockSupabase,
}));

mock.module('@/hooks/useSession', () => ({
  useSession: () => ({
    user: { id: 'user-1', email: 'test@example.com', user_metadata: { full_name: 'Test User' } },
  }),
}));

mock.module('@/lib/api/http', () => ({
  request: mockSignRequest,
}));

const mockSetNodes = mock(() => {});
const mockSetEdges = mock(() => {});
const mockStore: any = {
  brandId: null,
  activeRoomId: null,
  nodes: [],
  edges: [],
  defaultEdgeType: 'bezier',
  setNodes: mockSetNodes,
  setEdges: mockSetEdges,
  getDeletedNodeIds: () => [] as string[],
  getDeletedEdgeIds: () => [] as string[],
  clearDeletedIds: () => {},
  triggerSave: mock(() => {}),
  resetForRoomSwitch: mock(() => {
    mockStore.nodes = [];
    mockStore.edges = [];
    mockStore.brandId = null;
    mockStore.activeRoomId = null;
    mockSetNodes([]);
    mockSetEdges([]);
  }),
};
const useStudioStoreMock: any = () => mockStore;
useStudioStoreMock.getState = () => mockStore;

mock.module('@/StudioCanvas/stores/useStudioStore', () => ({
  useStudioStore: useStudioStoreMock,
}));

/** Realtime rows are applied on the next animation frame (16ms timer in the test setup). */
const waitForFrame = () => new Promise((resolve) => setTimeout(resolve, 20));

describe('useCanvasRealtime', () => {
  beforeEach(() => {
    subscribeStatusSequence = ['SUBSCRIBED'];
    maybeSingleResponses = [null];
    maybeSingleCallCount = 0;
    upsertSingleResponse = null;
    lastUpsertPayload = null;
    writeGate = null;
    writeCount = 0;
    mockSignRequest.mockReset();
    mockSignRequest.mockImplementation(async () => ({ items: [] }) as any);
    mockStore.nodes = [];
    mockStore.edges = [];
    mockSetNodes.mockClear();
    mockSetEdges.mockClear();
    mockChannel.send.mockClear();
    mockSupabase.channel.mockClear();
    mockChannel.on.mockClear();
    (mockStore.triggerSave as any).mockClear();
    (mockStore.resetForRoomSwitch as any).mockClear();
  });

  afterEach(() => {
    cleanup();
  });

  it('should initialize and subscribe to channel', async () => {
    await act(async () => {
      renderHook(() => useCanvasRealtime('brand-1', 'room-1'));
    });

    expect(mockSupabase.channel).toHaveBeenCalledWith(
      'canvas:broadcast:brand-1:room-1',
      expect.any(Object),
    );
  });

  // A recreated channel (a soft navigation that re-renders the canvas) used to inherit the old
  // channel's SUBSCRIBED, so presence was tracked on a channel that had not joined yet: an
  // unhandled "tried to push 'presence' ... before joining".
  it('never tracks presence on a recreated channel before it has joined', async () => {
    const { rerender } = renderHook(({ room }) => useCanvasRealtime('brand-1', room), {
      initialProps: { room: 'room-1' },
    });
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 10));
    });
    expect(mockChannel.track).toHaveBeenCalled();

    mockChannel.track.mockClear();
    subscribeStatusSequence = [];
    await act(async () => {
      rerender({ room: 'room-2' });
      await new Promise((resolve) => setTimeout(resolve, 10));
    });
    expect(mockChannel.track).not.toHaveBeenCalled();
  });

  it('should throttle cursor updates', async () => {
    const { result } = renderHook(() => useCanvasRealtime('brand-1', 'room-1'));

    await act(async () => {
      await new Promise((r) => setTimeout(r, 50));
    });

    await act(async () => {
      result.current.updateCursor(100, 200);
      result.current.updateCursor(110, 210);
    });

    expect(mockChannel.send).toHaveBeenCalledTimes(1);
    expect(mockChannel.send).toHaveBeenCalledWith({
      type: 'broadcast',
      event: 'cursor',
      payload: expect.objectContaining({ x: 100, y: 200 }),
    });
  });

  it('should handle remote cursor updates', async () => {
    const { result } = renderHook(() => useCanvasRealtime('brand-1', 'room-1'));

    await act(async () => {
      await new Promise((r) => setTimeout(r, 50));
    });

    const calls = (mockChannel.on as any).mock.calls;
    const cursorCall = calls.find((c: any) => c[0] === 'broadcast' && c[1]?.event === 'cursor');
    const broadcastHandler = cursorCall[2];

    await act(async () => {
      broadcastHandler({
        payload: {
          userId: 'user-2',
          x: 50,
          y: 60,
          name: 'Other User',
          color: '#ff0000',
        },
      });
    });

    expect(result.current.remoteCursors['user-2']).toEqual({
      x: 50,
      y: 60,
      name: 'Other User',
      color: '#ff0000',
    });
  });

  it('should expose onlineUsers array', async () => {
    const { result } = renderHook(() => useCanvasRealtime('brand-1', 'room-1'));

    await act(async () => {
      await new Promise((r) => setTimeout(r, 50));
    });

    expect(result.current.onlineUsers).toBeDefined();
    expect(Array.isArray(result.current.onlineUsers)).toBe(true);
  });

  it('should expose status string', async () => {
    const { result } = renderHook(() => useCanvasRealtime('brand-1', 'room-1'));

    await act(async () => {
      await new Promise((r) => setTimeout(r, 50));
    });

    expect(result.current.status).toBeDefined();
    expect(typeof result.current.status).toBe('string');
    expect(result.current.status).toBe('SUBSCRIBED');
  });

  it('should fetch latest canvas state again after DB subscription', async () => {
    maybeSingleResponses = [
      { nodes: [], edges: [], updated_at: '2026-02-18T10:00:00.000Z' },
      { nodes: [], edges: [], updated_at: '2026-02-18T10:00:01.000Z' },
    ];

    renderHook(() => useCanvasRealtime('brand-1', 'room-1'));

    await act(async () => {
      await new Promise((r) => setTimeout(r, 60));
    });

    expect(maybeSingleCallCount).toBeGreaterThanOrEqual(2);
  });

  it('maps CHANNEL_ERROR status to ERROR', async () => {
    subscribeStatusSequence = ['CHANNEL_ERROR'];

    const { result } = renderHook(() => useCanvasRealtime('brand-1', 'room-1'));

    await act(async () => {
      await new Promise((r) => setTimeout(r, 60));
    });

    expect(result.current.status).toBe('ERROR');
    expect(result.current.dbStatus).toBe('ERROR');
  });

  it('preserves local generator prompt when remote broadcast sends empty prompt value', async () => {
    mockStore.nodes = [
      {
        id: 'gen-1',
        type: 'nanoGen',
        position: { x: 0, y: 0 },
        data: { positivePrompt: 'high-detail product ad shot' },
      },
    ];
    maybeSingleResponses = [
      {
        nodes: mockStore.nodes,
        edges: [],
        updated_at: '2026-02-18T10:00:00.000Z',
      },
      null,
    ];

    renderHook(() => useCanvasRealtime('brand-1', 'room-1'));

    await act(async () => {
      await new Promise((r) => setTimeout(r, 60));
    });

    const calls = (mockChannel.on as any).mock.calls;
    const updateCall = calls.find(
      (c: any) => c[0] === 'broadcast' && c[1]?.event === 'canvas_updated',
    );
    const updateHandler = updateCall[2];

    await act(async () => {
      updateHandler({
        payload: {
          nodes: [
            {
              id: 'gen-1',
              type: 'nanoGen',
              position: { x: 50, y: 40 },
              data: { positivePrompt: '' },
            },
          ],
          edges: [],
          updated_at: '2026-02-18T10:00:01.000Z',
        },
      });
      await waitForFrame();
    });

    const latestSetNodesPayload = (mockSetNodes as any).mock.calls.at(-1)?.[0];
    expect(latestSetNodesPayload?.[0]?.data?.positivePrompt).toBe('high-detail product ad shot');
    expect(latestSetNodesPayload?.[0]?.position).toEqual({ x: 50, y: 40 });
  });

  it('preserves local generator/reference media when remote payload strips media fields', async () => {
    mockStore.nodes = [
      {
        id: 'gen-2',
        type: 'veoDirector',
        position: { x: 0, y: 0 },
        data: { generatedVideo: 'data:video/mp4;base64,local-output', prompt: 'make a teaser' },
      },
      {
        id: 'ref-1',
        type: 'image',
        position: { x: 8, y: 8 },
        data: { image: 'data:image/png;base64,local-ref', fileName: 'ref.png' },
      },
    ];
    maybeSingleResponses = [
      {
        nodes: mockStore.nodes,
        edges: [],
        updated_at: '2026-02-18T10:00:00.000Z',
      },
      null,
    ];

    renderHook(() => useCanvasRealtime('brand-1', 'room-1'));

    await act(async () => {
      await new Promise((r) => setTimeout(r, 60));
    });

    const calls = (mockChannel.on as any).mock.calls;
    const updateCall = calls.find(
      (c: any) => c[0] === 'broadcast' && c[1]?.event === 'canvas_updated',
    );
    const updateHandler = updateCall[2];

    await act(async () => {
      updateHandler({
        payload: {
          nodes: [
            {
              id: 'gen-2',
              type: 'veoDirector',
              position: { x: 12, y: 12 },
              data: { prompt: 'make a teaser' },
            },
            {
              id: 'ref-1',
              type: 'image',
              position: { x: 18, y: 18 },
              data: { fileName: 'ref.png' },
            },
          ],
          edges: [],
          updated_at: '2026-02-18T10:00:01.000Z',
        },
      });
      await waitForFrame();
    });

    const latestSetNodesPayload = (mockSetNodes as any).mock.calls.at(-1)?.[0];
    const mergedGenerator = latestSetNodesPayload?.find((node: any) => node.id === 'gen-2');
    const mergedReference = latestSetNodesPayload?.find((node: any) => node.id === 'ref-1');

    expect(mergedGenerator?.data?.generatedVideo).toBe('data:video/mp4;base64,local-output');
    expect(mergedReference?.data?.image).toBe('data:image/png;base64,local-ref');
    expect(mergedGenerator?.position).toEqual({ x: 12, y: 12 });
    expect(mergedReference?.position).toEqual({ x: 18, y: 18 });
  });

  it('requests catch-up instead of clearing when DB payload is malformed', async () => {
    const initialNodes = [
      {
        id: 'node-1',
        type: 'string',
        position: { x: 0, y: 0 },
        data: { value: 'keep me' },
      },
    ];

    mockStore.nodes = initialNodes as any;
    maybeSingleResponses = [
      { nodes: initialNodes, edges: [], updated_at: '2026-02-18T10:00:00.000Z' },
      { nodes: initialNodes, edges: [], updated_at: '2026-02-18T10:00:01.000Z' },
      { nodes: initialNodes, edges: [], updated_at: '2026-02-18T10:00:03.000Z' },
    ];

    renderHook(() => useCanvasRealtime('brand-1', 'room-1'));

    await act(async () => {
      await new Promise((r) => setTimeout(r, 80));
    });

    const dbChangeHandler = dbHandlerFor('UPDATE');

    mockSetNodes.mockClear();
    const maybeSingleCountBeforeMalformedUpdate = maybeSingleCallCount;

    await act(async () => {
      dbChangeHandler({
        eventType: 'UPDATE',
        new: {
          brand_profile_id: 'brand-1',
          room_id: 'room-1',
          updated_at: '2026-02-18T10:00:02.000Z',
        },
      });
      await new Promise((r) => setTimeout(r, 60));
    });

    expect(maybeSingleCallCount).toBeGreaterThan(maybeSingleCountBeforeMalformedUpdate);
    const latestSetNodesPayload = (mockSetNodes as any).mock.calls.at(-1)?.[0];
    expect(latestSetNodesPayload).toHaveLength(1);
    expect(latestSetNodesPayload?.[0]?.id).toBe('node-1');
  });

  it('verifies suspicious empty realtime snapshot before applying a clear', async () => {
    const initialNodes = [
      {
        id: 'node-2',
        type: 'string',
        position: { x: 0, y: 0 },
        data: { value: 'persist until verified' },
      },
    ];
    const catchupNodes = [
      {
        id: 'node-2',
        type: 'string',
        position: { x: 24, y: 16 },
        data: { value: 'persist until verified' },
      },
    ];

    mockStore.nodes = initialNodes as any;
    maybeSingleResponses = [
      { nodes: initialNodes, edges: [], updated_at: '2026-02-18T10:10:00.000Z' },
      { nodes: initialNodes, edges: [], updated_at: '2026-02-18T10:10:01.000Z' },
      { nodes: catchupNodes, edges: [], updated_at: '2026-02-18T10:10:03.000Z' },
    ];

    renderHook(() => useCanvasRealtime('brand-1', 'room-1'));

    await act(async () => {
      await new Promise((r) => setTimeout(r, 80));
    });

    const dbChangeHandler = dbHandlerFor('UPDATE');

    mockSetNodes.mockClear();
    const maybeSingleCountBeforeSuspiciousUpdate = maybeSingleCallCount;

    await act(async () => {
      dbChangeHandler({
        eventType: 'UPDATE',
        new: {
          brand_profile_id: 'brand-1',
          room_id: 'room-1',
          nodes: [],
          edges: [],
          updated_at: '2026-02-18T10:10:02.000Z',
        },
      });
      await new Promise((r) => setTimeout(r, 60));
    });

    expect(maybeSingleCallCount).toBeGreaterThan(maybeSingleCountBeforeSuspiciousUpdate);
    const latestSetNodesPayload = (mockSetNodes as any).mock.calls.at(-1)?.[0];
    expect(latestSetNodesPayload).toHaveLength(1);
    expect(latestSetNodesPayload?.[0]?.position).toEqual({ x: 24, y: 16 });
  });

  it('ignores stale revisions even when stale payload has a newer timestamp', async () => {
    const initialNodes = [
      {
        id: 'node-rev',
        type: 'string',
        position: { x: 0, y: 0 },
        data: { value: 'initial' },
      },
    ];

    mockStore.nodes = initialNodes as any;
    maybeSingleResponses = [
      { nodes: initialNodes, edges: [], updated_at: '2026-02-18T11:00:00.000Z', revision: 1 },
      null,
    ];

    renderHook(() => useCanvasRealtime('brand-1', 'room-1'));

    await act(async () => {
      await new Promise((r) => setTimeout(r, 80));
    });

    const calls = (mockChannel.on as any).mock.calls;
    const broadcastCall = calls.find(
      (c: any) => c[0] === 'broadcast' && c[1]?.event === 'canvas_updated',
    );
    const broadcastHandler = broadcastCall[2];
    const dbChangeHandler = dbHandlerFor('UPDATE');

    await act(async () => {
      broadcastHandler({
        payload: {
          nodes: [
            {
              id: 'node-rev',
              type: 'string',
              position: { x: 30, y: 30 },
              data: { value: 'rev-3' },
            },
          ],
          edges: [],
          updated_at: '2026-02-18T11:00:02.000Z',
          revision: 3,
        },
      });
      await waitForFrame();
    });

    const setNodesCallCountAfterRevision3 = (mockSetNodes as any).mock.calls.length;

    await act(async () => {
      dbChangeHandler({
        eventType: 'UPDATE',
        new: {
          brand_profile_id: 'brand-1',
          room_id: 'room-1',
          nodes: [
            {
              id: 'node-rev',
              type: 'string',
              position: { x: 10, y: 10 },
              data: { value: 'rev-2-stale' },
            },
          ],
          edges: [],
          updated_at: '2026-02-18T11:00:09.000Z',
          revision: 2,
        },
      });
      await new Promise((r) => setTimeout(r, 20));
    });

    expect((mockSetNodes as any).mock.calls.length).toBe(setNodesCallCountAfterRevision3);
    const latestSetNodesPayload = (mockSetNodes as any).mock.calls.at(-1)?.[0];
    expect(latestSetNodesPayload?.[0]?.data?.value).toBe('rev-3');
    expect(latestSetNodesPayload?.[0]?.position).toEqual({ x: 30, y: 30 });
  });

  it('does not broadcast base64 media over realtime and leaves local store state intact', async () => {
    const base64Image = `data:image/png;base64,${'A'.repeat(128)}`;
    mockStore.nodes = [
      {
        id: 'img-1',
        type: 'image',
        position: { x: 0, y: 0 },
        data: {
          image: base64Image,
          fileName: 'big.png',
          sourceUrl: 'https://cdn.continuum.test/big.png',
        },
      },
    ];
    mockStore.edges = [];
    upsertSingleResponse = {
      updated_at: '2026-02-18T10:00:05.000Z',
      revision: 2,
      editor_session_id: 'sess-x',
    };

    const { result } = renderHook(() => useCanvasRealtime('brand-1', 'room-1'));

    await act(async () => {
      await new Promise((r) => setTimeout(r, 60));
    });

    mockChannel.send.mockClear();

    await act(async () => {
      await result.current.saveCanvasToDatabase();
    });

    const canvasUpdate = (mockChannel.send as any).mock.calls
      .map((c: any) => c[0])
      .find((payload: any) => payload?.event === 'canvas_updated');

    expect(canvasUpdate).toBeDefined();
    expect(JSON.stringify(canvasUpdate.payload)).not.toContain('base64');
    const broadcastImageNode = canvasUpdate.payload.nodes.find((n: any) => n.id === 'img-1');
    expect(broadcastImageNode?.data?.image).toBeUndefined();
    expect(broadcastImageNode?.data?.sourceUrl).toBe('https://cdn.continuum.test/big.png');

    expect((mockStore.nodes[0] as any).data.image).toBe(base64Image);
  });

  it('tells the user, once, which nodes hold media the save could not keep', async () => {
    const shown: Array<{ title: string; description?: unknown; variant?: string }> = [];
    const unregister = registerToastSink((options) => shown.push(options as any));
    mockStore.nodes = [
      {
        id: 'img-inline',
        type: 'image',
        position: { x: 0, y: 0 },
        data: { label: 'Pasted mood board', image: `data:image/png;base64,${'A'.repeat(128)}` },
      },
      { id: 'txt', type: 'string', position: { x: 0, y: 0 }, data: { value: 'fine' } },
    ];
    upsertSingleResponse = {
      updated_at: '2026-02-18T10:00:05.000Z',
      revision: 2,
      editor_session_id: 'sess-x',
    };
    const { result } = renderHook(() => useCanvasRealtime('brand-1', 'room-1'));
    await act(async () => {
      await new Promise((r) => setTimeout(r, 60));
    });

    await act(async () => {
      await result.current.saveCanvasToDatabase();
    });
    await act(async () => {
      await result.current.saveCanvasToDatabase();
    });
    unregister();

    // The imperative sink also flushes what earlier cases raised before any sink existed.
    const warnings = shown.filter(
      (toast) => toast.variant === 'warning' && toast.description === 'Pasted mood board',
    );
    expect(warnings).toHaveLength(1);
    expect(shown.some((toast) => String(toast.description).includes('txt'))).toBe(false);
  });

  it('checked flush refuses an unconfirmed save and confirms the following written revision', async () => {
    const { result } = renderHook(() => useCanvasRealtime('brand-1', 'room-1'));
    await act(waitForFrame);
    await act(async () => {
      expect(await result.current.flushSaveChecked()).toBe(false);
      upsertSingleResponse = {
        updated_at: '2026-02-18T10:00:05.000Z',
        revision: 2,
        editor_session_id: 'sess-x',
      };
      expect(await result.current.flushSaveChecked()).toBe(true);
    });
  });

  it('a save asked for mid-save resolves only once the follow-up save has written', async () => {
    mockStore.nodes = [
      { id: 'n1', type: 'string', position: { x: 0, y: 0 }, data: { value: 'first' } },
    ] as any;
    mockStore.edges = [];
    upsertSingleResponse = {
      updated_at: '2026-02-18T10:00:05.000Z',
      revision: 2,
      editor_session_id: 'sess-x',
    };
    const { result } = renderHook(() => useCanvasRealtime('brand-1', 'room-1'));
    await act(async () => {
      await new Promise((r) => setTimeout(r, 60));
    });
    const writesBefore = writeCount;

    let release: () => void = () => undefined;
    writeGate = new Promise<void>((resolve) => {
      release = resolve;
    });
    let first: Promise<boolean> = Promise.resolve(false);
    let second: Promise<void> = Promise.resolve();
    let secondDone = false;
    await act(async () => {
      // Bootstrap already saved the original graph. Start a real edit before racing the second.
      mockStore.nodes = [
        { id: 'n1', type: 'string', position: { x: 0, y: 0 }, data: { value: 'edited' } },
      ];
      mockStore.saveTrigger = 1;
      first = result.current.flushSaveChecked();
      mockStore.saveTrigger = 2;
      mockStore.nodes = [
        { id: 'n1', type: 'string', position: { x: 0, y: 0 }, data: { value: 'second' } },
      ] as any;
      second = result.current.flushSaveChecked().then((saved) => {
        expect(saved).toBe(true);
        secondDone = true;
      });
      await new Promise((r) => setTimeout(r, 10));
    });
    expect(secondDone).toBe(false);

    writeGate = null;
    await act(async () => {
      release();
      expect(await first).toBe(false);
      await second;
    });
    expect(secondDone).toBe(true);
    expect(writeCount - writesBefore).toBe(2);
    expect(JSON.stringify(lastUpsertPayload?.nodes)).toContain('second');
  });

  it("drops the client's own postgres echo (self editor_session_id)", async () => {
    mockStore.nodes = [
      { id: 'n1', type: 'string', position: { x: 0, y: 0 }, data: { value: 'local' } },
    ] as any;
    upsertSingleResponse = {
      updated_at: '2026-02-18T10:00:05.000Z',
      revision: 5,
      editor_session_id: 'db-echo',
    };

    const { result } = renderHook(() => useCanvasRealtime('brand-1', 'room-1'));
    await act(async () => {
      await new Promise((r) => setTimeout(r, 60));
    });
    await act(async () => {
      await result.current.saveCanvasToDatabase();
    });

    const ownSession = lastUpsertPayload?.editor_session_id;
    expect(typeof ownSession).toBe('string');

    const dbHandler = dbHandlerFor('UPDATE');
    mockSetNodes.mockClear();

    await act(async () => {
      dbHandler({
        eventType: 'UPDATE',
        new: {
          brand_profile_id: 'brand-1',
          room_id: 'room-1',
          nodes: [
            { id: 'n1', type: 'string', position: { x: 99, y: 99 }, data: { value: 'echo' } },
          ],
          edges: [],
          updated_at: '2026-02-18T10:30:00.000Z',
          revision: null,
          editor_session_id: ownSession,
        },
      });
      await new Promise((r) => setTimeout(r, 20));
    });

    expect(mockSetNodes).not.toHaveBeenCalled();
  });

  it("applies a peer's postgres update (different editor_session_id)", async () => {
    mockStore.nodes = [
      { id: 'n1', type: 'string', position: { x: 0, y: 0 }, data: { value: 'local' } },
    ] as any;

    renderHook(() => useCanvasRealtime('brand-1', 'room-1'));
    await act(async () => {
      await new Promise((r) => setTimeout(r, 60));
    });

    const dbHandler = dbHandlerFor('UPDATE');
    mockSetNodes.mockClear();

    await act(async () => {
      dbHandler({
        eventType: 'UPDATE',
        new: {
          brand_profile_id: 'brand-1',
          room_id: 'room-1',
          nodes: [
            { id: 'n1', type: 'string', position: { x: 12, y: 12 }, data: { value: 'peer-edit' } },
          ],
          edges: [],
          updated_at: '2026-02-18T10:30:00.000Z',
          revision: null,
          editor_session_id: 'peer-session-xyz',
        },
      });
      await new Promise((r) => setTimeout(r, 20));
    });

    expect(mockSetNodes).toHaveBeenCalled();
  });

  // Co-play: an agent writes onto the canvas the user is watching. The merge was
  // never the broken half — the node arrived, merged, and still could not be seen,
  // because an agent build appends BELOW existing work and React Flow's
  // `onlyRenderVisibleElements` never mounts what is outside the viewport. So the
  // arrival has to be reported, not just merged, or `studio:workflow:e2e:bench`
  // waits 25s for a node that is in the store the whole time.
  it('reports nodes a remote update introduced that this client never had', async () => {
    mockStore.nodes = [
      { id: 'human-node', type: 'string', position: { x: 0, y: 0 }, data: { value: 'human work' } },
    ] as any;

    const { result } = renderHook(() => useCanvasRealtime('brand-1', 'room-1'));
    await act(async () => {
      await new Promise((r) => setTimeout(r, 60));
    });

    const dbHandler = dbHandlerFor('UPDATE');
    mockSetNodes.mockClear();

    await act(async () => {
      dbHandler({
        eventType: 'UPDATE',
        new: {
          brand_profile_id: 'brand-1',
          room_id: 'room-1',
          nodes: [
            {
              id: 'human-node',
              type: 'string',
              position: { x: 0, y: 0 },
              data: { value: 'human work' },
            },
            // Where mergeGraphs puts agent work: clear of everything above it.
            {
              id: 'agent-node',
              type: 'string',
              position: { x: 0, y: 820 },
              data: { value: 'the agent built this' },
            },
          ],
          edges: [],
          updated_at: '2026-09-16T10:30:00.000Z',
          revision: 2,
          editor_session_id: 'agent-session-not-ours',
        },
      });
      await new Promise((r) => setTimeout(r, 20));
    });

    const mergedIds = (mockSetNodes.mock.calls.at(-1)?.[0] as any[]).map((n) => n.id).sort();
    expect(mergedIds).toEqual(['agent-node', 'human-node']);
    expect(result.current.arrivedNodeIds).toEqual(['agent-node']);
  });

  it('does not report an arrival for a remote update that only edits known nodes', async () => {
    mockStore.nodes = [
      { id: 'human-node', type: 'string', position: { x: 0, y: 0 }, data: { value: 'human work' } },
    ] as any;

    const { result } = renderHook(() => useCanvasRealtime('brand-1', 'room-1'));
    await act(async () => {
      await new Promise((r) => setTimeout(r, 60));
    });

    await act(async () => {
      dbHandlerFor('UPDATE')({
        eventType: 'UPDATE',
        new: {
          brand_profile_id: 'brand-1',
          room_id: 'room-1',
          nodes: [
            {
              id: 'human-node',
              type: 'string',
              position: { x: 0, y: 0 },
              data: { value: 'edited by a peer' },
            },
          ],
          edges: [],
          updated_at: '2026-09-16T10:31:00.000Z',
          revision: 3,
          editor_session_id: 'peer-session',
        },
      });
      await new Promise((r) => setTimeout(r, 20));
    });

    expect(result.current.arrivedNodeIds).toEqual([]);
  });

  it('re-signs merged media missing its signed url, once per durable pointer', async () => {
    mockSignRequest.mockImplementation(async () => ({
      items: [
        { bucket: 'media-library', path: 'gen/img.png', signedUrl: 'https://signed.test/img' },
      ],
      expiresIn: 3600,
    }));

    renderHook(() => useCanvasRealtime('brand-1', 'room-1'));
    await act(async () => {
      await new Promise((r) => setTimeout(r, 60));
    });

    const dbHandler = dbHandlerFor('UPDATE');
    mockSetNodes.mockClear();

    const strippedNode = {
      id: 'gen-img',
      type: 'nanoGen',
      position: { x: 0, y: 0 },
      data: { generatedImageStoragePath: 'gen/img.png', generatedImageBucket: 'media-library' },
    };

    await act(async () => {
      dbHandler({
        eventType: 'UPDATE',
        new: {
          brand_profile_id: 'brand-1',
          room_id: 'room-1',
          nodes: [strippedNode],
          edges: [],
          updated_at: '2026-02-18T11:00:00.000Z',
          revision: null,
          editor_session_id: 'peer-1',
        },
      });
      await new Promise((r) => setTimeout(r, 100));
    });

    const resignedPayload = (mockSetNodes as any).mock.calls.at(-1)?.[0];
    const resignedNode = resignedPayload?.find((n: any) => n.id === 'gen-img');
    expect(resignedNode?.data?.generatedImageUrl).toBe('https://signed.test/img');
    expect(mockSignRequest).toHaveBeenCalledTimes(1);

    await act(async () => {
      dbHandler({
        eventType: 'UPDATE',
        new: {
          brand_profile_id: 'brand-1',
          room_id: 'room-1',
          nodes: [strippedNode],
          edges: [],
          updated_at: '2026-02-18T11:05:00.000Z',
          revision: null,
          editor_session_id: 'peer-1',
        },
      });
      await new Promise((r) => setTimeout(r, 40));
    });

    expect(mockSignRequest).toHaveBeenCalledTimes(1);
  });

  it('clears a canvas owned by a different room before the first database load', async () => {
    mockStore.brandId = 'brand-1';
    mockStore.activeRoomId = 'room-old';
    mockStore.nodes = [
      { id: 'stale', type: 'string', position: { x: 0, y: 0 }, data: { value: 'old room' } },
    ];

    renderHook(() => useCanvasRealtime('brand-1', 'room-new'));
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 60));
    });

    expect(mockStore.resetForRoomSwitch).toHaveBeenCalledTimes(1);
    expect(mockStore.nodes).toEqual([]);
  });

  it('does not wipe a non-empty local canvas when no persisted row exists (solo)', async () => {
    mockStore.nodes = [
      { id: 'solo-1', type: 'string', position: { x: 0, y: 0 }, data: { value: 'unsynced' } },
    ] as any;
    maybeSingleResponses = [null];

    renderHook(() => useCanvasRealtime('brand-1', 'room-1'));
    await act(async () => {
      await new Promise((r) => setTimeout(r, 60));
    });

    const emptyCall = (mockSetNodes as any).mock.calls.find(
      (c: any) => Array.isArray(c[0]) && c[0].length === 0,
    );
    expect(emptyCall).toBeUndefined();
  });

  it('starts a newly selected room empty instead of adopting the previous room graph', async () => {
    const roomOneSession = {
      nodes: [
        { id: 'room-one-node', type: 'string', position: { x: 0, y: 0 }, data: { value: 'old' } },
      ],
      edges: [],
      updated_at: '2026-07-22T07:00:00.000Z',
      revision: 1,
    };
    maybeSingleResponses = [roomOneSession, roomOneSession, null, null];

    const { rerender } = renderHook(({ roomId }) => useCanvasRealtime('brand-1', roomId), {
      initialProps: { roomId: 'room-1' },
    });
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 80));
    });

    mockStore.nodes = roomOneSession.nodes as any;
    mockStore.edges = [];
    mockSetNodes.mockClear();
    mockSetEdges.mockClear();

    rerender({ roomId: 'room-2' });
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 80));
    });

    expect(mockSetNodes).toHaveBeenCalledWith([]);
    expect(mockSetEdges).toHaveBeenCalledWith([]);
    expect(lastUpsertPayload?.room_id).not.toBe('room-2');
  });

  it('preserves local work on a canvas_sessions DELETE instead of wiping', async () => {
    mockStore.nodes = [
      { id: 'keep-1', type: 'string', position: { x: 0, y: 0 }, data: { value: 'survive' } },
    ] as any;
    maybeSingleResponses = [
      { nodes: mockStore.nodes, edges: [], updated_at: '2026-02-18T10:00:00.000Z' },
      null,
    ];

    renderHook(() => useCanvasRealtime('brand-1', 'room-1'));
    await act(async () => {
      await new Promise((r) => setTimeout(r, 60));
    });

    const dbHandler = dbHandlerFor('DELETE');
    mockSetNodes.mockClear();
    (mockStore.triggerSave as any).mockClear();

    await act(async () => {
      dbHandler({ eventType: 'DELETE', old: { brand_profile_id: 'brand-1', room_id: 'room-1' } });
      await new Promise((r) => setTimeout(r, 20));
    });

    const emptyCall = (mockSetNodes as any).mock.calls.find(
      (c: any) => Array.isArray(c[0]) && c[0].length === 0,
    );
    expect(emptyCall).toBeUndefined();
    expect(mockStore.triggerSave as any).toHaveBeenCalled();
  });

  // The canvas may refuse to draw a remote edge (its handle check, a pooled cap), but the
  // save writes the whole edge list: an edge missing from it is deleted for everyone.
  it('keeps a remote edge the canvas refused in the next save, and names it in a warning', async () => {
    const remoteNodes = [
      { id: 'a', type: 'string', position: { x: 0, y: 0 }, data: { value: 'a' } },
      { id: 'b', type: 'nanoGen', position: { x: 0, y: 0 }, data: {} },
    ];
    const kept = {
      id: 'e-kept',
      source: 'a',
      sourceHandle: 'text',
      target: 'b',
      targetHandle: 'prompt',
    };
    const refused = {
      id: 'e-refused',
      source: 'a',
      sourceHandle: 'text',
      target: 'b',
      targetHandle: 'text',
    };
    // The store as it behaves: it holds what it is given, minus what normalization refuses.
    mockSetNodes.mockImplementation((nodes: any) => {
      mockStore.nodes = nodes;
    });
    mockSetEdges.mockImplementation((edges: any) => {
      mockStore.edges = edges.filter((edge: any) => edge.id !== refused.id);
    });
    upsertSingleResponse = {
      updated_at: '2026-02-18T11:00:00.000Z',
      revision: 4,
      editor_session_id: 'sess-x',
    };
    const warnings: unknown[][] = [];
    const originalWarn = console.warn;
    console.warn = (...args: unknown[]) => warnings.push(args);

    try {
      const { result } = renderHook(() => useCanvasRealtime('brand-1', 'room-1'));
      await act(async () => {
        await new Promise((r) => setTimeout(r, 60));
      });

      await act(async () => {
        dbHandlerFor('UPDATE')({
          eventType: 'UPDATE',
          new: {
            brand_profile_id: 'brand-1',
            room_id: 'room-1',
            nodes: remoteNodes,
            edges: [kept, refused],
            updated_at: '2026-02-18T10:30:00.000Z',
            revision: 3,
            editor_session_id: 'peer-session',
          },
        });
        await new Promise((r) => setTimeout(r, 20));
      });
      expect(mockStore.edges.map((edge: any) => edge.id)).toEqual(['e-kept']);

      await act(async () => {
        await result.current.saveCanvasToDatabase();
      });
    } finally {
      console.warn = originalWarn;
      mockSetNodes.mockImplementation(() => {});
      mockSetEdges.mockImplementation(() => {});
    }

    expect(lastUpsertPayload.edges.map((edge: any) => edge.id).sort()).toEqual([
      'e-kept',
      'e-refused',
    ]);
    expect(lastUpsertPayload.deleted_edge_ids).not.toContain('e-refused');
    expect(warnings.some((args) => JSON.stringify(args).includes('e-refused'))).toBe(true);
  });
});
