// Generic plumbing for timeline media previews: a concurrency-limited queue and a
// byte-bounded LRU cache whose entries are leased. A leased (pinned) entry is never
// evicted, and work nobody leases any more is aborted. Knows nothing about media.
// Behaviour reference: monorepo docs/studio-media-cache.md.

export type PreviewLease<T> = {
  value: Promise<T>;
  /** Idempotent. The last release aborts unfinished work and makes a finished entry evictable. */
  release: () => void;
};

/** Runs at most `limit` jobs at once, first come first served. An aborted waiter never starts. */
export class PreviewQueue {
  private running = 0;
  private readonly waiting: Array<() => void> = [];

  constructor(private readonly limit: number) {}

  async run<T>(signal: AbortSignal, job: () => Promise<T>): Promise<T> {
    signal.throwIfAborted();
    if (this.running < this.limit) this.running += 1;
    else await this.waitForSlot(signal);
    try {
      signal.throwIfAborted();
      return await job();
    } finally {
      this.passSlotOn();
    }
  }

  private waitForSlot(signal: AbortSignal): Promise<void> {
    return new Promise((resolve, reject) => {
      const start = () => {
        signal.removeEventListener('abort', cancel);
        resolve();
      };
      const cancel = () => {
        this.waiting.splice(this.waiting.indexOf(start), 1);
        reject(signal.reason);
      };
      this.waiting.push(start);
      signal.addEventListener('abort', cancel, { once: true });
    });
  }

  // The slot goes straight to the next waiter, so `running` only drops when nobody waits.
  private passSlotOn(): void {
    const next = this.waiting.shift();
    if (next) next();
    else this.running -= 1;
  }
}

type Entry<T> = {
  value: Promise<T>;
  controller: AbortController;
  pins: number;
  /** null while the load is still running. */
  bytes: number | null;
};

export class PreviewCache<T> {
  // Insertion order is recency: a hit re-inserts its entry.
  private readonly entries = new Map<string, Entry<T>>();
  private storedBytes = 0;

  constructor(
    private readonly maxBytes: number,
    private readonly measure: (key: string, value: T) => number,
  ) {}

  get bytes(): number {
    return this.storedBytes;
  }

  /**
   * Shares one load per key. A rejected load is forgotten, so the next acquire tries again;
   * a loader that wants a failure remembered resolves with its empty value instead.
   */
  acquire(key: string, load: (signal: AbortSignal) => Promise<T>): PreviewLease<T> {
    const entry = this.entries.get(key) ?? this.start(key, load);
    this.entries.delete(key);
    this.entries.set(key, entry);
    entry.pins += 1;
    let released = false;
    return {
      value: entry.value,
      release: () => {
        if (released) return;
        released = true;
        entry.pins -= 1;
        if (entry.pins > 0) return;
        if (entry.bytes !== null) this.evict();
        // React releases the old clip and leases the new one in the same tick; waiting for the
        // microtask lets the same key be picked up again without restarting its download.
        else queueMicrotask(() => this.cancelIfUnused(key, entry));
      },
    };
  }

  private start(key: string, load: (signal: AbortSignal) => Promise<T>): Entry<T> {
    const controller = new AbortController();
    const entry: Entry<T> = { value: load(controller.signal), controller, pins: 0, bytes: null };
    entry.value.then(
      (value) => {
        if (this.entries.get(key) !== entry) return;
        entry.bytes = this.measure(key, value);
        this.storedBytes += entry.bytes;
        this.evict();
      },
      () => {
        if (this.entries.get(key) === entry) this.entries.delete(key);
      },
    );
    return entry;
  }

  private cancelIfUnused(key: string, entry: Entry<T>): void {
    if (entry.pins > 0 || entry.bytes !== null || this.entries.get(key) !== entry) return;
    this.entries.delete(key);
    entry.controller.abort();
  }

  private evict(): void {
    for (const [key, entry] of this.entries) {
      if (this.storedBytes <= this.maxBytes) return;
      if (entry.pins > 0 || entry.bytes === null) continue;
      this.entries.delete(key);
      this.storedBytes -= entry.bytes;
    }
  }
}
