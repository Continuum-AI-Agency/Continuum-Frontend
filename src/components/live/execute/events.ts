// How the rest of Live reaches Ejecutar without holding it: the chat card's "Mandar a Ejecutar"
// fires a window event the Live shell listens for (as the organic calendar opens the inbox), and
// the chosen view (agency or client) is a per-viewer convenience kept in localStorage.

import type { Audience } from './model';

export const LIVE_OPEN_EXECUTE_EVENT = 'live:open-execute';

export type OpenExecuteDetail = { executionId: string | null };

export function openExecute(executionId: string | null = null): void {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(
    new CustomEvent<OpenExecuteDetail>(LIVE_OPEN_EXECUTE_EVENT, { detail: { executionId } }),
  );
}

const AUDIENCE_KEY = 'continuum:live:execute:view';

export function readAudience(): Audience {
  try {
    return window.localStorage.getItem(AUDIENCE_KEY) === 'client' ? 'client' : 'agency';
  } catch {
    return 'agency';
  }
}

export function writeAudience(audience: Audience): void {
  try {
    window.localStorage.setItem(AUDIENCE_KEY, audience);
  } catch {
    // A private window keeps the choice for this visit only.
  }
}
