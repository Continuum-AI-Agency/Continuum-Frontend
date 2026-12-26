import { describe, expect, it } from 'bun:test';
import {
  type CanvasLeaseMessage,
  type CanvasLeaseScheduler,
  type CanvasLeaseTransport,
  CanvasWriterLease,
  parseLeaseMessage,
} from './canvasWriterLease';

// Windows share one bus. Delivery is asynchronous like a real BroadcastChannel, and a
// window never hears its own posts.
function createBus() {
  const windows = new Set<(message: CanvasLeaseMessage) => void>();
  const log: CanvasLeaseMessage[] = [];
  const transport = (): CanvasLeaseTransport => {
    let own: ((message: CanvasLeaseMessage) => void) | null = null;
    return {
      post: (message) => {
        log.push(message);
        for (const deliver of windows) {
          if (deliver !== own) queueMicrotask(() => deliver(message));
        }
      },
      subscribe: (listener) => {
        own = listener;
        windows.add(listener);
        return () => windows.delete(listener);
      },
    };
  };
  return { transport, log };
}

function createClock(): CanvasLeaseScheduler & { advance(ms: number): void } {
  let now = 0;
  let nextId = 1;
  const timers = new Map<number, { at: number; fn: () => void; every: number | null }>();
  return {
    now: () => now,
    setTimeout: (fn, ms) => {
      const id = nextId++;
      timers.set(id, { at: now + ms, fn, every: null });
      return id;
    },
    clearTimeout: (id) => timers.delete(id as number),
    setInterval: (fn, ms) => {
      const id = nextId++;
      timers.set(id, { at: now + ms, fn, every: ms });
      return id;
    },
    clearInterval: (id) => timers.delete(id as number),
    advance(ms) {
      const end = now + ms;
      for (;;) {
        const due = [...timers.entries()]
          .filter(([, timer]) => timer.at <= end)
          .sort((a, b) => a[1].at - b[1].at)[0];
        if (!due) break;
        const [id, timer] = due;
        now = timer.at;
        if (timer.every) timer.at += timer.every;
        else timers.delete(id);
        timer.fn();
      }
      now = end;
    },
  };
}

const settle = async () => {
  for (let index = 0; index < 10; index += 1) await Promise.resolve();
};

function openWindow(
  id: string,
  bus: ReturnType<typeof createBus>,
  clock: ReturnType<typeof createClock>,
  flush: () => Promise<boolean> = async () => true,
) {
  const lease = new CanvasWriterLease({
    id,
    transport: bus.transport(),
    flush,
    scheduler: clock,
    initialRoomId: 'room-a',
  });
  lease.start();
  return lease;
}

