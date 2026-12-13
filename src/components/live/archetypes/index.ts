// The Live component catalog: one renderer per archetype (twenty-one), the body that picks one and
// draws the envelope's honest states, and the gallery that shows them all. Seam for the Live shell
// (lane D) and the executable form (lane J): see the spec's Frontend seam.

export { ArchetypeBody, type ArchetypeBodyProps } from './ArchetypeBody';
export { ArchetypeGallery } from './ArchetypeGallery';
export {
  type ArchetypeActions,
  ArchetypeActionsProvider,
  type ArchetypeAnswer,
  fixToAction,
  LIVE_ACTION_EVENT,
  LIVE_ANSWER_EVENT,
} from './actions';
export { archetypeLocaleOf, useArchetypeLocale } from './copy';
export { formatDelta, formatFigureValue, formatLiveDate } from './format';
export { DeltaChip, FigureValue, ToneBadge } from './primitives';
export { readContextOf } from './readContext';
export { LIVE_ARCHETYPES, preloadArchetype, preloadArchetypes } from './registry';
export type { ArchetypeRenderer, ArchetypeRendererProps, ArchetypeSize } from './types';
