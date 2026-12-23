// The Live canvas backdrop each person picks (header "⋯" menu): a per-browser UI preference, so it
// lives in localStorage, never on the server. The header menu writes it and the canvas reads it
// from different branches of the page, so both go through this one tiny store; a choice applies the moment it
// is made. Storage can be missing or throw (private mode, hardened browsers): reads fall back to
// the default and a choice that could not be saved still holds for the session.

import { useSyncExternalStore } from 'react';
import { z } from 'zod';

export const LIVE_BACKDROPS = ['plain', 'dots', 'grain', 'stars'] as const;
export type LiveBackdrop = (typeof LIVE_BACKDROPS)[number];
export const DEFAULT_LIVE_BACKDROP: LiveBackdrop = 'dots';
export const LIVE_BACKDROP_STORAGE_KEY = 'continuum:live-backdrop';

const liveBackdropSchema = z.enum(LIVE_BACKDROPS);

const listeners = new Set<() => void>();
/** Held only when the storage refused a write, so the choice still applies this session. */
let unsavedChoice: LiveBackdrop | null = null;

export function readLiveBackdrop(): LiveBackdrop {
  if (unsavedChoice) return unsavedChoice;
  try {
    const parsed = liveBackdropSchema.safeParse(
      window.localStorage.getItem(LIVE_BACKDROP_STORAGE_KEY),
    );
    return parsed.success ? parsed.data : DEFAULT_LIVE_BACKDROP;
  } catch {
    return DEFAULT_LIVE_BACKDROP;
  }
}

export function chooseLiveBackdrop(next: LiveBackdrop): void {
  try {
    window.localStorage.setItem(LIVE_BACKDROP_STORAGE_KEY, next);
    unsavedChoice = null;
  } catch {
    unsavedChoice = next;
  }
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  // Another tab choosing a backdrop repaints this one too.
  const onStorage = (event: StorageEvent) => {
    if (event.key === LIVE_BACKDROP_STORAGE_KEY) listener();
  };
  window.addEventListener('storage', onStorage);
  return () => {
    listeners.delete(listener);
    window.removeEventListener('storage', onStorage);
  };
}

/** The chosen backdrop; the server (and hydration) sees the default, the boot script covers paint. */
export function useLiveBackdrop(): LiveBackdrop {
  return useSyncExternalStore(subscribe, readLiveBackdrop, () => DEFAULT_LIVE_BACKDROP);
}

/** The attribute the canvas layer carries; frame.ts keys each backdrop's classes on it. */
export const LIVE_BACKDROP_ATTRIBUTE = 'data-live-backdrop';

/**
 * Runs while the HTML is parsed, before first paint: it stamps the stored choice on the layer just
 * above it, so a person who picked "Estrellas" never sees the default dots flash first.
 */
export const LIVE_BACKDROP_BOOT_SCRIPT = `(function(){try{var s=document.currentScript,l=s&&s.previousElementSibling,v=localStorage.getItem(${JSON.stringify(LIVE_BACKDROP_STORAGE_KEY)});if(l&&${JSON.stringify(LIVE_BACKDROPS)}.indexOf(v)>=0)l.setAttribute(${JSON.stringify(LIVE_BACKDROP_ATTRIBUTE)},v)}catch(e){}})();`;
