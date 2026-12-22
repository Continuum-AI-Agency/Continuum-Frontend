'use client';

// <ArchetypeGallery/> — every archetype, at every size, in every envelope state, side by side:
// the QA surface for the component catalog. It draws the modules it is given; with none it loads
// the recorded beta-brand fixtures (real envelopes the Backend mappers answered, see __fixtures__)
// on demand, so the recording never ships in the Live page's own bundle.

import {
  LIVE_ARCHETYPES_LIST,
  type LiveArchetype,
  type LiveEnvelopeStatus,
  type LiveModule,
  liveMissing,
  livePending,
  liveUnavailable,
} from '@continuum/contracts';
import { useEffect, useMemo, useState } from 'react';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import { cn } from '@/lib/utils';
import { ArchetypeBody } from './ArchetypeBody';
import { useArchetypeCopy } from './copy';
import type { ArchetypeSize } from './types';

const SIZES: readonly ArchetypeSize[] = ['S', 'M', 'L', 'XL'];
const STATES: readonly LiveEnvelopeStatus[] = ['ready', 'pending', 'missing', 'unavailable'];
const SPAN: Record<ArchetypeSize, string> = {
  S: 'col-span-12 md:col-span-6 xl:col-span-3',
  M: 'col-span-12 md:col-span-6 xl:col-span-4',
  L: 'col-span-12 xl:col-span-8',
  XL: 'col-span-12',
};

/** The module to show for an archetype in a state: a module in that state when one was given,
 *  otherwise one of its modules with the state's envelope (which carries no figure). */
export function galleryModuleFor(
  modules: readonly LiveModule[],
  archetype: LiveArchetype,
  state: LiveEnvelopeStatus,
): LiveModule | null {
  const own = modules.filter((module) => module.archetype === archetype);
  const exact = own.find((module) => module.envelope.status === state);
  if (exact) return exact;
  const carrier = own[0];
  if (!carrier || state === 'ready') return null;
  const source = carrier.envelope.source;
  // Empty reasons: the state view then says the reason code's own words in the reader's language.
  const envelope =
    state === 'pending'
      ? livePending(source, '')
      : state === 'missing'
        ? liveMissing(source, 'no_data', '')
        : liveUnavailable(source, 'not_deployed', '');
  return { ...carrier, envelope };
}

function useGalleryModules(given: readonly LiveModule[] | undefined): readonly LiveModule[] {
  const [loaded, setLoaded] = useState<readonly LiveModule[]>([]);
  useEffect(() => {
    if (given) return;
    let cancelled = false;
    void import('./__fixtures__').then((fixtures) => {
      if (!cancelled) setLoaded(fixtures.RECORDED.map((entry) => fixtures.moduleOf(entry)));
    });
    return () => {
      cancelled = true;
    };
  }, [given]);
  return given ?? loaded;
}

export function ArchetypeGallery({
  modules: given,
  initialSize = 'M',
  initialState = 'ready',
}: {
  modules?: readonly LiveModule[];
  initialSize?: ArchetypeSize;
  initialState?: LiveEnvelopeStatus;
}) {
  const copy = useArchetypeCopy();
  const modules = useGalleryModules(given);
  const [size, setSize] = useState<ArchetypeSize>(initialSize);
  const [state, setState] = useState<LiveEnvelopeStatus>(initialState);
  const cells = useMemo(
    () =>
      LIVE_ARCHETYPES_LIST.map((archetype) => ({
        archetype,
        module: galleryModuleFor(modules, archetype, state),
      })),
    [modules, state],
  );
  return (
    <section
      aria-label={copy.gallery}
      className="flex flex-col gap-4"
      data-testid="live-archetype-gallery"
    >
      <div className="flex flex-wrap items-center gap-4">
        <div className="flex items-center gap-2">
          <span className="text-muted-foreground text-xs">{copy.gallerySize}</span>
          <ToggleGroup
            onValueChange={(value: string) => {
              if ((SIZES as readonly string[]).includes(value)) setSize(value as ArchetypeSize);
            }}
            size="sm"
            value={size}
            variant="outline"
          >
            {SIZES.map((option) => (
              <ToggleGroupItem key={option} value={option}>
                {option}
              </ToggleGroupItem>
            ))}
          </ToggleGroup>
        </div>
        <div className="flex items-center gap-2">
          <span className="text-muted-foreground text-xs">{copy.galleryState}</span>
          <ToggleGroup
            onValueChange={(value: string) => {
              if ((STATES as readonly string[]).includes(value))
                setState(value as LiveEnvelopeStatus);
            }}
            size="sm"
            value={state}
            variant="outline"
          >
            {STATES.map((option) => (
              <ToggleGroupItem key={option} value={option}>
                {copy.states[option]}
              </ToggleGroupItem>
            ))}
          </ToggleGroup>
        </div>
      </div>
      <div className="grid grid-cols-12 gap-3">
        {cells.map(({ archetype, module }) => (
          <article
            className={cn(
              'flex min-w-0 flex-col gap-2 rounded-xl border bg-card p-4 text-card-foreground',
              SPAN[size],
            )}
            data-gallery-archetype={archetype}
            key={archetype}
          >
            <header className="flex min-w-0 items-baseline justify-between gap-2">
              <h3 className="truncate font-semibold text-sm">{module?.title ?? archetype}</h3>
              <code className="shrink-0 text-muted-foreground text-xs">{archetype}</code>
            </header>
            {module ? (
              <ArchetypeBody holdLastRead={false} module={module} size={size} view="data" />
            ) : (
              <p className="text-muted-foreground text-xs" data-gallery-empty="">
                {copy.reasons.no_data}
              </p>
            )}
          </article>
        ))}
      </div>
    </section>
  );
}
