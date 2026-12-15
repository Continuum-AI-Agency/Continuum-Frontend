import type { WrappedCanvas } from 'mediabunny';
import { throwIfAborted } from './appendRange';

// The base track supplies times as it renders. Keep one frame of lookahead so a
// gap holds the previous frame, just like getCanvas(), even for variable frame rates.
export function createOverlayReader(
  open: (start: number) => AsyncGenerator<WrappedCanvas, void>,
  signal?: AbortSignal,
) {
  let frames: AsyncGenerator<WrappedCanvas, void> | undefined;
  let current: WrappedCanvas | null = null;
  let next: WrappedCanvas | void;

  async function close() {
    const active = frames;
    frames = undefined;
    current = null;
    next = undefined;
    await active?.return();
  }

  async function frameAt(time: number) {
    throwIfAborted(signal);
    if (current && time + 1e-10 < current.timestamp) await close();
    if (!frames) {
      frames = open(time);
      next = (await frames.next()).value;
    }
    while (next && next.timestamp <= time + 1e-10) {
      throwIfAborted(signal);
      current = next;
      next = (await frames.next()).value;
    }
    throwIfAborted(signal);
    return current;
  }

  return {
    frameAt,
    close,
    get active() {
      return !!frames;
    },
  };
}
