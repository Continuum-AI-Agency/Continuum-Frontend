import { afterEach, expect, mock, test } from 'bun:test';
import {
  applyEditorCommandBatch,
  createEditorProjectV2,
  type EditorCommandBatch,
  type EditorProjectV2,
  editorProjectV2Schema,
} from '@continuum/contracts';
import {
  act,
  cleanup,
  renderHook,
  waitFor,
} from '@/components/library/__tests__/renderWithCreativeI18n';
import type { RowBroadcastSubscription } from '@/lib/supabase/realtime';

const ID = '22222222-2222-4222-8222-222222222222';
let project = createEditorProjectV2({ projectId: ID, title: 'Edit', width: 640, height: 640 });
const revisions = new Map<number, EditorProjectV2>();
const stamp = (value: EditorProjectV2, revision: number): EditorProjectV2 => ({
  ...value,
  revision,
  fingerprint: revision.toString(16).padStart(64, '0'),
});
let reads = 0;
let alreadySubscribed = false;
let subscription: RowBroadcastSubscription | undefined;
const notices: string[] = [];
const show = (notice: { title: string }) => notices.push(notice.title);
mock.module('@/components/ui/ToastProvider', () => ({ useToast: () => ({ show }) }));
mock.module('@/lib/api/videoProjects.client', () => ({
  getVideoProject: async () => {
    reads++;
    return project;
  },
  // The real reducer behind a revision store, as the server has it.
  applyVideoProjectCommands: async (batch: EditorCommandBatch) => {
    revisions.set(project.revision, project);
    const next = applyEditorCommandBatch(project, batch);
    project = stamp(next, project.revision + 1);
    return project;
  },
  restoreVideoProjectTimeline: async (_id: string, input: { restoreRevision: number }) => {
    revisions.set(project.revision, project);
    const snapshot = revisions.get(input.restoreRevision);
    if (!snapshot) throw new Error('Unexpected restore');
    project = stamp(snapshot, project.revision + 1);
    return project;
  },
}));
mock.module('@/lib/api/videoEditorOps.client', () => ({
  runVideoEditorOp: async (_id: string, op: string) => {
    if (op === 'draft_cut') return { jobId: 'job_pending', state: 'running' };
    if (op !== 'add_text') throw new Error(`Unexpected ${op}`);
    project = { ...project, revision: project.revision + 1, fingerprint: 'f'.repeat(64) };
    return { commit: { revision: project.revision, fingerprint: project.fingerprint } };
  },
}));
mock.module('@/lib/supabase/realtime', () => ({
  subscribeToRowBroadcasts: (input: RowBroadcastSubscription) => {
    subscription = input;
    if (alreadySubscribed) void input.onSubscribed?.();
    return () => undefined;
  },
}));
mock.module('@/lib/supabase/client', () => ({
  createSupabaseBrowserClient: () => ({
    schema: () => ({
      from: () => ({
        select() {
          return this;
        },
        eq() {
          return this;
        },
        async maybeSingle() {
          return { data: { actor_type: 'user', summary: 'Independent edit' } };
        },
      }),
    }),
  }),
}));
const { useEditorProject } = await import('./useEditorProject');
const { deleteClipsEdit, moveClipEdit, trimEdit } = await import('./timelineEdits');
afterEach(() => {
  cleanup();
  alreadySubscribed = false;
  reads = 0;
  notices.length = 0;
  revisions.clear();
  project = createEditorProjectV2({ projectId: ID, title: 'Edit', width: 640, height: 640 });
});

