// Continuum Live — "Revisión antes de lanzar" (lane Q, F16): the checklist that runs before a
// campaign or a post is approved. Mounted by the executable form's confirm step and the action
// inbox's approve button; reds block them until fixed or an exception note is left.
export { prelaunchApi, usePrelaunchReview } from './api';
export {
  PrelaunchChecklist,
  type PrelaunchChecklistProps,
  type PrelaunchChecklistState,
} from './PrelaunchChecklist';
export { prelaunchTargetFromForm } from './target';
