// Continuum Live V2 — lane X: the knowledge map (F32). Mount <KnowledgeMap brandId> where the shell
// shows context (the integrator's diff), and `useKnowledgeHighlight(module.id)` in LiveModuleFrame
// so the modules an edit recomputed light up.
export {
  knowledgeApi,
  knowledgeQueryKeys,
  useConfirmKnowledge,
  useEditKnowledge,
  useKnowledgeMap,
} from './api';
export { CONTEXT_SUGGESTION_CASE_LABEL, knowledgeCopy, knowledgeLocaleOf } from './copy';
export { ExpiringFactPrompt } from './ExpiringFactPrompt';
export {
  announceRecomputed,
  type KnowledgeRecomputedDetail,
  LIVE_KNOWLEDGE_RECOMPUTED_EVENT,
  useKnowledgeHighlight,
} from './highlight';
export { KnowledgeMap } from './KnowledgeMap';
