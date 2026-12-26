import { afterEach, beforeEach, describe, expect, it, spyOn } from 'bun:test';
import { useState } from 'react';
import {
  act,
  cleanup,
  fireEvent,
  render,
} from '@/components/library/__tests__/renderWithCreativeI18n';
import type { LayerEditorLayer, StudioNode } from '../../types';
import type { LayerDoc } from '../../utils/layers/layerDocReducer';
import { serializeWorkflowSnapshot } from '../../utils/workflowSerialization';
import { LayerEditorDialog } from './LayerEditorDialog';

/**
 * Tone through the real dialog, inspector and slider: one drag is one undo step, and a saved
 * document comes back with nothing changed but the tone.
 */

const TRACK = 400;
const PointerEventCtor = (window as unknown as { PointerEvent: typeof PointerEvent }).PointerEvent;

/** Saved before tone existed: off-centre anchor, flipped, moving, with effects. */
const legacy = (): LayerEditorLayer => ({
  id: 'a',
  name: 'Photo A',
  sourceNodeId: 'n-a',
  sourceWidth: 100,
  sourceHeight: 100,
  anchor: { x: 12.5, y: 88 },
  position: { x: 100, y: 100 },
  scale: { x: -1.25, y: 0.75 },
  rotation: 30,
  opacity: 0.8,
  durationSec: 2,
  keyframes: [{ property: 'opacity', timeSec: 0, value: 0.8 }],
  blendMode: 'multiply',
  effects: { adjustments: { brightness: 1.2 } },
  visible: true,
  locked: false,
});

const saves: LayerDoc[] = [];

function Harness({ initial }: { initial: LayerEditorLayer[] }) {
  const [open, setOpen] = useState(true);
  return (
    <>
      <button type="button" data-testid="close" onClick={() => setOpen(false)} />
      <LayerEditorDialog
        open={open}
        onOpenChange={setOpen}
        frame={{ width: 512, height: 512 }}
        layers={initial}
        sources={[{ nodeId: 'n-a', ref: 'blob:a', name: 'a' }]}
        onPersist={(doc) => saves.push(doc)}
        onCompose={async () => undefined}
      />
    </>
  );
}

const pause = (ms: number) =>
  act(async () => {
    await new Promise((resolve) => setTimeout(resolve, ms));
  });
const settled = () => pause(200);

/** Selected through the stage, as a person does it. */
function openAndSelect(initial: LayerEditorLayer[] = [legacy()]) {
  const view = render(<Harness initial={initial} />);
  const frame = view.getByTestId('layer-frame');
  fireEvent.pointerDown(frame, { pointerId: 1, clientX: 100, clientY: 100, button: 0 });
  act(() => {
    frame.dispatchEvent(
      new PointerEventCtor('pointerup', {
        pointerId: 1,
        clientX: 100,
        clientY: 100,
        bubbles: true,
      }),
    );
  });
  return { view, section: view.getByTestId('layer-tone') };
}

const FIELDS = ['exposure', 'contrast', 'highlights', 'shadows'] as const;
const input = (section: HTMLElement, field: (typeof FIELDS)[number]) =>
  section.querySelectorAll('input[type="range"]')[FIELDS.indexOf(field)] as HTMLInputElement;

const pointer = (target: EventTarget, type: string, x: number) =>
  act(() => {
    target.dispatchEvent(
      new PointerEventCtor(type, {
        pointerId: 2,
        clientX: x,
        clientY: 5,
        button: 0,
        buttons: type === 'pointerup' ? 0 : 1,
        bubbles: true,
      }),
    );
  });

let restore: Array<() => void> = [];
beforeEach(() => {
  saves.length = 0;
  const rect = spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (
    this: HTMLElement,
  ) {
    // Only a slider's control has a size: enough to turn a pointer position into a value.
    const child = this.firstElementChild as HTMLElement | null;
    const width = child?.dataset?.slot === 'slider-track' ? TRACK : 0;
    return { x: 0, y: 0, left: 0, top: 0, right: width, bottom: 0, width, height: 0 } as DOMRect;
  });
  const fetchSpy = spyOn(globalThis, 'fetch').mockImplementation(
    (async () => new Response('x', { status: 404 })) as unknown as typeof fetch,
  );
  restore = [() => rect.mockRestore(), () => fetchSpy.mockRestore()];
});
afterEach(() => {
  cleanup();
  for (const undo of restore) undo();
});

