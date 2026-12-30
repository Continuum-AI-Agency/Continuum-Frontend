'use client';

// LIVE_ARCHETYPES — one renderer per archetype. Every entry takes the payload as received
// (`data: unknown`) and checks it against the archetype's schema from @continuum/contracts before
// drawing; a payload that does not match draws the invalid state instead of guessing. The views
// themselves only ever see a parsed payload.
//
// The small renderers (a figure, a list, a few rows) stay in the canvas bundle. The heavy ones
// (the trend, flow, map and scenario charts, tables, calendars, boards, forms, retention) are each
// their own chunk, loaded by archetype: a canvas pays only for the ones its modules use, and a module that draws as a form (VisualCard) only needs its renderer for "Ver
// datos", so ArchetypeBody asks for it once the body is on screen (preloadArchetype) and the flip
// is instant. A renderer drawn before its chunk lands shows a placeholder the size of the body at
// that size, so nothing shifts when it arrives; once loaded, every draw is synchronous.
// preloadArchetypes() loads them all (tests, a gallery).

import {
  type ArchetypeData,
  LIVE_COMPOSED_VIEW_TYPE,
  type LiveArchetype,
  type LiveModule,
  parseArchetypeData,
} from '@continuum/contracts';
import { type ComponentType, Suspense, use, useMemo } from 'react';
import { cn } from '@/lib/utils';
import { HomeBriefModule } from '../brief/HomeBriefModule';
import { LiveShimmer } from '../states/LiveStates';
import type { ComposedViewModuleProps } from '../views/ComposedViewModule';
import { AlertView } from './renderers/Alert';
import { BreakdownView } from './renderers/Breakdown';
import { CalendarView } from './renderers/Calendar';
import { ComparisonView } from './renderers/Comparison';
import { FeedView } from './renderers/Feed';
import { FunnelView } from './renderers/Funnel';
import { GaugeView } from './renderers/Gauge';
import { KpiStripView } from './renderers/KpiStrip';
import { MediaGridView } from './renderers/MediaGrid';
import { MetricHeroView } from './renderers/MetricHero';
import { NarrativeView } from './renderers/Narrative';
import { RankedListView } from './renderers/RankedList';
import { RetentionView } from './renderers/Retention';
import { InvalidState } from './states';
import type {
  ArchetypeRenderer,
  ArchetypeRendererProps,
  ArchetypeSize,
  ArchetypeViewProps,
} from './types';

type ViewOf<A extends LiveArchetype> = ComponentType<ArchetypeViewProps<A>>;
type Loader<A extends LiveArchetype> = () => Promise<ViewOf<A>>;

type LazyEntry = {
  renderer: ArchetypeRenderer;
  preload: () => Promise<void>;
  loaded: () => boolean;
};

/** The height a renderer takes at each size while its chunk loads (no shift when it lands). */
const PLACEHOLDER_HEIGHT: Record<ArchetypeSize, string> = {
  S: 'min-h-20',
  M: 'min-h-36',
  L: 'min-h-56',
  XL: 'min-h-64',
};

function ArchetypePlaceholder({ size }: { size: ArchetypeSize }) {
  return (
    <div aria-hidden="true" data-testid="live-archetype-loading">
      <LiveShimmer className={cn('h-full w-full', PLACEHOLDER_HEIGHT[size])} />
    </div>
  );
}

/** A body in its own chunk: loaded on first draw (or preload), synchronous from then on. */
function lazyBody<P extends { size: ArchetypeSize }>(load: () => Promise<ComponentType<P>>) {
  let View: ComponentType<P> | null = null;
  let loading: Promise<void> | null = null;
  const preload = () => {
    loading ??= load().then(
      (loaded) => {
        View = loaded;
      },
      (error: unknown) => {
        loading = null;
        throw error;
      },
    );
    return loading;
  };
  function Loaded(props: P) {
    if (!View) use(preload());
    const Ready = View as ComponentType<P> | null;
    return Ready ? <Ready {...props} /> : null;
  }
  function Body(props: P) {
    if (View) return <View {...props} />;
    return (
      <Suspense fallback={<ArchetypePlaceholder size={props.size} />}>
        <Loaded {...props} />
      </Suspense>
    );
  }
  return { Body, preload, loaded: () => View !== null };
}

/** A heavy renderer: its payload is checked here, its view drawn from its own chunk. */
function defineLazyRenderer<A extends LiveArchetype>(archetype: A, load: Loader<A>): LazyEntry {
  const { Body, preload, loaded } = lazyBody<ArchetypeViewProps<A>>(load);
  function LazyArchetypeRendererEntry({ module, data, size }: ArchetypeRendererProps) {
    const parsed = useMemo(() => parseArchetypeData(archetype, data), [data]);
    if (!parsed.ok) return <InvalidState detail={parsed.error} />;
    return <Body data={parsed.data as ArchetypeData[A]} module={module} size={size} />;
  }
  LazyArchetypeRendererEntry.displayName = `LiveArchetype(${archetype})`;
  return { renderer: LazyArchetypeRendererEntry, preload, loaded };
}

