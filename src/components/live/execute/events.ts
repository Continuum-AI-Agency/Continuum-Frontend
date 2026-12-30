// How the rest of Live reaches Ejecutar without holding it: the chat card's "Mandar a Ejecutar"
// fires a window event the Live shell listens for (as the organic calendar opens the inbox). Which
// view Ejecutar draws (agency or client) is the reader's role, not a choice kept in the browser:
// src/lib/live/clientView.ts.

export const LIVE_OPEN_EXECUTE_EVENT = 'live:open-execute';

export type OpenExecuteDetail = { executionId: string | null };

export function openExecute(executionId: string | null = null): void {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(
    new CustomEvent<OpenExecuteDetail>(LIVE_OPEN_EXECUTE_EVENT, { detail: { executionId } }),
  );
}
