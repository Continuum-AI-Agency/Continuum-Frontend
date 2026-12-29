// One free sketch (option B) as the canvas side shows it (mockup creative-screens/c4-b-boceto.png):
// the drawn piece, tagged "Boceto". A stand-in photo carries its "Foto provisional" pill on the
// image itself (option B draws it), so the tile adds no second one. The ficha pane
// (pane/CreativeProjectPane.tsx) draws one per variation.

import type { LiveLocale } from '@continuum/contracts';
import { creativeCopyFor } from './copy';
import type { CreativePreviewsHook } from './ficha';

const TAG =
  'absolute top-[8px] rounded-[5px] px-[6px] py-[2px] text-[10px] leading-[1.5] font-semibold';

export function CreativeSketchTile({
  sketch,
  locale,
}: {
  sketch: CreativePreviewsHook['items'][number];
  locale: LiveLocale;
}) {
  const copy = creativeCopyFor(locale);
  return (
    <figure
      className="relative m-0 overflow-hidden rounded-[10px] border border-[var(--live-chrome-line)] bg-[var(--live-chrome-side)]"
      style={{ aspectRatio: `${sketch.width} / ${sketch.height}` }}
      data-testid="creative-sketch-tile"
      data-provisional={sketch.provisional}
    >
      {/* biome-ignore lint/performance/noImgElement: short-lived signed storage URLs, not optimizable assets */}
      <img src={sketch.url} alt="" className="block size-full object-cover" />
      <span
        className={`${TAG} right-[8px] bg-[var(--live-chrome-ink)] tracking-[0.04em] text-[var(--live-chrome-app)] uppercase`}
      >
        {copy.sketchTag}
      </span>
    </figure>
  );
}
