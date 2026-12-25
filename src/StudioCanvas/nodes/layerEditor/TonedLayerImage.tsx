'use client';

import { type CSSProperties, useEffect, useRef, useState } from 'react';
import { useUiErrorMessage } from '@/i18n/errors';
import type { LayerEditorLayer } from '../../types';
import { renderLayerPixels } from '../../utils/layers/renderLayerPixels';
import { type ToneQuality, toneRenderer } from '../../utils/layers/toneRenderer';
import { latestWins } from '../timeline/TimelineShaderPreview';

/** How long a slider rests before a reduced preview is replaced by the full-size photo. */
const SETTLE_MS = 200;

/**
 * A photo layer with tone, drawn from the pixels Compose will use.
 *
 * The decoded photo is kept between slider steps. Moving, rotating or fading the layer only
 * changes `style` and never redraws it. The original stays visible until the first toned
 * frame is ready, so the layer does not blink when tone is first touched.
 */
export function TonedLayerImage({
  layer,
  src,
  style,
}: {
  layer: LayerEditorLayer;
  src: string;
  style: CSSProperties;
}) {
  const uiErrorText = useUiErrorMessage();
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [schedule] = useState(latestWins);
  const [photo, setPhoto] = useState<ImageBitmap>();
  const [painted, setPainted] = useState(false);
  const [error, setError] = useState<string>();
  const { tone, details, effects, sourceWidth, sourceHeight } = layer;

  useEffect(() => {
    let cancelled = false;
    let decoded: ImageBitmap | undefined;
    void (async () => {
      try {
        const response = await fetch(src);
        if (!response.ok) throw new Error(`Could not read layer (${response.status})`);
        decoded = await createImageBitmap(await response.blob());
        if (cancelled) decoded.close();
        else setPhoto(decoded);
      } catch (problem) {
        if (!cancelled) setError(uiErrorText(problem));
      }
    })();
    return () => {
      cancelled = true;
      decoded?.close();
      setPhoto(undefined);
      toneRenderer.releaseSource();
    };
  }, [src, uiErrorText]);

  useEffect(() => {
    if (!photo) return;
    const superseded = new AbortController();
    let settle: ReturnType<typeof setTimeout> | undefined;
    const paint = (quality: ToneQuality) =>
      schedule(async () => {
        if (superseded.signal.aborted) return;
        try {
          const pixels = await renderLayerPixels({
            source: photo,
            layer: { tone, details, effects, sourceWidth, sourceHeight },
            quality,
            signal: superseded.signal,
          });
          try {
            // A finished frame is painted even when a newer step is waiting, so a fast drag
            // keeps moving instead of freezing. Steps run in order, so newer still wins.
            const context = canvasRef.current?.getContext('2d');
            if (!context) return;
            context.clearRect(0, 0, sourceWidth, sourceHeight);
            context.drawImage(pixels.image, 0, 0, sourceWidth, sourceHeight);
          } finally {
            pixels.release();
          }
          setPainted(true);
          setError(undefined);
          if (!pixels.exact && !superseded.signal.aborted) {
            settle = setTimeout(() => paint('final'), SETTLE_MS);
          }
        } catch (problem) {
          if (!superseded.signal.aborted) setError(uiErrorText(problem));
        }
      });
    paint('preview');
    return () => {
      superseded.abort();
      clearTimeout(settle);
    };
  }, [details, effects, photo, schedule, sourceHeight, sourceWidth, tone, uiErrorText]);

  return (
    <div
      data-layer-id={layer.id}
      className="pointer-events-none absolute left-0 top-0 max-w-none select-none"
      style={style}
    >
      {painted ? null : (
        <img
          src={src}
          alt={layer.name}
          draggable={false}
          className="absolute inset-0 h-full w-full max-w-none"
        />
      )}
      <canvas
        ref={canvasRef}
        width={sourceWidth}
        height={sourceHeight}
        role="img"
        aria-label={layer.name}
        className="absolute inset-0 h-full w-full"
      />
      {error ? (
        <span className="absolute inset-0 flex items-center justify-center bg-destructive/80 p-2 text-center text-xs text-destructive-foreground">
          {error}
        </span>
      ) : null}
    </div>
  );
}
