import { afterEach, expect, spyOn, test } from 'bun:test';
import { createEditorProjectV2 } from '@continuum/contracts';
import {
  act,
  cleanup,
  fireEvent,
  render,
} from '@/components/library/__tests__/renderWithCreativeI18n';
import { EditTimeline } from './EditTimeline';
import { createPlayheadStore } from './playheadStore';

const noop = () => undefined;
afterEach(cleanup);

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
      selection={[]}
      onSelectionChange={noop}
      onDrop={noop}
      previewUrlFor={noop}
      sourceDurationFor={noop}
      onEdit={noop}
      onShortcut={noop}
      onAddTrack={noop}
      onTrackState={noop}
      onRemoveTrack={noop}
      onDetectBeats={noop}
      onAddMarker={noop}
      onTransition={noop}
      clipActions={{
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
      }}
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
