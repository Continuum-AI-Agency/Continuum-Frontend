// Continuum Live V3 — remake (lane R, F28 Rehacer con un gesto): the drop zone that takes a public
// post or reel link (or a Library item) and the cost dialog that reads it, shows its structure and
// the credit cost before anything runs, and creates the brand's version as a draft on confirm.
// Mount point: see the lane's handoff (the Live canvas surface).
export {
  POLL_MS,
  type RemakeSource,
  remakeApi,
  remakeQueryKeys,
  useConfirmRemake,
  useInspection,
  useStartInspection,
} from './api';
export { REMAKE_COPY, remakeLocaleOf, useRemakeCopy, useRemakeLocale } from './copy';
export { displayModule, RemakeCost, RemakeDialog, RemakeReadyView } from './RemakeDialog';
export { linkFromDrop, RemakeDropZone } from './RemakeDropZone';
