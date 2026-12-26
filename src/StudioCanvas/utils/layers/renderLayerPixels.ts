import { type LayerDetails, layerDetailGeometry } from '@continuum/contracts';
import type { LayerEditorLayer } from '../../types';
import { hasShaderStack, shaderStackFromClipEffects } from '../render/shaderStack';
import { readLayerTone, toneTable } from './layerTone';
import { type ToneQuality, type ToneRenderer, toneRenderer } from './toneRenderer';

/**
 * A layer's own pixels, before it is placed: tone first, then its shader effects.
 *
 * The stage and Compose both get a toned photo from here, which is what makes the picture on
 * screen the picture that is saved. A layer with neither gets its source back untouched.
 */
export interface LayerPixels {
  image: CanvasImageSource;
  /** False for a reduced preview; ask again with `final` when the edit settles. */
  exact: boolean;
  release: () => void;
}

function drawDetails(
  source: CanvasImageSource,
  details: LayerDetails,
  width: number,
  height: number,
) {
  const { mask, stamps, text } = layerDetailGeometry(details, width, height);
  const output = new OffscreenCanvas(width, height);
  const ctx = output.getContext('2d');
  if (!ctx) throw new Error('Photo editing canvas unavailable');
  if (mask) {
    if (mask.shape === 'ellipse') ctx.ellipse(mask.x, mask.y, mask.rx, mask.ry, 0, 0, Math.PI * 2);
    else ctx.rect(mask.x - mask.rx, mask.y - mask.ry, mask.rx * 2, mask.ry * 2);
    ctx.clip();
  }
  if (!text?.textOnly) {
    ctx.drawImage(source, 0, 0, width, height);
    for (const stamp of stamps) {
      ctx.save();
      ctx.beginPath();
      ctx.arc(stamp.x, stamp.y, stamp.r, 0, Math.PI * 2);
      ctx.clip();
      ctx.drawImage(source, stamp.dx, stamp.dy, width, height);
      ctx.restore();
    }
  }
  if (text) {
    ctx.font = (text.bold ? 'bold ' : '') + text.size + 'px ' + text.family;
    ctx.fillStyle = text.color;
    ctx.textAlign = 'center';
    ctx.fillText(text.content, text.x, text.y);
  }
  return output;
}

export async function renderLayerPixels(
  input: {
    source: CanvasImageSource;
    layer: Pick<LayerEditorLayer, 'tone' | 'details' | 'effects' | 'sourceWidth' | 'sourceHeight'>;
    quality: ToneQuality;
    signal?: AbortSignal;
  },
  renderer: ToneRenderer = toneRenderer,
): Promise<LayerPixels> {
  const { source, layer, quality, signal } = input;
  const { sourceWidth: width, sourceHeight: height } = layer;
  const tone = readLayerTone(layer);
  const toned = tone
    ? await renderer.render({ source, width, height, table: toneTable(tone), quality, signal })
    : { image: source, exact: true, release: () => undefined };
  if (!layer.details && !hasShaderStack(layer.effects)) return toned;

  try {
    const edited = layer.details
      ? drawDetails(toned.image, layer.details, width, height)
      : toned.image;
    if (!hasShaderStack(layer.effects))
      return { image: edited, exact: toned.exact, release: () => undefined };
    const { renderShaderStackFrame } = await import(
      '@continuum/contracts/ai-studio/hyperframes-runtime/renderShaderStack'
    );
    const image = await renderShaderStackFrame({
      source: edited,
      width,
      height,
      stack: shaderStackFromClipEffects(layer.effects),
    });
    return { image, exact: toned.exact, release: () => image.close() };
  } finally {
    toned.release();
  }
}
