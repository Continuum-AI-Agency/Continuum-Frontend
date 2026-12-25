// How the rest of Live reaches Ejecutar without holding it: the chat card's "Mandar a Ejecutar"
// fires a window event the Live shell listens for (as the organic calendar opens the inbox), and
// the chosen view (agency or client) is a per-viewer convenience kept in localStorage. The view is
// chosen in the profile menu ("Vista", under "Plan y créditos"); Live hears the change by window
// event (and by the storage event from another tab).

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

export const LIVE_AUDIENCE_EVENT = 'live:execute-audience';

export function writeAudience(audience: Audience): void {
  try {
    window.localStorage.setItem(AUDIENCE_KEY, audience);
  } catch {
    // A private window keeps the choice for this visit only.
  }
  window.dispatchEvent(new CustomEvent<Audience>(LIVE_AUDIENCE_EVENT, { detail: audience }));
}

/** Calls back with the view whenever it changes, here or in another tab; returns the unsubscribe. */
export function subscribeAudience(onChange: (audience: Audience) => void): () => void {
  const here = (event: Event) => {
    onChange((event as CustomEvent<Audience>).detail === 'client' ? 'client' : 'agency');
  };
  const elsewhere = (event: StorageEvent) => {
    if (event.key === AUDIENCE_KEY) onChange(event.newValue === 'client' ? 'client' : 'agency');
  };
  window.addEventListener(LIVE_AUDIENCE_EVENT, here);
  window.addEventListener('storage', elsewhere);
  return () => {
    window.removeEventListener(LIVE_AUDIENCE_EVENT, here);
    window.removeEventListener('storage', elsewhere);
  };
}
