'use client';

// The canvas calls this with the modules it read (undefined while the read is in flight). On the
// first render that has modules it notes which frames are on screen; once none of those is
// `pending`, it records `live-canvas-ready` after the next paint. Once per Live visit.
//
// Every later canvas the visit opens (a saved tab, back to Now, back from another Live tab) is a
// switch: timed from the moment it became the canvas asked for until the frames on screen have
// their answers, and recorded as `live-tab-switch-ready` (the 6 s rule, 2026-12-20). `view` says
// which canvas is asked for (`target`) and which one the data on screen belongs to (`shown`), so a
// switch is not judged on the previous canvas's modules.

import { useEffect, useLayoutEffect, useRef } from 'react';
import {
  canvasSettled,
  type FrameRect,
  type ReadinessModule,
  visibleModuleIds,
  watchedModuleIds,
} from './readiness';
import {
  canvasReadyPending,
  ensureLiveVisit,
  noteCanvasShown,
  releaseCanvasShown,
  reportCanvasReady,
  reportTabSwitchReady,
  tabSwitchPending,
} from './reporter';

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

export type LiveCanvasView = {
  /** The canvas asked for: `now` or a saved canvas's id. */
  target: string;
  /** The canvas the modules on screen belong to; undefined while nothing is read. */
  shown: string | undefined;
};

export function useLiveCanvasReady(
  modules: readonly ReadinessModule[] | undefined,
  view?: LiveCanvasView,
): void {
  const watched = useRef<{ open: number; ids: Set<string> } | null>(null);
  const open = useRef(0);
  const target = view?.target ?? 'now';
  const shown = view ? view.shown : target;

  // The visit opens when the canvas mounts, not when its read lands: a soft visit counts from
  // here. A layout effect, so a switch is timed from the commit that asked for it.
  useLayoutEffect(() => {
    ensureLiveVisit();
    open.current = noteCanvasShown(target);
    return () => releaseCanvasShown(target);
  }, [target]);

  useEffect(() => {
    if (!modules || shown !== target) return;
    const first = canvasReadyPending();
    if (!first && !tabSwitchPending()) return;
    if (watched.current?.open !== open.current)
      watched.current = {
        open: open.current,
        ids: watchedModuleIds(
          visibleModuleIds(framesOnScreen(), {
            width: window.innerWidth,
            height: window.innerHeight,
          }),
          modules,
        ),
      };
    if (!canvasSettled(watched.current.ids, modules)) return;
    const count = modules.length;
    const asked = open.current;
    afterPaint(() => {
      // A switch that came in before this paint is its own open; this one is not it.
      if (asked !== open.current) return;
      if (first) reportCanvasReady(count);
      else reportTabSwitchReady();
    });
  }, [modules, shown, target]);
}
