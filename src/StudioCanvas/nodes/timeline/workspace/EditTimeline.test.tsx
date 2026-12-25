import { afterEach, expect, spyOn, test } from 'bun:test';
import { createEditorProjectV2, editorProjectV2Schema } from '@continuum/contracts';
import { type ComponentProps, useState } from 'react';
import {
  act,
  cleanup,
  fireEvent,
  render,
} from '@/components/library/__tests__/renderWithCreativeI18n';
import { EditTimeline } from './EditTimeline';
import { createPlayheadStore } from './playheadStore';
import { findClip, simulate, type TimelineMode } from './timelineEdits';

const noop = () => undefined;
afterEach(cleanup);

const timelineProps = {
  mode: 'magnetic',
  onModeChange: noop,
  selection: [],
  onSelectionChange: noop,
  onDrop: noop,
  previewUrlFor: noop,
  sourceDurationFor: noop,
  onEdit: noop,
  onShortcut: noop,
  onAddTrack: noop,
  onTrackState: noop,
  onRemoveTrack: noop,
  onDetectBeats: noop,
  onAddMarker: noop,
  onTransition: noop,
  clipActions: {
    split: noop,
    rippleDelete: noop,
    deleteLeaveGap: noop,
    copy: noop,
    duplicate: noop,
    toggleClipAudio: noop,
    cutPauses: noop,
    detectBeats: noop,
    animate: noop,
    look: noop,
    transition: noop,
  },
} satisfies Omit<ComponentProps<typeof EditTimeline>, 'project' | 'store'>;

const cut = (lockedId?: string) =>
  editorProjectV2Schema.parse({
    ...createEditorProjectV2({ projectId: 'p1', title: 'Edit', width: 640, height: 640 }),
    durationSec: 6,
    tracks: [
      {
        id: 'v1',
        name: 'V1',
        kind: 'video',
        order: 0,
        clips: [
          { id: 'a', start: 0 },
          { id: 'b', start: 4 },
        ].map(({ id, start }) => ({
          id,
          kind: 'video',
          name: id,
          locked: id === lockedId,
          timelineStartSec: start,
          durationSec: 2,
          source: { sourceType: 'canvas_node', nodeId: id },
          sourceInSec: 0,
        })),
      },
    ],
  });

/** Drags a clip by whole seconds and returns where it was drawn and the project it made. */
async function dragClip(project: ReturnType<typeof cut>, mode: TimelineMode, seconds: number) {
  let result = project;
  let edits = 0;
  const view = render(
    <EditTimeline
      {...timelineProps}
      project={project}
      mode={mode}
      store={createPlayheadStore()}
      onEdit={(build) => {
        const edit = typeof build === 'function' ? build(project) : build;
        if (!edit) return;
        edits += 1;
        result = simulate(project, edit.forward);
      }}
    />,
  );
  await act(async () => {});
  const lanes = view.getByRole('listbox');
  lanes.setPointerCapture = noop;
  lanes.releasePointerCapture = noop;
  document.elementsFromPoint = () => [];
  const at = (clientX: number) => ({ button: 0, pointerId: 2, clientX });
  fireEvent.pointerDown(view.container.querySelector('[data-clip-id="b"]')!, at(300));
  // Sixty pixels a second is the timeline's opening zoom.
  fireEvent.pointerMove(lanes, at(300 + seconds * 60));
  const drawn = [...view.container.querySelectorAll<HTMLElement>('[data-clip-id="b"]')]
    .map((element) => Number.parseFloat(element.style.left) / 60)
    .at(-1);
  fireEvent.pointerUp(lanes, at(300 + seconds * 60));
  cleanup();
  return { drawn, start: findClip(result, 'b')?.clip.timelineStartSec, edits };
}

test('a two-hour timeline mounts only nearby clips and ruler labels, including after a seek', async () => {
  const project = cut();
  project.durationSec = 7200;
  const last = project.tracks[0]!.clips[1]!;
  last.timelineStartSec = 7198;
  const view = render(
    <EditTimeline {...timelineProps} project={project} store={createPlayheadStore()} />,
  );
  const ruler = view.container.querySelector('[data-timeline-ruler]')!;
  const scroller = ruler.closest('.overflow-auto')!;
  expect(ruler.querySelectorAll('span').length).toBeLessThan(100);
  expect(view.container.querySelector('[data-clip-id="a"]')).toBeTruthy();
  expect(view.container.querySelector('[data-clip-id="b"]')).toBeNull();
  scroller.scrollLeft = 7198 * 60;
  fireEvent.scroll(scroller);
  await act(async () => {});
  expect(view.container.querySelector('[data-clip-id="b"]')).toBeTruthy();
  expect(view.container.querySelector('[data-clip-id="a"]')).toBeNull();
  expect(ruler.textContent).toContain('120:00');
});

