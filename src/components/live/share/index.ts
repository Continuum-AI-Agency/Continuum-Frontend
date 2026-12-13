// Continuum Live — lane S: compare side by side (F10), the explanation level (F11), present +
// snapshot + email report (F39), the agency / client view (F40).
export {
  shareApi,
  shareQueryKeys,
  useCancelCanvasPulse,
  useCanvasPulse,
  useCanvasVisibility,
  useClientLinks,
  useCompareModule,
  useCreateClientLink,
  useCreateSnapshot,
  useModuleVisibility,
  useRevokeClientLink,
  useRevokeSnapshot,
  useSetCanvasPulse,
  useSnapshots,
} from './api';
export {
  CanvasDocument,
  type CanvasDocumentMode,
  type CanvasDocumentProps,
} from './CanvasDocument';
export {
  CanvasShareActions,
  type CanvasShareActionsProps,
  ModuleShareControls,
} from './CanvasShareActions';
export {
  CLIENT_LINK_DAYS,
  ClientLinksDialog,
  type ClientLinksDialogProps,
} from './ClientLinksDialog';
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
export { LivePrintCanvas, type LivePrintCanvasProps, livePrintHref } from './LivePrintCanvas';
export { PresentationMode, type PresentationModeProps } from './PresentationMode';
export { PRINT_SETTLE_MS, PrintView, type PrintViewProps, waitForPrintable } from './PrintView';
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
