// One writer per brand canvas across every window of this browser.
//
// The canvas autosaves its whole graph, so two live copies of one room (the Organic page
// and a popped-out window, or two tabs) would overwrite each other's edits. Every window
// that wants to show the canvas holds a lease over a BroadcastChannel; only the holder
// mounts the live canvas, the rest show a placeholder pointing at it.
//
// Handover is flush-first: a claim makes the holder save, and only a confirmed save is
// granted. A failed save is denied and the holder keeps writing, so a handover can never
// drop edits. The holder acknowledges a claim before its save starts, so a slow save
// cannot be mistaken for "nobody holds it" by the claimant's short timeout.

export type CanvasLeaseMessage =
  | { type: 'claim'; from: string }
  | { type: 'ack'; from: string; to: string }
  | { type: 'granted'; from: string; to: string; roomId: string | null }
  | { type: 'denied'; from: string; to: string; reason: CanvasLeaseDeniedReason }
  | { type: 'heartbeat'; from: string; roomId: string | null }
  | { type: 'released'; from: string; returnTo: string | null; roomId: string | null }
  | { type: 'room'; from: string; roomId: string }
  /** Save the live canvas for a window that does not hold it (its chat is about to act). */
  | { type: 'flush'; from: string; to: string; nonce: string }
  | { type: 'flushed'; from: string; to: string; nonce: string; ok: boolean };

export type CanvasLeaseDeniedReason = 'unsaved' | 'busy' | 'timeout';

export type CanvasLeaseStatus =
  /** Not showing the canvas and not asking to. */
  | 'idle'
  /** Asked for the lease; waiting for a holder to answer or for silence. */
  | 'claiming'
  /** This window mounts the live canvas. */
  | 'writer'
  /** Saving before handing the lease to a claimant. */
  | 'yielding'
  /** Another window holds the lease. */
  | 'yielded'
  /** The holder refused to hand over (its save failed or it was busy). */
  | 'denied';

export type CanvasLeaseSnapshot = {
  status: CanvasLeaseStatus;
  /** The window currently known to hold the lease (this one when writer). */
  holderId: string | null;
  roomId: string | null;
  deniedReason: CanvasLeaseDeniedReason | null;
};

export interface CanvasLeaseTransport {
  post(message: CanvasLeaseMessage): void;
  subscribe(listener: (message: CanvasLeaseMessage) => void): () => void;
}

export interface CanvasLeaseScheduler {
  setTimeout(fn: () => void, ms: number): unknown;
  clearTimeout(handle: unknown): void;
  setInterval(fn: () => void, ms: number): unknown;
  clearInterval(handle: unknown): void;
  now(): number;
}

export type CanvasLeaseOptions = {
  id: string;
  transport: CanvasLeaseTransport | null;
  /** Saves the live canvas; resolves true only when the save is confirmed. */
  flush: () => Promise<boolean>;
  initialRoomId?: string | null;
  scheduler?: CanvasLeaseScheduler;
  /** Silence after a claim that means nobody holds the lease. */
  claimTimeoutMs?: number;
  /** How long an acknowledged claim may wait for the holder's save. */
  handoverTimeoutMs?: number;
  heartbeatMs?: number;
  /** A holder silent this long is treated as gone. */
  staleMs?: number;
};

const defaultScheduler: CanvasLeaseScheduler = {
  setTimeout: (fn, ms) => globalThis.setTimeout(fn, ms),
  clearTimeout: (handle) => globalThis.clearTimeout(handle as ReturnType<typeof setTimeout>),
  setInterval: (fn, ms) => globalThis.setInterval(fn, ms),
  clearInterval: (handle) => globalThis.clearInterval(handle as ReturnType<typeof setInterval>),
  now: () => Date.now(),
};

export class CanvasWriterLease {
  readonly id: string;
  private readonly transport: CanvasLeaseTransport | null;
  private readonly flush: () => Promise<boolean>;
  private readonly scheduler: CanvasLeaseScheduler;
  private readonly claimTimeoutMs: number;
  private readonly handoverTimeoutMs: number;
  private readonly heartbeatMs: number;
  private readonly staleMs: number;

  private snapshot: CanvasLeaseSnapshot;
  private listeners = new Set<() => void>();
  private unsubscribe: (() => void) | null = null;
  private claimTimer: unknown = null;
  private heartbeatTimer: unknown = null;
  private staleTimer: unknown = null;
  private holderSeenAt = 0;
  /** The window this one handed the lease to; it is the one that may hand it back. */
  private yieldedTo: string | null = null;
  /** The window that handed the lease to this one. */
  private receivedFrom: string | null = null;
  private disposed = false;
  private flushSeq = 0;
  private pendingFlushes = new Map<string, (saved: boolean) => void>();

