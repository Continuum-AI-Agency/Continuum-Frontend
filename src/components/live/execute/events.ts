// How the rest of Live reaches Ejecutar without holding it: the chat card's "Mandar a Ejecutar"
// fires a window event the Live shell listens for (as the organic calendar opens the inbox).
// Ejecutar has one view for every role (owner decision 2026-12-30): there is no view to choose.

export const LIVE_OPEN_EXECUTE_EVENT = 'live:open-execute';

export type OpenExecuteDetail = { executionId: string | null };

export function openExecute(executionId: string | null = null): void {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(
    new CustomEvent<OpenExecuteDetail>(LIVE_OPEN_EXECUTE_EVENT, { detail: { executionId } }),
  );
}
