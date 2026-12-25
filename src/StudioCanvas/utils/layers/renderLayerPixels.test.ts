import { afterEach, beforeEach, describe, expect, mock, test } from 'bun:test';
import type { LayerTone } from '../../types';
import { toneTable } from './layerTone';
import type { ToneRenderer, ToneRequest } from './toneRenderer';

const shaderCalls: { source: unknown; width: number; height: number }[] = [];
let shaderFailure: Error | undefined;
const shaderClose = mock(() => undefined);
const shaded = { tag: 'shaded', close: shaderClose };
mock.module('@continuum/contracts/ai-studio/hyperframes-runtime/renderShaderStack', () => ({
  renderShaderStackFrame: async (input: { source: unknown; width: number; height: number }) => {
    shaderCalls.push({ source: input.source, width: input.width, height: input.height });
    if (shaderFailure) throw shaderFailure;
    return shaded;
  },
}));
const { renderLayerPixels } = await import('./renderLayerPixels');

const source = { tag: 'photo' } as unknown as CanvasImageSource;
const size = { sourceWidth: 400, sourceHeight: 200 };
const tone: LayerTone = { version: 1, exposure: 0.5 };
const effects = { filmGrain: { amount: 0.5, size: 1 } };

function toneDouble(exact = true) {
  const requests: ToneRequest[] = [];
  const release = mock(() => undefined);
  const image = { tag: 'toned' } as unknown as ImageBitmap;
  const renderer: ToneRenderer = {
    render: async (request) => {
      requests.push(request);
      return { image, exact, release };
    },
    releaseSource: () => undefined,
  };
  return { renderer, requests, release, image };
}

beforeEach(() => {
  shaderCalls.length = 0;
  shaderFailure = undefined;
});
afterEach(() => shaderClose.mockClear());

describe('renderLayerPixels', () => {
  test('an untouched layer gets its own source object back', async () => {
    const { renderer, requests } = toneDouble();
    const pixels = await renderLayerPixels({ source, layer: size, quality: 'final' }, renderer);
    expect(pixels.image).toBe(source);
    expect(requests).toEqual([]);
    expect(shaderCalls).toEqual([]);
  });

  test('tone is drawn at the source size, with the layer table', async () => {
    const { renderer, requests, image, release } = toneDouble();
    const pixels = await renderLayerPixels(
      { source, layer: { ...size, tone }, quality: 'preview' },
      renderer,
    );
    expect(pixels.image).toBe(image);
    expect(requests).toHaveLength(1);
    expect(requests[0]).toMatchObject({ source, width: 400, height: 200, quality: 'preview' });
    expect(requests[0].table).toEqual(toneTable(tone));
    pixels.release();
    expect(release).toHaveBeenCalledTimes(1);
  });

  test('shader effects run on the TONED photo, and each bitmap is freed once', async () => {
    const { renderer, image, release } = toneDouble(false);
    const pixels = await renderLayerPixels(
      { source, layer: { ...size, tone, effects }, quality: 'final' },
      renderer,
    );
    expect(shaderCalls).toEqual([{ source: image, width: 400, height: 200 }]);
    expect(release).toHaveBeenCalledTimes(1);
    expect(pixels.image).toBe(shaded as unknown as CanvasImageSource);
    expect(pixels.exact).toBe(false);
    expect(shaderClose).not.toHaveBeenCalled();
    pixels.release();
    expect(shaderClose).toHaveBeenCalledTimes(1);
  });

  test('a layer with only shader effects never reaches the tone renderer', async () => {
    const { renderer, requests } = toneDouble();
    await renderLayerPixels({ source, layer: { ...size, effects }, quality: 'final' }, renderer);
    expect(requests).toEqual([]);
    expect(shaderCalls[0].source).toBe(source);
  });

  test('a shader failure still frees the toned photo', async () => {
    shaderFailure = new Error('shader failed');
    const { renderer, release } = toneDouble();
    await expect(
      renderLayerPixels({ source, layer: { ...size, tone, effects }, quality: 'final' }, renderer),
    ).rejects.toThrow('shader failed');
    expect(release).toHaveBeenCalledTimes(1);
  });

  test('an unreadable tone stops the render', async () => {
    const { renderer, requests } = toneDouble();
    const unknown = { version: 2 } as unknown as LayerTone;
    await expect(
      renderLayerPixels({ source, layer: { ...size, tone: unknown }, quality: 'final' }, renderer),
    ).rejects.toThrow('cannot read');
    expect(requests).toEqual([]);
  });
});
