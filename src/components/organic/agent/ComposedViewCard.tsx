'use client';

// What a tool found, drawn in the chat with the same pieces as Continuum Live. The Live renderer
// and its charts load only when a turn has a view to show.

import type { LiveComposedView } from '@continuum/contracts';
import dynamic from 'next/dynamic';
import { ViewAskProvider } from '@/components/live/views/desk';
import '@/components/live/tokens.generated.css';

const ComposedView = dynamic(() =>
  import('@/components/live/views/ComposedView').then((module) => module.ComposedView),
);

export function ComposedViewCard({
  view,
  onAsk,
}: {
  view: LiveComposedView;
  /** Sends a choice as the person's reply; absent while a reply cannot be sent. */
  onAsk?: (text: string) => void;
}) {
  return (
    <ViewAskProvider value={onAsk ?? null}>
      <ComposedView className="py-1" size="M" view={view} />
    </ViewAskProvider>
  );
}