/** A small renderer (a figure, a list, a few rows) stays in the canvas bundle and draws at once. */
function defineEagerRenderer<A extends LiveArchetype>(archetype: A, View: ViewOf<A>): LazyEntry {
  function ArchetypeRendererEntry({ module, data, size }: ArchetypeRendererProps) {
    const parsed = useMemo(() => parseArchetypeData(archetype, data), [data]);
    if (!parsed.ok) return <InvalidState detail={parsed.error} />;
    return <View data={parsed.data as ArchetypeData[A]} module={module} size={size} />;
  }
  ArchetypeRendererEntry.displayName = `LiveArchetype(${archetype})`;
  return { renderer: ArchetypeRendererEntry, preload: () => Promise.resolve(), loaded: () => true };
}

const ENTRIES: Record<LiveArchetype, LazyEntry> = {
  metric_hero: defineEagerRenderer('metric_hero', MetricHeroView),
  kpi_strip: defineEagerRenderer('kpi_strip', KpiStripView),
  timeseries: defineLazyRenderer('timeseries', () =>
    import('./renderers/Timeseries').then((loaded) => loaded.TimeseriesView),
  ),
  comparison: defineEagerRenderer('comparison', ComparisonView),
  ranked_list: defineEagerRenderer('ranked_list', RankedListView),
  table: defineLazyRenderer('table', () =>
    import('./renderers/Table').then((loaded) => loaded.TableView),
  ),
  breakdown: defineEagerRenderer('breakdown', BreakdownView),
  funnel: defineEagerRenderer('funnel', FunnelView),
  feed: defineEagerRenderer('feed', FeedView),
  alert: defineEagerRenderer('alert', AlertView),
  calendar: defineEagerRenderer('calendar', CalendarView),
  media_grid: defineEagerRenderer('media_grid', MediaGridView),
  gauge: defineEagerRenderer('gauge', GaugeView),
  questionnaire: defineLazyRenderer('questionnaire', () =>
    import('./renderers/Questionnaire').then((loaded) => loaded.QuestionnaireView),
  ),
  executable_form: defineLazyRenderer('executable_form', () =>
    import('./renderers/ExecutableForm').then((loaded) => loaded.ExecutableFormView),
  ),
  narrative: defineEagerRenderer('narrative', NarrativeView),
  // V2
  sankey: defineLazyRenderer('sankey', () =>
    import('./renderers/Sankey').then((loaded) => loaded.SankeyView),
  ),
  scenario: defineLazyRenderer('scenario', () =>
    import('./renderers/Scenario').then((loaded) => loaded.ScenarioView),
  ),
  retention: defineEagerRenderer('retention', RetentionView),
  bubble_map: defineLazyRenderer('bubble_map', () =>
    import('./renderers/BubbleMap').then((loaded) => loaded.BubbleMapView),
  ),
  board: defineLazyRenderer('board', () =>
    import('./renderers/Board').then((loaded) => loaded.BoardView),
  ),
};

export const LIVE_ARCHETYPES: Record<LiveArchetype, ArchetypeRenderer> = Object.fromEntries(
  Object.entries(ENTRIES).map(([archetype, entry]) => [archetype, entry.renderer]),
) as Record<LiveArchetype, ArchetypeRenderer>;

/** The composed view and its JSON renderer load only for a canvas that holds one. */
const composedView = lazyBody<ComposedViewModuleProps>(() =>
  import('../views/ComposedViewModule').then((loaded) => loaded.ComposedViewModule),
);

// A catalog type that draws with its own body instead of its archetype's: a composed view's
// envelope is a narrative rendering of the view it carries, drawn only when the view is unreadable.
const BY_TYPE: Readonly<Record<string, ArchetypeRenderer>> = {
  [LIVE_COMPOSED_VIEW_TYPE]: function ComposedViewEntry(props: ArchetypeRendererProps) {
    return <composedView.Body {...props} fallback={LIVE_ARCHETYPES[props.module.archetype]} />;
  },
  // The Jaina brief carries its three prompts (questions or approve-first actions) under its text.
  'home-brief': function HomeBriefEntry(props: ArchetypeRendererProps) {
    return <HomeBriefModule {...props} body={LIVE_ARCHETYPES.narrative} />;
  },
};

/** The renderer a module draws with: its catalog type's own body, else its archetype's. */
export function rendererForModule(
  module: Pick<LiveModule, 'type' | 'archetype'>,
): ArchetypeRenderer {
  return BY_TYPE[module.type] ?? LIVE_ARCHETYPES[module.archetype];
}

/** Starts loading one archetype's renderer (it draws at once when its body asks for it). */
export function preloadArchetype(archetype: LiveArchetype): Promise<void> {
  return ENTRIES[archetype].preload();
}

/** Loads every renderer, or the ones named: after it resolves, every draw is synchronous. */
export async function preloadArchetypes(archetypes?: readonly LiveArchetype[]): Promise<void> {
  const named = archetypes ?? (Object.keys(ENTRIES) as LiveArchetype[]);
  await Promise.all([
    ...named.map((archetype) => ENTRIES[archetype].preload()),
    ...(archetypes ? [] : [composedView.preload()]),
  ]);
}

/** True once every named renderer draws synchronously (loaded here or by any earlier preload). */
export function archetypesLoaded(archetypes: readonly LiveArchetype[]): boolean {
  return archetypes.every((archetype) => ENTRIES[archetype].loaded());
}