describe('CanvasWriterLease', () => {
  it('becomes the writer when nobody answers its claim', async () => {
    const bus = createBus();
    const clock = createClock();
    const main = openWindow('a-main', bus, clock);

    main.claim();
    expect(main.getSnapshot().status).toBe('claiming');
    clock.advance(300);
    await settle();

    expect(main.getSnapshot()).toMatchObject({ status: 'writer', holderId: 'a-main' });
  });

  it('is the writer at once without a channel', () => {
    const lease = new CanvasWriterLease({ id: 'solo', transport: null, flush: async () => true });
    lease.claim();
    expect(lease.getSnapshot().status).toBe('writer');
  });

  it('hands over only after the holder has saved', async () => {
    const bus = createBus();
    const clock = createClock();
    let finishSave: (saved: boolean) => void = () => {};
    const main = openWindow(
      'a-main',
      bus,
      clock,
      () =>
        new Promise<boolean>((resolve) => {
          finishSave = resolve;
        }),
    );
    main.claim();
    clock.advance(300);
    await settle();

    const popup = openWindow('b-popup', bus, clock);
    popup.claim();
    await settle();
    expect(main.getSnapshot().status).toBe('yielding');

    // The save outlives the claim timeout; the ack keeps the popup waiting, not writing.
    clock.advance(5_000);
    await settle();
    expect(popup.getSnapshot().status).toBe('claiming');

    finishSave(true);
    await settle();
    expect(main.getSnapshot()).toMatchObject({ status: 'yielded', holderId: 'b-popup' });
    expect(popup.getSnapshot()).toMatchObject({ status: 'writer', roomId: 'room-a' });
  });

  it('refuses the handover when the save fails and keeps writing', async () => {
    const bus = createBus();
    const clock = createClock();
    const main = openWindow('a-main', bus, clock, async () => false);
    main.claim();
    clock.advance(300);
    await settle();

    const popup = openWindow('b-popup', bus, clock);
    popup.claim();
    await settle();

    expect(main.getSnapshot().status).toBe('writer');
    expect(popup.getSnapshot()).toMatchObject({
      status: 'denied',
      deniedReason: 'unsaved',
      holderId: 'a-main',
    });
  });

  it('treats a throwing save as unsaved', async () => {
    const bus = createBus();
    const clock = createClock();
    const main = openWindow('a-main', bus, clock, async () => {
      throw new Error('network');
    });
    main.claim();
    clock.advance(300);
    await settle();
    const popup = openWindow('b-popup', bus, clock);
    popup.claim();
    await settle();
    expect(main.getSnapshot().status).toBe('writer');
    expect(popup.getSnapshot().status).toBe('denied');
  });

  it('times out a handover the holder never finishes', async () => {
    const bus = createBus();
    const clock = createClock();
    const main = openWindow('a-main', bus, clock, () => new Promise<boolean>(() => {}));
    main.claim();
    clock.advance(300);
    await settle();
    const popup = openWindow('b-popup', bus, clock);
    popup.claim();
    await settle();
    clock.advance(15_000);
    await settle();
    expect(popup.getSnapshot()).toMatchObject({ status: 'denied', deniedReason: 'timeout' });
  });

  it('hands the canvas back to the opener when the popped-out window closes', async () => {
    const bus = createBus();
    const clock = createClock();
    const main = openWindow('a-main', bus, clock);
    main.claim();
    clock.advance(300);
    await settle();
    const popup = openWindow('b-popup', bus, clock);
    popup.claim();
    await settle();
    expect(popup.getSnapshot().status).toBe('writer');

    popup.dispose();
    await settle();
    clock.advance(300);
    await settle();
    expect(main.getSnapshot()).toMatchObject({ status: 'writer', holderId: 'a-main' });
  });

  it('takes the canvas back from a holder that vanished without a goodbye', async () => {
    const bus = createBus();
    const clock = createClock();
    const main = openWindow('a-main', bus, clock);
    main.claim();
    clock.advance(300);
    await settle();
    const popupBus = bus.transport();
    const popup = new CanvasWriterLease({
      id: 'b-popup',
      transport: popupBus,
      flush: async () => true,
      scheduler: clock,
    });
    popup.start();
    popup.claim();
    await settle();
    expect(main.getSnapshot().status).toBe('yielded');

    // Simulate a crash: the popup stops heartbeating and never says goodbye.
    (popup as unknown as { stopHeartbeat(): void }).stopHeartbeat();
    (popup as unknown as { disposed: boolean }).disposed = true;
    clock.advance(10_000);
    await settle();
    clock.advance(300);
    await settle();
    expect(main.getSnapshot().status).toBe('writer');
  });

  it('a third window waiting on the holder does not steal it back on release', async () => {
    const bus = createBus();
    const clock = createClock();
    const main = openWindow('a-main', bus, clock);
    main.claim();
    clock.advance(300);
    await settle();
    const popup = openWindow('b-popup', bus, clock);
    popup.claim();
    await settle();
    const other = openWindow('c-other', bus, clock);
    clock.advance(2_000);
    await settle();
    expect(other.getSnapshot()).toMatchObject({ status: 'idle', holderId: 'b-popup' });

    popup.dispose();
    await settle();
    clock.advance(300);
    await settle();
    expect(main.getSnapshot().status).toBe('writer');
    expect(other.getSnapshot().status).toBe('idle');
  });

  it('resolves two simultaneous claims into one writer', async () => {
    const bus = createBus();
    const clock = createClock();
    const first = openWindow('a-first', bus, clock);
    const second = openWindow('b-second', bus, clock);
    first.claim();
    second.claim();
    await settle();
    clock.advance(300);
    await settle();
    const writers = [first, second].filter((lease) => lease.getSnapshot().status === 'writer');
    expect(writers).toHaveLength(1);
    expect(writers[0]?.id).toBe('a-first');
  });

  it('carries room changes from the holder to every window', async () => {
    const bus = createBus();
    const clock = createClock();
    const main = openWindow('a-main', bus, clock);
    main.claim();
    clock.advance(300);
    await settle();
    const other = openWindow('b-other', bus, clock);
    clock.advance(2_000);
    await settle();

    main.setRoom('room-b');
    await settle();
    expect(other.getSnapshot().roomId).toBe('room-b');
  });

  it('a holder that releases without hand-back leaves the opener idle', async () => {
    const bus = createBus();
    const clock = createClock();
    const main = openWindow('a-main', bus, clock);
    main.claim();
    clock.advance(300);
    await settle();
    main.release();
    await settle();
    expect(main.getSnapshot()).toMatchObject({ status: 'idle', holderId: null });
    expect(bus.log.at(-1)).toMatchObject({ type: 'released', returnTo: null });
  });
});

