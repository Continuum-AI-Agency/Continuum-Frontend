'use client';

// The canvas calls this with the modules it read (undefined while the read is in flight). On the
// first render that has modules it notes which frames are on screen; once none of those is
// `pending`, it records `live-canvas-ready` after the next paint. Once per Live visit.

import { useEffect, useRef } from 'react';
import {
  canvasSettled,
  type FrameRect,
  type ReadinessModule,
  visibleModuleIds,
  watchedModuleIds,
} from './readiness';
import { canvasReadyPending, ensureLiveVisit, reportCanvasReady } from './reporter';

/** The selector LiveModuleFrame renders (`data-testid="live-module"` + `data-module-id`). */
const FRAME_SELECTOR = '[data-testid="live-module"][data-module-id]';

function framesOnScreen(): FrameRect[] {
  return Array.from(document.querySelectorAll<HTMLElement>(FRAME_SELECTOR)).map((element) => {
    const rect = element.getBoundingClientRect();
    return {
      id: element.dataset.moduleId ?? '',
      top: rect.top,
      left: rect.left,
      bottom: rect.bottom,
      right: rect.right,
    };
  });
}

/** Runs `fn` after the browser has painted the current frame. */
function afterPaint(fn: () => void): void {
  requestAnimationFrame(() => setTimeout(fn, 0));
}

export function useLiveCanvasReady(modules: readonly ReadinessModule[] | undefined): void {
  const watched = useRef<Set<string> | null>(null);

  // The visit opens when the canvas mounts, not when its read lands: a soft visit counts from here.
  useEffect(() => ensureLiveVisit(), []);

  useEffect(() => {
    if (!modules) return;
    if (!canvasReadyPending()) return;
    watched.current ??= watchedModuleIds(
      visibleModuleIds(framesOnScreen(), { width: window.innerWidth, height: window.innerHeight }),
      modules,
    );
    if (!canvasSettled(watched.current, modules)) return;
    const count = modules.length;
    afterPaint(() => reportCanvasReady(count));
  }, [modules]);
}