const undoButton = (view: ReturnType<typeof render>) =>
  view.getByRole('button', { name: 'Undo' }) as HTMLButtonElement;
const redoButton = (view: ReturnType<typeof render>) =>
  view.getByRole('button', { name: 'Redo' }) as HTMLButtonElement;

describe('tone in the dialog', () => {
  it('makes a whole slider drag one undo step', async () => {
    const { view, section } = openAndSelect();
    const slider = section.querySelector('[data-slot="slider"]') as HTMLElement;
    const control = (slider.querySelector('[data-slot="slider-control"]') ??
      slider.querySelector('[data-slot="slider-track"]')?.parentElement) as HTMLElement;

    pointer(control, 'pointerdown', 200);
    for (let step = 1; step <= 8; step += 1) pointer(document, 'pointermove', 200 + step * 10);
    pointer(document, 'pointerup', 280);
    await settled();
    const dragged = saves.at(-1)?.layers[0].tone;
    expect(dragged?.exposure).toBeGreaterThan(0.5);

    fireEvent.click(undoButton(view));
    await settled();
    expect(saves.at(-1)?.layers[0]).toEqual(legacy());
    expect('tone' in (saves.at(-1)?.layers[0] ?? {})).toBe(false);
    expect(undoButton(view).disabled).toBe(true);

    fireEvent.click(redoButton(view));
    await settled();
    expect(saves.at(-1)?.layers[0].tone).toEqual(dragged);
  });

  it('stores each slider under its own name', async () => {
    const { section } = openAndSelect();
    fireEvent.change(input(section, 'exposure'), { target: { value: '1' } });
    fireEvent.change(input(section, 'contrast'), { target: { value: '25' } });
    fireEvent.change(input(section, 'highlights'), { target: { value: '-50' } });
    fireEvent.change(input(section, 'shadows'), { target: { value: '40' } });
    await settled();
    expect(saves.at(-1)?.layers[0].tone).toEqual({
      version: 1,
      exposure: 1,
      contrast: 0.25,
      highlights: -0.5,
      shadows: 0.4,
    });
  });

  it('Reset leaves the layer as it was before tone', async () => {
    const { section } = openAndSelect([{ ...legacy(), tone: { version: 1, exposure: 1 } }]);
    fireEvent.click(section.querySelector('button') as HTMLButtonElement);
    await settled();
    const [saved] = saves.at(-1)?.layers ?? [];
    expect(saved).toEqual(legacy());
    expect(Object.keys(saved)).not.toContain('tone');
  });

  it('a tone it cannot read locks the sliders and leaves Reset', () => {
    const stored = { version: 2, exposure: 1 } as unknown as LayerEditorLayer['tone'];
    const { section } = openAndSelect([{ ...legacy(), tone: stored }]);
    expect(input(section, 'exposure').disabled).toBe(true);
    expect((section.querySelector('button') as HTMLButtonElement).disabled).toBe(false);
  });
});

describe('saving and reopening', () => {
  const reload = (layers: readonly LayerEditorLayer[]) => {
    const node = {
      id: 'editor',
      type: 'layerEditor',
      position: { x: 0, y: 0 },
      data: { layers },
    } as unknown as StudioNode;
    const stored = JSON.parse(JSON.stringify(serializeWorkflowSnapshot([node], [], 'bezier')));
    return stored.nodes[0].data.layers as LayerEditorLayer[];
  };

  it('opening and closing an old document writes nothing', async () => {
    const { view } = openAndSelect(reload([legacy()]));
    fireEvent.click(view.getByTestId('close'));
    await settled();
    expect(saves).toEqual([]);
  });

  it('a toned old document differs from the original by its tone alone', async () => {
    const { section } = openAndSelect(reload([legacy()]));
    fireEvent.change(input(section, 'exposure'), { target: { value: '1' } });
    await settled();
    const [reopened] = reload(saves.at(-1)?.layers ?? []);
    expect(reopened).toEqual({ ...legacy(), tone: { version: 1, exposure: 1 } });

    cleanup();
    const again = openAndSelect([reopened]);
    expect(input(again.section, 'exposure').value).toBe('1');
  });
});