test('a pending draft does not refresh or claim a future revision; real edits still refresh', async () => {
  const { result } = renderHook(() => useEditorProject(ID));
  await waitFor(() => expect(result.current.project).not.toBeNull());
  expect(reads).toBe(1);
  await act(async () => {
    await result.current.runOp('draft_cut', { brief: 'Keep my text' });
  });
  expect(reads).toBe(1);
  expect(result.current.busy).toBeNull();
  project = { ...project, revision: 1, fingerprint: 'e'.repeat(64) };
  act(() => subscription?.bindings[0]?.onRow({ revision: 1 }, { eventType: 'UPDATE', old: {} }));
  await waitFor(() => expect(notices).toContain('Updated by another session'));
  expect(reads).toBe(2);
  await act(async () => {
    await result.current.runOp('add_text', { text: 'Title', startSec: 0 });
  });
  expect(reads).toBe(3);
  expect(result.current.project?.revision).toBe(2);
  expect(result.current.canUndo).toBe(true);
});

test('warm subscription shares the initial snapshot and catches a later reconnect', async () => {
  alreadySubscribed = true;
  const { result } = renderHook(() => useEditorProject(ID));
  await waitFor(() => expect(result.current.project).not.toBeNull());
  expect(reads).toBe(1);
  project = { ...project, revision: 3, fingerprint: 'a'.repeat(64) };
  await act(async () => {
    await subscription?.onSubscribed?.();
  });
  expect(result.current.project?.revision).toBe(3);
  expect(reads).toBe(2);
});

test('duplicate broadcasts share an in-flight revision while newer edits still refresh', async () => {
  const { result } = renderHook(() => useEditorProject(ID));
  await waitFor(() => expect(result.current.project).not.toBeNull());
  const update = (revision: number) =>
    subscription?.bindings[0]?.onRow({ revision }, { eventType: 'UPDATE', old: {} });
  await act(async () => {
    project = { ...project, revision: 1, fingerprint: 'a'.repeat(64) };
    update(1);
    update(1);
    project = { ...project, revision: 2, fingerprint: 'b'.repeat(64) };
    update(2);
    update(2);
  });
  expect(reads).toBe(3);
  expect(notices).toHaveLength(2);
  expect(result.current.project?.revision).toBe(2);
});

test('free lift, move and trim each undo and redo as one step, gaps and joins included', async () => {
  const clip = (id: string, timelineStartSec: number) => ({
    id,
    kind: 'video',
    timelineStartSec,
    durationSec: 2,
    source: { sourceType: 'canvas_node', nodeId: id },
    sourceInSec: 0,
  });
  project = editorProjectV2Schema.parse({
    ...project,
    durationSec: 9,
    tracks: [
      {
        id: 'v1',
        name: 'V1',
        kind: 'video',
        order: 0,
        clips: [clip('a', 0), clip('b', 1.5), clip('c', 7)],
      },
    ],
    transitions: [
      {
        id: 'fade',
        trackId: 'v1',
        fromClipId: 'a',
        toClipId: 'b',
        transitionType: 'crossfade',
        durationSec: 0.5,
      },
    ],
  });
  const { result } = renderHook(() => useEditorProject(ID));
  await waitFor(() => expect(result.current.project).not.toBeNull());
  const timeline = () => {
    const { tracks, transitions, durationSec } = result.current.project!;
    return { tracks, transitions, durationSec };
  };
  const edits = [
    (current: EditorProjectV2) => deleteClipsEdit(current, ['c'], false, 'free'),
    (current: EditorProjectV2) => moveClipEdit(current, 'b', 'v1', 4, 'free'),
    (current: EditorProjectV2) => trimEdit(current, 'a', 'end', 1, undefined, 'free'),
  ];
  for (const edit of edits) {
    const before = timeline();
    let landed = false;
    await act(async () => {
      landed = await result.current.apply(edit);
    });
    expect(landed).toBe(true);
    const after = timeline();
    expect(after).not.toEqual(before);
    await act(async () => void (await result.current.undo()));
    expect(timeline()).toEqual(before);
    await act(async () => void (await result.current.redo()));
    expect(timeline()).toEqual(after);
  }
  expect(timeline().transitions).toEqual([]);
  expect(notices).toEqual([]);

  let landed = true;
  await act(async () => {
    landed = await result.current.apply(() => {
      throw new Error('refused');
    });
  });
  expect(landed).toBe(false);
  expect(notices).toHaveLength(1);
});