  constructor(options: CanvasLeaseOptions) {
    this.id = options.id;
    this.transport = options.transport;
    this.flush = options.flush;
    this.scheduler = options.scheduler ?? defaultScheduler;
    this.claimTimeoutMs = options.claimTimeoutMs ?? 300;
    this.handoverTimeoutMs = options.handoverTimeoutMs ?? 15_000;
    this.heartbeatMs = options.heartbeatMs ?? 2_000;
    this.staleMs = options.staleMs ?? 7_000;
    this.snapshot = {
      status: 'idle',
      holderId: null,
      roomId: options.initialRoomId ?? null,
      deniedReason: null,
    };
  }

  start(): void {
    if (this.unsubscribe || this.disposed || !this.transport) return;
    this.unsubscribe = this.transport.subscribe((message) => this.receive(message));
    this.staleTimer = this.scheduler.setInterval(() => this.checkStale(), this.heartbeatMs);
  }

  getSnapshot = (): CanvasLeaseSnapshot => this.snapshot;

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  /** Ask for the lease. Without a channel (one window, old browser) it is granted at once. */
  claim(): void {
    if (this.disposed) return;
    const { status } = this.snapshot;
    if (status === 'writer' || status === 'yielding' || status === 'claiming') return;
    if (!this.transport) {
      this.becomeWriter(null);
      return;
    }
    this.set({ status: 'claiming', deniedReason: null });
    this.post({ type: 'claim', from: this.id });
    this.armClaimTimer(this.claimTimeoutMs, () => this.becomeWriter(null));
  }

  /**
   * Give up the lease. `handBack` returns it to the window that handed it here (a popped-out
   * canvas closing hands the canvas back to the Organic page that opened it).
   */
  release(options: { handBack?: boolean } = {}): void {
    if (this.snapshot.status !== 'writer') {
      this.clearClaimTimer();
      if (this.snapshot.status === 'claiming' || this.snapshot.status === 'denied') {
        this.set({ status: 'idle', deniedReason: null });
      }
      return;
    }
    this.stopHeartbeat();
    this.post({
      type: 'released',
      from: this.id,
      returnTo: options.handBack ? this.receivedFrom : null,
      roomId: this.snapshot.roomId,
    });
    this.receivedFrom = null;
    this.set({ status: 'idle', holderId: null });
  }

  /** The holder moved to another room; every window follows. */
  setRoom(roomId: string): void {
    if (this.snapshot.roomId === roomId) return;
    this.set({ roomId });
    if (this.snapshot.status === 'writer') this.post({ type: 'room', from: this.id, roomId });
  }

  /**
   * Saves the canvas wherever it lives. In the holder that is a local save; elsewhere the
   * holder is asked over the channel, and silence or a lost lease reads as "not saved".
   */
  requestHolderFlush(timeoutMs = 10_000): Promise<boolean> {
    const holder = this.snapshot.holderId;
    if (!this.transport || !holder || holder === this.id) return Promise.resolve(true);
    this.flushSeq += 1;
    const nonce = `${this.id}:${this.flushSeq}`;
    return new Promise<boolean>((resolve) => {
      const timer = this.scheduler.setTimeout(() => {
        this.pendingFlushes.delete(nonce);
        resolve(false);
      }, timeoutMs);
      this.pendingFlushes.set(nonce, (saved) => {
        this.scheduler.clearTimeout(timer);
        this.pendingFlushes.delete(nonce);
        resolve(saved);
      });
      this.post({ type: 'flush', from: this.id, to: holder, nonce });
    });
  }

  /**
   * The holder's window is known to be gone (this window watched its handle close). Act on
   * it now instead of waiting for the heartbeat to go stale.
   */
  markHolderGone(): void {
    this.holderSeenAt = Number.NEGATIVE_INFINITY;
    this.checkStale();
  }

  dispose(): void {
    if (this.disposed) return;
    this.release({ handBack: true });
    this.disposed = true;
    this.clearClaimTimer();
    this.stopHeartbeat();
    if (this.staleTimer) this.scheduler.clearInterval(this.staleTimer);
    this.unsubscribe?.();
    this.unsubscribe = null;
    this.listeners.clear();
    for (const settle of [...this.pendingFlushes.values()]) settle(false);
  }

