// When is the Live canvas "ready"? When every module visible on the first painted canvas holds
// data or a final state: its envelope is anything but `pending` (ready, empty, missing,
// unavailable, error are all final), or it left the canvas. Modules below the fold do not hold
// the mark back. Pure: the hook passes the frames' rectangles and the modules it read.

export type ReadinessModule = { id: string; envelope: { status: string } };

export type FrameRect = { id: string; top: number; left: number; bottom: number; right: number };

/** The module ids whose frame intersects the viewport. */
export function visibleModuleIds(
  frames: readonly FrameRect[],
  viewport: { width: number; height: number },
): string[] {
  return frames
    .filter(
      (frame) =>
        frame.bottom > 0 &&
        frame.right > 0 &&
        frame.top < viewport.height &&
        frame.left < viewport.width &&
        frame.bottom > frame.top &&
        frame.right > frame.left,
    )
    .map((frame) => frame.id);
}

/**
 * The ids the mark waits on: the frames visible on first paint, or every module when no frame
 * was measurable yet (the grid had not laid out), so the mark is never early.
 */
export function watchedModuleIds(
  visible: readonly string[],
  modules: readonly ReadinessModule[],
): Set<string> {
  return new Set(visible.length > 0 ? visible : modules.map((module) => module.id));
}

export function canvasSettled(
  watched: ReadonlySet<string>,
  modules: readonly ReadinessModule[],
): boolean {
  for (const module of modules) {
    if (watched.has(module.id) && module.envelope.status === 'pending') return false;
  }
  return true;
}
