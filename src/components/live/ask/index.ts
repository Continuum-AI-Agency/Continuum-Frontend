// Continuum Live — Señalar y preguntar (lane P, F05): select a part of a module, ask about it.
// Mount <LiveSelectionProvider> once around the canvas; draw marks with useSelectable /
// SelectableMark / SelectableRow / useSelectTimeseriesPoint; the composer listens for LIVE_ASK_EVENT.
export { askApi, type LiveAskScope, useAskScope } from './api';
export { type AskLocale, askCopyFor, askLocaleOf, useAskLocale } from './copy';
export {
  breakdownSliceElement,
  comparisonFigureElement,
  comparisonSubjectElement,
  funnelStageElement,
  mediaItemElement,
  moduleElement,
  rankedItemElement,
  tableRowElement,
  timeseriesInstantElements,
  timeseriesPointElement,
} from './elements';
export { LiveSelectionProvider, type LiveSelectionProviderProps } from './LiveSelectionProvider';
export { useLiveAskListener } from './listener';
export { askPromptFor, askScopeLines } from './prompt';
export {
  SELECTABLE_CLASS,
  SelectableMark,
  type SelectableProps,
  SelectableRow,
  useSelectable,
  useSelectTimeseriesPoint,
} from './Selectable';
export {
  askAboutModule,
  askEventDetail,
  buildSelection,
  LIVE_ASK_EVENT,
  type LiveAskEventDetail,
  MAX_SELECTED_ELEMENTS,
} from './selection';
