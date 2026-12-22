'use client';

import { useReactFlow, useStore } from '@xyflow/react';
import { useTranslations } from 'next-intl';
import { useLayoutEffect, useRef } from 'react';
import { Controls } from '@/components/ai-elements/controls';
import { Button } from '@/components/ui/button';
import { STUDIO_FIT_VIEW_OPTIONS } from '../utils/fitViewOptions';

export function StudioViewportControls({ onSteer }: { onSteer: () => void }) {
  const t = useTranslations('studio');
  const { getViewport, setViewport, zoomTo } = useReactFlow();
  const percent = useStore((s) => Math.round(s.transform[2] * 100));
  const width = useStore((s) => s.width);
  const height = useStore((s) => s.height);
  const previous = useRef<{ width: number; height: number } | null>(null);

  // React Flow anchors at the top left. Keep the artwork under the centre
  // when dragging a splitter or returning from a temporarily hidden stage.
  useLayoutEffect(() => {
    if (!width || !height) return;
    const last = previous.current;
    previous.current = { width, height };
    if (!last || (last.width === width && last.height === height)) return;
    const { x, y, zoom } = getViewport();
    void setViewport({ x: x + (width - last.width) / 2, y: y + (height - last.height) / 2, zoom });
  }, [width, height, getViewport, setViewport]);

  const reset = t('zoomReset', { value: percent });
  return (
    <Controls
      className="items-center [&>button]:w-12!"
      fitViewOptions={STUDIO_FIT_VIEW_OPTIONS}
      onZoomIn={onSteer}
      onZoomOut={onSteer}
      onFitView={onSteer}
    >
      <Button
        variant="ghost"
        size="sm"
        title={reset}
        aria-label={reset}
        className="px-0 text-xs tabular-nums"
        onClick={() => {
          onSteer();
          void zoomTo(1, { duration: 150 });
        }}
      >
        {percent}%
      </Button>
    </Controls>
  );
}
