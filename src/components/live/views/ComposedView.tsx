'use client';

// <ComposedView view={v}/> — a view composed for one question, by Jaina for Live or by the server
// from an Organic tool's result, drawn from approved pieces only. The validated JSON becomes a
// json-render spec (spec.ts) and our registry (registry.tsx) draws it: the pieces are ours, the
// numbers come from the view's figures table, and nothing outside the registry can be drawn. Open
// canvas: no borders at rest, a soft surface on hover; blocks enter staggered with the Live tokens.

import { type LiveComposedView, liveComposedTabsOf } from '@continuum/contracts';
import { JSONUIProvider, Renderer } from '@json-render/react';
import { useMemo } from 'react';
import { cn } from '@/lib/utils';
import { useArchetypeLocale } from '../archetypes/copy';
import type { ArchetypeSize } from '../archetypes/types';
import { annotationsByTarget, figuresById } from './build';
import { useViewAsk, ViewDeskProvider } from './desk';
import { VIEW_REGISTRY } from './registry';
import { ASK_ACTION, specOf } from './spec';

export type ComposedViewProps = {
  view: LiveComposedView;
  /** The footprint the forms draw for; L (a focus module) when drawn on its own. */
  size?: ArchetypeSize;
  /** Off inside a module frame, which already prints the title. */
  showTitle?: boolean;
  className?: string;
};

export function ComposedView({ view, size = 'L', showTitle = true, className }: ComposedViewProps) {
  const locale = useArchetypeLocale();
  const ask = useViewAsk();
  const desk = useMemo(
    () => ({ figures: figuresById(view), notes: annotationsByTarget(view), size, locale }),
    [view, size, locale],
  );
  const spec = useMemo(() => specOf(view), [view]);
  const tabs = liveComposedTabsOf(view);
  const handlers = useMemo(
    () => ({
      [ASK_ACTION]: ({ text }: Record<string, unknown>) => {
        if (typeof text === 'string') ask?.(text);
      },
    }),
    [ask],
  );
  return (
    <section
      aria-label={view.title[locale]}
      className={cn('@container/view flex min-w-0 flex-col gap-4', className)}
      data-testid="live-composed-view"
    >
      {showTitle ? (
        <header className="flex flex-col gap-0.5">
          <h3 className="font-semibold text-[var(--live-ink)] text-[length:var(--live-text-module-title)]">
            {view.title[locale]}
          </h3>
          {view.question === view.title[locale] ? null : (
            <p className="text-muted-foreground text-xs">{view.question}</p>
          )}
        </header>
      ) : null}
      <ViewDeskProvider value={desk}>
        {/* The open tab is state seeded once: a view with other tabs starts on its own first one. */}
        <JSONUIProvider
          handlers={handlers}
          initialState={{ tab: tabs[0] }}
          key={tabs.join('\u0001')}
          registry={VIEW_REGISTRY}
        >
          <Renderer registry={VIEW_REGISTRY} spec={spec} />
        </JSONUIProvider>
      </ViewDeskProvider>
    </section>
  );
}
