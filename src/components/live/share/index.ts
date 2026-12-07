// Continuum Live — lane S: compare side by side (F10), the explanation level (F11), present +
// snapshot + email report (F39), the agency / client view (F40).
export {
  shareApi,
  shareQueryKeys,
  useCancelCanvasPulse,
  useCanvasPulse,
  useCanvasVisibility,
  useCompareModule,
  useCreateSnapshot,
  useModuleVisibility,
  useRevokeSnapshot,
  useSetCanvasPulse,
  useSnapshots,
} from './api';
export {
  CanvasShareActions,
  type CanvasShareActionsProps,
  ModuleShareControls,
} from './CanvasShareActions';
export {
  CompareMenu,
  ComparePair,
  type ComparePairProps,
  pairChartRows,
  scaleRows,
} from './Compare';
export { SHARE_COPY, shareLocaleOf, useShareCopy, useShareLocale } from './copy';
export {
  ExplainedModule,
  ExplainLevelProvider,
  ExplainToggle,
  useExplainLevels,
  useModuleExplain,
} from './ExplainLevel';
export { PresentationMode, type PresentationModeProps } from './PresentationMode';
export {
  PulseScheduleDialog,
  type PulseScheduleDialogProps,
  parseEmails,
} from './PulseScheduleDialog';
export { type ComparePairing, comparePairing, useComparePairing } from './pairing';
export { backendCode, ShareDialog, type ShareDialogProps, shareUrl } from './ShareDialog';
export { SnapshotUnavailable, type SnapshotUnavailableReason, SnapshotView } from './SnapshotView';
export {
  AgencyOnly,
  CanvasVisibilitySwitch,
  ClientViewSwitch,
  ModuleVisibilitySwitch,
  useClientViewModules,
} from './Visibility';