  private receive(message: CanvasLeaseMessage): void {
    if (this.disposed || message.from === this.id) return;
    switch (message.type) {
      case 'claim':
        this.onClaim(message.from);
        return;
      case 'ack':
        if (message.to !== this.id || this.snapshot.status !== 'claiming') return;
        this.set({ holderId: message.from });
        this.armClaimTimer(this.handoverTimeoutMs, () =>
          this.set({ status: 'denied', deniedReason: 'timeout' }),
        );
        return;
      case 'granted':
        if (message.to !== this.id || this.snapshot.status !== 'claiming') return;
        this.receivedFrom = message.from;
        if (message.roomId) this.set({ roomId: message.roomId });
        this.becomeWriter(message.from);
        return;
      case 'denied':
        if (message.to !== this.id || this.snapshot.status !== 'claiming') return;
        this.clearClaimTimer();
        this.set({ status: 'denied', holderId: message.from, deniedReason: message.reason });
        return;
      case 'heartbeat':
        this.onHeartbeat(message.from, message.roomId);
        return;
      case 'released':
        this.onReleased(message.from, message.returnTo, message.roomId);
        return;
      case 'room':
        if (message.from === this.snapshot.holderId) this.set({ roomId: message.roomId });
        return;
      case 'flush':
        this.onFlushRequest(message.from, message.to, message.nonce);
        return;
      case 'flushed':
        if (message.to === this.id) this.pendingFlushes.get(message.nonce)?.(message.ok);
        return;
    }
  }

  private onFlushRequest(asker: string, to: string, nonce: string): void {
    if (to !== this.id) return;
    const reply = (ok: boolean) =>
      this.post({ type: 'flushed', from: this.id, to: asker, nonce, ok });
    // A window that no longer holds the canvas answers "not saved": the asker retries
    // against the new holder.
    if (this.snapshot.status !== 'writer') {
      reply(false);
      return;
    }
    void this.flushSafely().then(reply);
  }

  private onClaim(claimant: string): void {
    const { status } = this.snapshot;
    if (status === 'writer') {
      this.post({ type: 'ack', from: this.id, to: claimant });
      this.set({ status: 'yielding' });
      void this.flushSafely().then((saved) => {
        if (this.disposed) return;
        if (!saved) {
          this.post({ type: 'denied', from: this.id, to: claimant, reason: 'unsaved' });
          this.set({ status: 'writer' });
          return;
        }
        this.stopHeartbeat();
        this.post({ type: 'granted', from: this.id, to: claimant, roomId: this.snapshot.roomId });
        this.yieldedTo = claimant;
        this.receivedFrom = null;
        this.holderSeenAt = this.scheduler.now();
        this.set({ status: 'yielded', holderId: claimant });
      });
      return;
    }
    if (status === 'yielding') {
      this.post({ type: 'denied', from: this.id, to: claimant, reason: 'busy' });
      return;
    }
    if (status === 'claiming' && claimant < this.id) {
      // Two windows claimed into silence at once: the lower id wins, deterministically.
      this.clearClaimTimer();
      this.holderSeenAt = this.scheduler.now();
      this.set({ status: 'yielded', holderId: claimant });
    }
  }

  private onHeartbeat(from: string, roomId: string | null): void {
    const { status } = this.snapshot;
    if (status === 'writer') {
      // Two writers can only follow a partitioned channel; the lower id keeps the canvas.
      if (from < this.id) {
        this.set({ status: 'yielding' });
        void this.flushSafely().then(() => {
          if (this.disposed) return;
          this.stopHeartbeat();
          this.holderSeenAt = this.scheduler.now();
          this.set({ status: 'yielded', holderId: from, roomId: roomId ?? this.snapshot.roomId });
        });
      }
      return;
    }
    if (status === 'claiming' || status === 'yielding') return;
    this.holderSeenAt = this.scheduler.now();
    if (this.snapshot.holderId !== from || (roomId && roomId !== this.snapshot.roomId)) {
      this.set({ holderId: from, roomId: roomId ?? this.snapshot.roomId });
    }
  }

  private onReleased(from: string, returnTo: string | null, roomId: string | null): void {
    if (this.snapshot.holderId !== from) return;
    const handedBack = returnTo === this.id || this.yieldedTo === from;
    this.set({ holderId: null, roomId: roomId ?? this.snapshot.roomId });
    if (handedBack && this.snapshot.status === 'yielded') {
      this.yieldedTo = null;
      this.set({ status: 'idle' });
      this.claim();
    }
  }

