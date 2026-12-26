import { afterEach, beforeEach, describe, expect, it, spyOn } from 'bun:test';
import {
  act,
  cleanup,
  render,
  waitFor,
} from '@/components/library/__tests__/renderWithCreativeI18n';
import type { LayerEditorLayer, LayerTone } from '../../types';
import { compositeLayers } from '../../utils/layers/compositeLayers';
import { applyToneTable, toneTable } from '../../utils/layers/layerTone';
import {
  asSource,
  FakeCanvas,
  fakePhoto,
  installFakeCanvas,
} from '../../utils/layers/testing/fakeCanvas';
import { LayerStage } from './LayerStage';

/**
 * A toned layer on the stage, through the real renderer on its CPU path (there is no WebGPU
 * here). The canvas double holds real bytes, so these compare pictures and not calls.
 */

const photo = fakePhoto(20, 10);
const tone: LayerTone = { version: 1, exposure: 0.5, shadows: 0.4 };

const layer = (over: Partial<LayerEditorLayer> = {}): LayerEditorLayer => ({
  id: 'a',
  name: 'Photo A',
  sourceNodeId: 'n-a',
  sourceWidth: 20,
  sourceHeight: 10,
  anchor: { x: 3, y: 9 },
  position: { x: 100, y: 100 },
  scale: { x: -1, y: 1 },
  rotation: 0,
  opacity: 1,
  blendMode: 'normal',
  visible: true,
  locked: false,
  ...over,
});

const expected = (value: LayerTone) => {
  const bytes = photo.data.slice();
  applyToneTable(bytes, toneTable(value));
  return bytes;
};

const stage = (value: LayerEditorLayer) => (
  <LayerStage
    frame={{ width: 512, height: 512 }}
    layers={[value]}
    sources={new Map([['a', 'blob:a']])}
    selectedIds={[]}
    onSelectionChange={() => undefined}
    onBegin={() => undefined}
    onPreview={() => undefined}
    onCancel={() => undefined}
    snapEnabled={false}
  />
);

const screens = new WeakMap<object, FakeCanvas>();
const screenOf = (view: ReturnType<typeof render>) => {
  const canvas = view.container.ownerDocument.querySelector('[data-layer-id="a"] canvas');
  return canvas ? screens.get(canvas) : undefined;
};

/** A boolean on purpose: a failed matcher on a node prints the whole DOM. */
const shows = (view: ReturnType<typeof render>, selector: string) =>
  view.container.querySelector(selector) !== null;

const scope = globalThis as unknown as { createImageBitmap?: unknown };
const originalBitmap = scope.createImageBitmap;
let restore: Array<() => void> = [];

beforeEach(() => {
  const fetchSpy = spyOn(globalThis, 'fetch').mockImplementation(
    (async () => new Response('photo')) as unknown as typeof fetch,
  );
  const contextSpy = spyOn(
    (window as unknown as { HTMLCanvasElement: { prototype: HTMLCanvasElement } }).HTMLCanvasElement
      .prototype,
    'getContext',
  ).mockImplementation(function (this: HTMLCanvasElement) {
    let screen = screens.get(this);
    if (!screen) {
      screen = new FakeCanvas(this.width, this.height);
      screens.set(this, screen);
    }
    return screen.getContext();
  } as never);
  const warnSpy = spyOn(console, 'warn').mockImplementation(() => undefined);
  scope.createImageBitmap = async () => photo;
  restore = [
    installFakeCanvas(),
    () => fetchSpy.mockRestore(),
    () => contextSpy.mockRestore(),
    () => warnSpy.mockRestore(),
    () => {
      scope.createImageBitmap = originalBitmap;
    },
  ];
});

afterEach(() => {
  cleanup();
  for (const undo of restore) undo();
});

describe('a layer without tone', () => {
  it('is still a plain image that reads nothing', () => {
    const view = render(stage(layer()));
    expect(shows(view, 'img[data-layer-id="a"]')).toBe(true);
    expect(shows(view, 'canvas')).toBe(false);
    expect(globalThis.fetch).not.toHaveBeenCalled();
  });
});

describe('a layer with tone', () => {
  it('keeps the original up until its first toned frame', async () => {
    const view = render(stage(layer({ tone })));
    expect(shows(view, '[data-layer-id="a"] img')).toBe(true);
    await waitFor(() => expect(shows(view, '[data-layer-id="a"] img')).toBe(false));
    expect(screenOf(view)?.data).toEqual(expected(tone));
  });

  it('shows the same bytes Compose places', async () => {
    const view = render(stage(layer({ tone })));
    await waitFor(() => expect(screenOf(view)?.data).toEqual(expected(tone)));

    FakeCanvas.created = [];
    await compositeLayers({
      frame: { width: 64, height: 64 },
      layers: [layer({ tone })],
      images: new Map([['a', asSource(photo)]]),
    });
    const [composition] = FakeCanvas.created;
    expect(composition.drawn).toHaveLength(1);
    expect(composition.drawn[0].data).toEqual(screenOf(view)?.data as Uint8ClampedArray);
  });

  it('ends a fast drag on the last value', async () => {
    const view = render(stage(layer({ tone })));
    for (let step = 1; step <= 20; step += 1) {
      view.rerender(stage(layer({ tone: { version: 1, exposure: step / 20 } })));
    }
    const last = expected({ version: 1, exposure: 1 });
    await waitFor(() => expect(screenOf(view)?.data).toEqual(last));
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 300));
    });
    expect(screenOf(view)?.data).toEqual(last);
    expect(globalThis.fetch).toHaveBeenCalledTimes(1);
  });

  it('is not redrawn when it only moves', async () => {
    const view = render(stage(layer({ tone })));
    await waitFor(() => expect(screenOf(view)?.data).toEqual(expected(tone)));
    const drawn = screenOf(view)?.drawn.length;

    view.rerender(stage(layer({ tone, position: { x: 140, y: 100 }, rotation: 20, opacity: 0.5 })));
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 30));
    });
    const box = view.container.querySelector('[data-layer-id="a"]') as HTMLElement;
    expect(box.style.transform).toContain('translate(140px');
    expect(screenOf(view)?.drawn.length).toBe(drawn as number);
  });

  it('goes back to the plain image when tone is cleared', async () => {
    const view = render(stage(layer({ tone })));
    await waitFor(() => expect(screenOf(view)?.data).toEqual(expected(tone)));
    view.rerender(stage(layer()));
    expect(shows(view, 'img[data-layer-id="a"]')).toBe(true);
    expect(shows(view, 'canvas')).toBe(false);
  });

  it('reports a tone it cannot read, on the stage and in Compose', async () => {
    const unreadable = layer({ tone: { version: 2 } as unknown as LayerTone });
    const view = render(stage(unreadable));
    await waitFor(() => expect(shows(view, '[data-layer-id="a"] span')).toBe(true));
    await expect(
      compositeLayers({
        frame: { width: 64, height: 64 },
        layers: [unreadable],
        images: new Map([['a', asSource(photo)]]),
      }),
    ).rejects.toThrow('cannot read');
  });
});
