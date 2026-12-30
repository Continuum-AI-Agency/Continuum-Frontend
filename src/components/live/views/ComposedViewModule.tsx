'use client';

// The body of a `composed-view` module: the validated view that rides in the module's
// `spec.args.composedView`, drawn by <ComposedView/> without its title (the module frame prints
// it). A module whose view does not parse draws its envelope (the narrative rendering of the same
// view) through `fallback`, so a drifted row still reads.

import { liveComposedViewOf } from '@continuum/contracts';
import { useCallback, useMemo } from 'react';
import { useArchetypeLocale } from '../archetypes/copy';
import type { ArchetypeRenderer, ArchetypeRendererProps } from '../archetypes/types';
import { askAboutModule } from '../ask/selection';
import { ComposedView } from './ComposedView';
import { ViewAskProvider } from './desk';

export type ComposedViewModuleProps = ArchetypeRendererProps & {
  /** Draws the module when it carries no valid view (the archetype's own renderer). */
  fallback: ArchetypeRenderer;
};

export function ComposedViewModule({
  module,
  data,
  size,
  fallback: Fallback,
}: ComposedViewModuleProps) {
  const view = useMemo(() => liveComposedViewOf(module), [module]);
  const locale = useArchetypeLocale();
  // A choice reaches the chat with the module it came from, as any question about a module does.
  const ask = useCallback(
    (text: string) => {
      askAboutModule(module, text, locale);
    },
    [module, locale],
  );
  if (!view) return <Fallback data={data} module={module} size={size} />;
  return (
    <ViewAskProvider value={ask}>
      <ComposedView showTitle={false} size={size} view={view} />
    </ViewAskProvider>
  );
}