test('the toggle names both modes, shows the active one and reports a switch', async () => {
  function Host() {
    const [mode, setMode] = useState<TimelineMode>('magnetic');
    return (
      <EditTimeline
        {...timelineProps}
        project={cut()}
        store={createPlayheadStore()}
        mode={mode}
        onModeChange={setMode}
      />
    );
  }
  const view = render(<Host />);
  await act(async () => {});
  const pressed = () =>
    ['Magnetic', 'Free'].map((name) =>
      view.getByRole('button', { name }).getAttribute('aria-pressed'),
    );
  expect(pressed()).toEqual(['true', 'false']);
  fireEvent.click(view.getByRole('button', { name: 'Free' }));
  expect(pressed()).toEqual(['false', 'true']);
});

test('a free drag is drawn where it lands, in open time or beside the clip it covers', async () => {
  expect(await dragClip(cut(), 'free', 3)).toEqual({ drawn: 7, start: 7, edits: 1 });
  // Dropped on "a" (0 to 2 s): the nearest free start is 2 s.
  expect(await dragClip(cut(), 'free', -3)).toEqual({ drawn: 2, start: 2, edits: 1 });
});

test('a locked clip does not follow the pointer in either mode', async () => {
  for (const mode of ['magnetic', 'free'] as const) {
    expect(await dragClip(cut('b'), mode, 3)).toEqual({ drawn: 4, start: 4, edits: 0 });
  }
});

test('scrub seeks once per frame and immediately flushes the last sample on release', async () => {
  const store = createPlayheadStore();
  const seeks: number[] = [];
  const settled: number[] = [];
  store.connect({
    seek(sec) {
      seeks.push(sec);
      store.publish(sec, false);
    },
    play: noop,
    pause: noop,
    toggle: noop,
  });
  store.subscribeSettled(() => settled.push(store.getSettled()));
  const view = render(
    <EditTimeline
      project={createEditorProjectV2({ projectId: 'p1', title: 'Edit', width: 640, height: 640 })}
      store={store}
      {...timelineProps}
    />,
  );
  await act(async () => {});
  const ruler = view.container.querySelector('[data-timeline-ruler]')!;
  const lanes = view.getByRole('listbox');
  lanes.setPointerCapture = noop;
  lanes.releasePointerCapture = noop;
  const frames = new Map<number, FrameRequestCallback>();
  let count = 0;
  const schedule = spyOn(globalThis, 'requestAnimationFrame').mockImplementation((cb) => {
    frames.set(++count, cb);
    return count;
  });
  const cancel = spyOn(globalThis, 'cancelAnimationFrame').mockImplementation((id) => {
    frames.delete(id);
  });
  const point = (clientX: number) => ({ button: 0, pointerId: 2, clientX });
  try {
    fireEvent.pointerDown(ruler, point(60));
    expect(seeks).toEqual([1]);
    for (let i = 61; i <= 120; i++) fireEvent.pointerMove(lanes, point(i));
    expect(seeks).toEqual([1]);
    expect(frames.size).toBe(1);
    act(() => {
      for (const cb of frames.values()) cb(10);
      frames.clear();
    });
    expect(seeks).toEqual([1, 2]);
    expect(settled).toEqual([]);
    expect(store.getSec()).toBe(2);
    fireEvent.pointerMove(lanes, point(180));
    fireEvent.pointerUp(lanes, point(180));
    expect(seeks).toEqual([1, 2, 3]);
    expect(settled).toEqual([3]);
    expect(frames.size).toBe(0);
    fireEvent.pointerDown(ruler, point(240));
    fireEvent.pointerMove(lanes, point(300));
    fireEvent.pointerCancel(lanes, point(300));
    expect(frames.size).toBe(0);
    expect(settled).toEqual([3, 4]);
  } finally {
    schedule.mockRestore();
    cancel.mockRestore();
  }
});
