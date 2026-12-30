/**
 * WI-678: what the onboarding page shows, read from inside the page.
 *
 * Playwright serialises `installObserver` into the browser, so it may not use anything outside its
 * own body. It reports facts only; Continuum-Backend/scripts/wi678/journey.ts decides what counts.
 */

export interface ObserverConfig {
  /**
   * What the page tells the customer about their brand: in a field they can correct, found by its
   * visible label, or in a sentence they are asked about, found by `statement`.
   */
  information: { field: string; label: string; statement?: string }[];
  posts: { post: string; image: string }[];
}

export interface ObserverHost {
  /** Set by the driver before any page script runs. */
  __wi678Emit?: (line: string) => void;
  __wi678FlushFrames?: () => void;
}

export function installObserver(config: ObserverConfig): void {
  // Init scripts also run in embedded frames (checkout, maps), which are not the product's page.
  if (window.parent !== window) return;
  const host = window as unknown as Window & ObserverHost;
  const now = () => performance.timeOrigin + performance.now();
  const at = (timeStamp: number) => performance.timeOrigin + timeStamp;
  const emit = (entry: Record<string, unknown>) => host.__wi678Emit?.(JSON.stringify(entry));

  const once = new Set<string>();
  const milestone = (name: string, atMs: number) => {
    if (once.has(name)) return;
    once.add(name);
    emit({ type: 'milestone', name, atMs });
  };

  // Rendered and not hidden or still fading in from nothing.
  const shown = (element: Element): boolean =>
    element.checkVisibility?.({ opacityProperty: true, visibilityProperty: true }) ?? true;

  // A post comes out of the horizon behind a mask. Until that is gone it is not all there.
  const revealed = (element: Element): boolean =>
    (element.closest('[data-reveal]')?.getAttribute('data-reveal') ?? 'whole') === 'whole';

  const controlOf = (label: string) => {
    const element = [...document.querySelectorAll('label')].find(
      (candidate) => candidate.textContent?.trim() === label,
    );
    const control = element && document.getElementById(element.htmlFor);
    return control?.matches('input, textarea') ? (control as HTMLTextAreaElement) : null;
  };

  const lastText = new Map<string, string>();
  const scan = () => {
    for (const { field, label, statement } of config.information) {
      // What the customer wrote themselves is not something we told them.
      if (once.has(`edited:${field}`)) continue;
      const control = controlOf(label);
      const sentence = statement ? document.querySelector(statement) : null;
      const inField = control !== null && shown(control);
      if (!inField && !(sentence && shown(sentence))) continue;
      const value = (inField ? control.value : (sentence?.textContent ?? '')).trim();
      if (!value || lastText.get(field) === value) continue;
      lastText.set(field, value);
      // A sentence can be acted on when a yes or a correction is offered with it.
      const actionable = inField
        ? !control.disabled && !control.readOnly
        : Boolean(sentence?.closest('section')?.querySelector('button:not([disabled])'));
      emit({ type: 'information', atMs: now(), field, text: value, actionable });
    }
    for (const { post, image } of config.posts) {
      if (once.has(`post:${post}`)) continue;
      const element = document.querySelector<HTMLImageElement>(image);
      // naturalWidth stays 0 until real pixels arrive, so a broken or loading image never counts.
      if (!element?.complete || element.naturalWidth === 0 || !shown(element)) continue;
      if (!revealed(element)) continue;
      once.add(`post:${post}`);
      emit({
        type: 'post_visible',
        atMs: now(),
        post,
        width: element.naturalWidth,
        height: element.naturalHeight,
      });
    }
    for (const element of document.querySelectorAll('[role="alert"]')) {
      const value = element.textContent?.trim() ?? '';
      if (!value || once.has(`alert:${value}`) || !shown(element)) continue;
      once.add(`alert:${value}`);
      emit({ type: 'error', atMs: now(), source: 'alert', detail: value.slice(0, 300) });
    }
  };

  let scheduled = false;
  const scheduleScan = () => {
    if (scheduled) return;
    scheduled = true;
    requestAnimationFrame(() => {
      scheduled = false;
      scan();
    });
  };

  // The first change after a submit is the acknowledgement; it is timed at the next frame.
  // Inline styles are left out: ambient animation rewrites them whether or not anyone clicked.
  let awaitingAcknowledgement = false;
  const onMutation = (records: MutationRecord[]) => {
    const answered = records.some((record) => record.attributeName !== 'style');
    if (awaitingAcknowledgement && answered) {
      awaitingAcknowledgement = false;
      requestAnimationFrame(() => milestone('input_acknowledged', now()));
    }
    scheduleScan();
  };
  const mutations = new MutationObserver(onMutation);
  mutations.observe(document, {
    subtree: true,
    childList: true,
    characterData: true,
    attributes: true,
  });
  // Image loads and fades change what is visible without changing the document.
  document.addEventListener('load', scheduleScan, true);
  document.addEventListener('transitionend', scheduleScan, true);
  document.addEventListener('animationend', scheduleScan, true);
  setInterval(scheduleScan, 100);

  const started = (event: Event) => {
    milestone('input_started', at(event.timeStamp));
    for (const { field, label } of config.information)
      if (event.target && event.target === controlOf(label)) once.add(`edited:${field}`);
  };
  document.addEventListener('input', started, true);
  document.addEventListener('change', started, true);
  document.addEventListener(
    'submit',
    (event) => {
      if (once.has('input_submitted')) return;
      milestone('input_submitted', at(event.timeStamp));
      // Changes made before the submit are still queued; they do not answer it.
      if (mutations.takeRecords().length > 0) scheduleScan();
      awaitingAcknowledgement = true;
    },
    true,
  );

  try {
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries() as (PerformanceEntry & { interactionId?: number })[])
        if (entry.interactionId)
          emit({
            type: 'interaction',
            atMs: at(entry.startTime),
            name: entry.name,
            durationMs: entry.duration,
          });
    }).observe({ type: 'event', buffered: true, durationThreshold: 16 } as PerformanceObserverInit);
  } catch {
    // No Event Timing here: no interaction is reported, and the runner refuses the run for it.
  }

  let frames = 0;
  let over50Ms = 0;
  let worstMs = 0;
  let previous: number | null = null;
  const frame = (time: number) => {
    if (previous !== null && document.visibilityState === 'visible') {
      const gap = time - previous;
      frames += 1;
      if (gap > 50) over50Ms += 1;
      worstMs = Math.max(worstMs, gap);
    }
    previous = document.visibilityState === 'visible' ? time : null;
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
  host.__wi678FlushFrames = () => {
    if (frames === 0) return;
    emit({ type: 'frames', atMs: now(), frames, over50Ms, worstMs });
    frames = 0;
    over50Ms = 0;
    worstMs = 0;
  };
  setInterval(() => host.__wi678FlushFrames?.(), 1_000);
}

export interface PostsConfig {
  list: string;
  labels: string[];
  /** What the page says under a post that may still appear. */
  working: string[];
}

/** How each promised post stands on the page now. Runs in the browser, like the observer. */
export function readPosts({ list, labels, working }: PostsConfig) {
  const items = [...document.querySelectorAll(`${list} > li`)];
  return labels.map((label) => {
    // The name comes first in its line; a favorite says so after it.
    const item = items.find(
      (candidate) => candidate.querySelector('p')?.firstChild?.textContent === label,
    );
    const image = item?.querySelector('img');
    const visible =
      image?.checkVisibility?.({ opacityProperty: true, visibilityProperty: true }) ?? true;
    const reveal = image?.closest('[data-reveal]')?.getAttribute('data-reveal') ?? 'whole';
    if (image?.complete && image.naturalWidth > 0 && visible && reveal === 'whole')
      return { label, state: 'shown' as const, detail: '' };
    const detail = item?.querySelectorAll('p')[1]?.textContent ?? '';
    const state = !item || working.includes(detail) ? ('working' as const) : ('failed' as const);
    return { label, state, detail };
  });
}