describe('requestHolderFlush', () => {
  it('saves the canvas in the window that holds it', async () => {
    const bus = createBus();
    const clock = createClock();
    let saves = 0;
    const popup = openWindow('b-popup', bus, clock, async () => {
      saves += 1;
      return true;
    });
    popup.claim();
    clock.advance(300);
    await settle();
    const main = openWindow('a-main', bus, clock);
    clock.advance(2_000);
    await settle();
    expect(main.getSnapshot().holderId).toBe('b-popup');

    const saved = main.requestHolderFlush();
    await settle();
    expect(await saved).toBe(true);
    expect(saves).toBe(1);
  });

  it('reports a failed remote save as unsaved', async () => {
    const bus = createBus();
    const clock = createClock();
    const popup = openWindow('b-popup', bus, clock, async () => false);
    popup.claim();
    clock.advance(300);
    await settle();
    const main = openWindow('a-main', bus, clock);
    clock.advance(2_000);
    await settle();
    const failed = main.requestHolderFlush();
    await settle();
    expect(await failed).toBe(false);
  });

  it('reports a holder that never answers as unsaved', async () => {
    const bus = createBus();
    const clock = createClock();
    const popup = openWindow('b-popup', bus, clock);
    popup.claim();
    clock.advance(300);
    await settle();
    const main = openWindow('a-main', bus, clock);
    clock.advance(2_000);
    await settle();
    // The holder hangs: its window stops answering without saying goodbye.
    (popup as unknown as { disposed: boolean }).disposed = true;
    const unanswered = main.requestHolderFlush(1_000);
    await settle();
    clock.advance(1_000);
    expect(await unanswered).toBe(false);
  });

  it('is a no-op with nobody holding the canvas', async () => {
    const lease = new CanvasWriterLease({ id: 'solo', transport: null, flush: async () => false });
    expect(await lease.requestHolderFlush()).toBe(true);
  });
});

describe('parseLeaseMessage', () => {
  it('accepts well-formed messages', () => {
    expect(parseLeaseMessage({ type: 'claim', from: 'x' })).toEqual({ type: 'claim', from: 'x' });
    expect(
      parseLeaseMessage({ type: 'denied', from: 'x', to: 'y', reason: 'unsaved' }),
    ).not.toBeNull();
  });

  it('rejects anything else', () => {
    expect(parseLeaseMessage(null)).toBeNull();
    expect(parseLeaseMessage('claim')).toBeNull();
    expect(parseLeaseMessage({ type: 'claim' })).toBeNull();
    expect(parseLeaseMessage({ type: 'nuke', from: 'x' })).toBeNull();
    expect(parseLeaseMessage({ type: 'granted', from: 'x' })).toBeNull();
    expect(parseLeaseMessage({ type: 'room', from: 'x' })).toBeNull();
    expect(parseLeaseMessage({ type: 'denied', from: 'x', to: 'y', reason: 'meh' })).toBeNull();
    expect(parseLeaseMessage({ type: 'flush', from: 'x', to: 'y' })).toBeNull();
    expect(parseLeaseMessage({ type: 'flushed', from: 'x', to: 'y', nonce: 'n' })).toBeNull();
  });
});
