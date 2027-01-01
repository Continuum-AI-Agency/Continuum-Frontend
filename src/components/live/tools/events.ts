// Escucha has no page: it is a sheet of Live's header. The left menu, the ⌘K palette and the
// «Herramientas» group of Live's tab index ask for it with a window event; Live's header answers
// by opening the sheet and marking the event handled. With no Live header on screen the asker goes
// to Live with `?sheet=listening`, and the header opens the sheet once it mounts, then drops the
// param.

export const LIVE_OPEN_SHEET_EVENT = 'live:open-sheet';
export const LIVE_SHEET_PARAM = 'sheet';

/** The Live header sheets a link may ask for. */
export type LiveSheetRequest = 'listening';

const REQUESTS: readonly LiveSheetRequest[] = ['listening'];

export function liveSheetHref(sheet: LiveSheetRequest): string {
  return `/dashboard?${LIVE_SHEET_PARAM}=${sheet}`;
}

/**
 * Asks a mounted Live header to open `sheet`. True when one did; false when none is on screen and
 * the caller should go to `liveSheetHref(sheet)` instead.
 */
export function requestLiveSheet(sheet: LiveSheetRequest): boolean {
  const event = new CustomEvent<LiveSheetRequest>(LIVE_OPEN_SHEET_EVENT, {
    detail: sheet,
    cancelable: true,
  });
  return !window.dispatchEvent(event);
}

/** `?sheet=` as a sheet request, or null. */
export function liveSheetParam(raw: string | null): LiveSheetRequest | null {
  return REQUESTS.find((sheet) => sheet === raw) ?? null;
}

/**
 * For Live's header: opens what is asked for, now (the event) or on arrival (the param, dropped
 * from the address once read). Returns the cleanup.
 */
export function listenForLiveSheets(open: (sheet: LiveSheetRequest) => void): () => void {
  const onRequest = (event: Event) => {
    const sheet = liveSheetParam((event as CustomEvent<unknown>).detail as string | null);
    if (!sheet) return;
    event.preventDefault();
    open(sheet);
  };
  window.addEventListener(LIVE_OPEN_SHEET_EVENT, onRequest);
  const url = new URL(window.location.href);
  const arrived = liveSheetParam(url.searchParams.get(LIVE_SHEET_PARAM));
  if (arrived) {
    url.searchParams.delete(LIVE_SHEET_PARAM);
    window.history.replaceState(
      window.history.state,
      '',
      `${url.pathname}${url.search}${url.hash}`,
    );
    open(arrived);
  }
  return () => window.removeEventListener(LIVE_OPEN_SHEET_EVENT, onRequest);
}
