'use client';

// The composed views in the gallery: every piece a view can hold, asking into a line under it so a
// choice can be seen to send its question and nothing else; then what the Organic agent's tools draw,
// as its server built them from invented results.

import { liveComposedViewSchema } from '@continuum/contracts';
import { useState } from 'react';
import { ComposedViewCard } from '@/components/organic/agent/ComposedViewCard';
import { ComposedView, ViewAskProvider } from '../views';
import ORGANIC_VIEWS from '../views/__fixtures__/organicViews.json';
import { PIECES_VIEW, VIEW } from '../views/__fixtures__/view';

export function GalleryViews() {
  const [asked, setAsked] = useState('');
  return (
    <div className="flex max-w-3xl flex-col gap-10" data-gallery-views>
      <ViewAskProvider value={setAsked}>
        <ComposedView view={PIECES_VIEW} />
        <p className="text-muted-foreground text-sm" data-testid="gallery-asked">
          {asked}
        </p>
        <ComposedView view={VIEW} />
      </ViewAskProvider>
      {Object.entries(ORGANIC_VIEWS).map(([tool, view]) => (
        <div data-gallery-tool={tool} key={tool}>
          <ComposedViewCard view={liveComposedViewSchema.parse(view)} />
        </div>
      ))}
    </div>
  );
}
