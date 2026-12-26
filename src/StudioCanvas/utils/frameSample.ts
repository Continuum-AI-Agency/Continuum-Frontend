// Cursor projection and decoder seeks only need the last sample before each paint.
// Use flush on pointer release so the chosen time is committed even in a background tab.
export function frameSample<T>(consume: (value: T) => void) {
  let frame: number | undefined;
  let latest: T;
  function cancel() {
    if (frame === undefined) return;
    cancelAnimationFrame(frame);
    frame = undefined;
  }
  function flush() {
    if (frame === undefined) return;
    cancel();
    consume(latest);
  }
  function push(value: T) {
    latest = value;
    frame ??= requestAnimationFrame(() => {
      frame = undefined;
      consume(latest);
    });
  }
  return { push, cancel, flush };
}
