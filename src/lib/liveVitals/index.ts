// Live real-user speed measurement (Live 1.0, stage 1). <LiveVitals /> (components/live/vitals)
// opens the visit and sends; the canvas calls useLiveCanvasReady with the modules it read.

export { createVitalsBatcher, type VitalsBatcher } from './batcher';
export { canvasReadyRating, livePageOf, navigationKindOf } from './navigation';
export { canvasSettled, type ReadinessModule, visibleModuleIds } from './readiness';
export {
  endLiveVisit,
  ensureLiveVisit,
  flushLiveVitals,
  LIVE_CANVAS_READY_MARK,
  LIVE_VITALS_SAMPLE_RATE,
  listenToWebVitals,
  reportCanvasReady,
  setLiveVitalsIdentity,
  setLiveVitalsToken,
} from './reporter';
export type { LiveNavigationKind, LiveVital, LiveVitalsBatch } from './types';
export { useLiveCanvasReady } from './useLiveCanvasReady';