  private checkStale(): void {
    const { status, holderId } = this.snapshot;
    if (!holderId || (status !== 'yielded' && status !== 'denied')) return;
    if (this.scheduler.now() - this.holderSeenAt < this.staleMs) return;
    // The holder vanished without a goodbye (crash, killed tab). The window that handed it
    // the canvas takes it back; any other window waits for the person to ask.
    const takeBack = this.yieldedTo === holderId;
    this.set({ holderId: null });
    if (takeBack) {
      this.yieldedTo = null;
      this.set({ status: 'idle' });
      this.claim();
    }
  }

  private becomeWriter(from: string | null): void {
    this.clearClaimTimer();
    this.yieldedTo = null;
    this.set({ status: 'writer', holderId: this.id, deniedReason: null });
    if (from === null) this.receivedFrom = null;
    this.startHeartbeat();
  }

  private startHeartbeat(): void {
    if (!this.transport) return;
    this.stopHeartbeat();
    this.post({ type: 'heartbeat', from: this.id, roomId: this.snapshot.roomId });
    this.heartbeatTimer = this.scheduler.setInterval(
      () => this.post({ type: 'heartbeat', from: this.id, roomId: this.snapshot.roomId }),
      this.heartbeatMs,
    );
  }

  private stopHeartbeat(): void {
    if (this.heartbeatTimer) this.scheduler.clearInterval(this.heartbeatTimer);
    this.heartbeatTimer = null;
  }

  private armClaimTimer(ms: number, onExpire: () => void): void {
    this.clearClaimTimer();
    this.claimTimer = this.scheduler.setTimeout(() => {
      this.claimTimer = null;
      if (this.snapshot.status === 'claiming') onExpire();
    }, ms);
  }

  private clearClaimTimer(): void {
    if (this.claimTimer) this.scheduler.clearTimeout(this.claimTimer);
    this.claimTimer = null;
  }

  private async flushSafely(): Promise<boolean> {
    try {
      return await this.flush();
    } catch {
      return false;
    }
  }

  private post(message: CanvasLeaseMessage): void {
    this.transport?.post(message);
  }

  private set(patch: Partial<CanvasLeaseSnapshot>): void {
    const next = { ...this.snapshot, ...patch };
    if (
      next.status === this.snapshot.status &&
      next.holderId === this.snapshot.holderId &&
      next.roomId === this.snapshot.roomId &&
      next.deniedReason === this.snapshot.deniedReason
    ) {
      return;
    }
    this.snapshot = next;
    for (const listener of this.listeners) listener();
  }
}

/** A BroadcastChannel per brand; null where the browser has none (one window, one writer). */
export function createBroadcastLeaseTransport(brandId: string): CanvasLeaseTransport | null {
  if (typeof BroadcastChannel === 'undefined') return null;
  const channel = new BroadcastChannel(`continuum:organic-canvas:${brandId}`);
  const listeners = new Set<(message: CanvasLeaseMessage) => void>();
  channel.onmessage = (event: MessageEvent<unknown>) => {
    const message = parseLeaseMessage(event.data);
    if (message) for (const listener of listeners) listener(message);
  };
  return {
    post: (message) => channel.postMessage(message),
    subscribe: (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
        if (listeners.size === 0) channel.close();
      };
    },
  };
}

const MESSAGE_TYPES = new Set([
  'claim',
  'ack',
  'granted',
  'denied',
  'heartbeat',
  'released',
  'room',
  'flush',
  'flushed',
]);

/** The channel is same-origin, but a message is still a boundary: shape-check it. */
export function parseLeaseMessage(data: unknown): CanvasLeaseMessage | null {
  if (!data || typeof data !== 'object') return null;
  const record = data as Record<string, unknown>;
  if (typeof record.type !== 'string' || !MESSAGE_TYPES.has(record.type)) return null;
  if (typeof record.from !== 'string' || record.from.length === 0) return null;
  const needsTo = ['ack', 'granted', 'denied', 'flush', 'flushed'].includes(record.type);
  if (needsTo && typeof record.to !== 'string') return null;
  if ((record.type === 'flush' || record.type === 'flushed') && typeof record.nonce !== 'string') {
    return null;
  }
  if (record.type === 'flushed' && typeof record.ok !== 'boolean') return null;
  if (record.type === 'room' && typeof record.roomId !== 'string') return null;
  if (
    record.type === 'denied' &&
    !['unsaved', 'busy', 'timeout'].includes(record.reason as string)
  ) {
    return null;
  }
  return record as CanvasLeaseMessage;
}
