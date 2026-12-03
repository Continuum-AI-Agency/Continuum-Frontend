'use client';

// LIVE_ARCHETYPES — one renderer per archetype. Every entry takes the payload as received
// (`data: unknown`) and checks it against the archetype's schema from @continuum/contracts before
// drawing; a payload that does not match draws the invalid state instead of guessing. The views
// themselves only ever see a parsed payload.

import { type ArchetypeData, type LiveArchetype, parseArchetypeData } from '@continuum/contracts';
import { type ComponentType, useMemo } from 'react';
import { AlertView } from './renderers/Alert';
import { BoardView } from './renderers/Board';
import { BreakdownView } from './renderers/Breakdown';
import { BubbleMapView } from './renderers/BubbleMap';
import { CalendarView } from './renderers/Calendar';
import { ComparisonView } from './renderers/Comparison';
import { ExecutableFormView } from './renderers/ExecutableForm';
import { FeedView } from './renderers/Feed';
import { FunnelView } from './renderers/Funnel';
import { GaugeView } from './renderers/Gauge';
import { KpiStripView } from './renderers/KpiStrip';
import { MediaGridView } from './renderers/MediaGrid';
import { MetricHeroView } from './renderers/MetricHero';
import { NarrativeView } from './renderers/Narrative';
import { QuestionnaireView } from './renderers/Questionnaire';
import { RankedListView } from './renderers/RankedList';
import { RetentionView } from './renderers/Retention';
import { SankeyView } from './renderers/Sankey';
import { ScenarioView } from './renderers/Scenario';
import { TableView } from './renderers/Table';
import { TimeseriesView } from './renderers/Timeseries';
import { InvalidState } from './states';
import type { ArchetypeRenderer, ArchetypeRendererProps, ArchetypeViewProps } from './types';

function defineRenderer<A extends LiveArchetype>(
  archetype: A,
  View: ComponentType<ArchetypeViewProps<A>>,
): ArchetypeRenderer {
  function ArchetypeRendererEntry({ module, data, size }: ArchetypeRendererProps) {
    const parsed = useMemo(() => parseArchetypeData(archetype, data), [data]);
    if (!parsed.ok) return <InvalidState detail={parsed.error} />;
    return <View data={parsed.data as ArchetypeData[A]} module={module} size={size} />;
  }
  ArchetypeRendererEntry.displayName = `LiveArchetype(${archetype})`;
  return ArchetypeRendererEntry;
}

export const LIVE_ARCHETYPES: Record<LiveArchetype, ArchetypeRenderer> = {
  metric_hero: defineRenderer('metric_hero', MetricHeroView),
  kpi_strip: defineRenderer('kpi_strip', KpiStripView),
  timeseries: defineRenderer('timeseries', TimeseriesView),
  comparison: defineRenderer('comparison', ComparisonView),
  ranked_list: defineRenderer('ranked_list', RankedListView),
  table: defineRenderer('table', TableView),
  breakdown: defineRenderer('breakdown', BreakdownView),
  funnel: defineRenderer('funnel', FunnelView),
  feed: defineRenderer('feed', FeedView),
  alert: defineRenderer('alert', AlertView),
  calendar: defineRenderer('calendar', CalendarView),
  media_grid: defineRenderer('media_grid', MediaGridView),
  gauge: defineRenderer('gauge', GaugeView),
  questionnaire: defineRenderer('questionnaire', QuestionnaireView),
  executable_form: defineRenderer('executable_form', ExecutableFormView),
  narrative: defineRenderer('narrative', NarrativeView),
  // V2
  sankey: defineRenderer('sankey', SankeyView),
  scenario: defineRenderer('scenario', ScenarioView),
  retention: defineRenderer('retention', RetentionView),
  bubble_map: defineRenderer('bubble_map', BubbleMapView),
  board: defineRenderer('board', BoardView),
};
