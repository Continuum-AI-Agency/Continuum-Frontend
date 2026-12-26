// Collects Live vitals and sends them in batches. A batch goes out when it is full, a few seconds
// after its first metric, or when the caller flushes (the page is hidden or Live unmounts). A
// metric reported again before its batch leaves (web-vitals re-reports CLS and INP as they grow)
// replaces the queued value, so one batch carries one value per metric. Nothing here touches the
// DOM or the network: the send, the clock and the context are injected.

import type { LiveVital, LiveVitalsBatch, LiveVitalsContext } from './types';

/** The Backend refuses more than 24 metrics in one batch. */
export const LIVE_VITALS_MAX_PER_BATCH = 12;
export const LIVE_VITALS_FLUSH_DELAY_MS = 5_000;

/** The Core Web Vitals web-vitals reports more than once as they change. */
const REPORTED_AGAIN: ReadonlySet<string> = new Set(['LCP', 'INP', 'CLS', 'FCP', 'TTFB']);

export type VitalsBatcherOptions = {
  /** Sends one batch; returns false when the browser refused to queue it. */
  send: (batch: LiveVitalsBatch) => boolean;
  /** Who the batch is from, or null while it cannot be sent yet (metrics wait). */
  context: () => LiveVitalsContext | null;
  maxPerBatch?: number;
  flushDelayMs?: number;
  schedule?: (fn: () => void, ms: number) => unknown;
  cancel?: (handle: unknown) => void;
};

export type VitalsBatcher = {
  add(metric: LiveVital): void;
  /** Sends everything queued; returns how many metrics left. */
  flush(): number;
  /** Drops everything queued and any pending timer. */
  clear(): void;
  pending(): readonly LiveVital[];
};

export function createVitalsBatcher(options: VitalsBatcherOptions): VitalsBatcher {
  const maxPerBatch = options.maxPerBatch ?? LIVE_VITALS_MAX_PER_BATCH;
  const flushDelayMs = options.flushDelayMs ?? LIVE_VITALS_FLUSH_DELAY_MS;
  const schedule = options.schedule ?? ((fn, ms) => setTimeout(fn, ms));
  const cancel =
    options.cancel ?? ((handle) => clearTimeout(handle as ReturnType<typeof setTimeout>));
  let queue: LiveVital[] = [];
  let timer: unknown = null;

  const stopTimer = () => {
    if (timer !== null) cancel(timer);
    timer = null;
  };

  const flush = (): number => {
    stopTimer();
    if (queue.length === 0) return 0;
    const context = options.context();
    if (!context) return 0;
    let sent = 0;
    while (queue.length > 0) {
      const metrics = queue.slice(0, maxPerBatch);
      queue = queue.slice(maxPerBatch);
      // A refused beacon is dropped, not retried: the browser's beacon quota is full, and a
      // speed sample is not worth holding the page's memory for.
      if (options.send({ ...context, metrics })) sent += metrics.length;
    }
    return sent;
  };

  return {
    add(metric) {
      // A web vital re-reported (CLS, INP grow) replaces its queued value; every other metric is
      // its own sample (two tab switches, two chat turns), so it queues beside the last one.
      queue = REPORTED_AGAIN.has(metric.name)
        ? [...queue.filter((queued) => queued.name !== metric.name), metric]
        : [...queue, metric];
      if (queue.length >= maxPerBatch) {
        flush();
        return;
      }
      if (timer === null) {
        timer = schedule(() => {
          timer = null;
          flush();
        }, flushDelayMs);
      }
    },
    flush,
    clear() {
      stopTimer();
      queue = [];
    },
    pending: () => queue,
  };
}
