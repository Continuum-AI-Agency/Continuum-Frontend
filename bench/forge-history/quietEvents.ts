/**
 * The History tab's events long-poll (history/events.ts) against a forge where nothing else moves:
 * the first ask gets a cursor, every later one is held until the panel closes. It is the panel's
 * background, not an operation's step, so it is neither logged nor counted as busy; `held` counts
 * the asks still open, which closing the panel must bring to zero.
 */
export function quietEvents() {
  const events = { held: 0 };
  const answer = (href: string, signal: AbortSignal | null | undefined) => {
    if (!new URL(href, 'http://localhost').searchParams.has('since')) {
      return Promise.resolve(Response.json({ events: [], next: 'driver.0' }));
    }
    events.held += 1;
    return new Promise<Response>((_, reject) => {
      const closed = () => {
        events.held -= 1;
        reject(new DOMException('The panel closed', 'AbortError'));
      };
      if (signal?.aborted) closed();
      else signal?.addEventListener('abort', closed, { once: true });
    });
  };
  return { events, answer };
}
