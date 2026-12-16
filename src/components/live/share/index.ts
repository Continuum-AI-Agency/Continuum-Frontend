// Continuum Live — lane S: compare side by side (F10), present + snapshot + email report (F39).
export {
  shareApi,
  shareQueryKeys,
  useCancelCanvasPulse,
  useCanvasPulse,
  useClientLinks,
  useCompareModule,
  useCreateClientLink,
  useCreateSnapshot,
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
export { CanvasShareActions, type CanvasShareActionsProps } from './CanvasShareActions';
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
export { LivePrintCanvas, type LivePrintCanvasProps, livePrintHref } from './LivePrintCanvas';
export { ModuleShareControls } from './ModuleShareControls';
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
