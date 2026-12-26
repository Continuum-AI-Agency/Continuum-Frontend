import { describe, expect, it } from 'bun:test';
import { createVitalsBatcher } from './batcher';
import type { LiveVitalsBatch, LiveVitalsContext } from './types';

const CONTEXT: LiveVitalsContext = {
  brandId: '11111111-1111-4111-8111-111111111111',
  accessToken: 'token',
  navigation: 'cached',
  page: '/[locale]/dashboard',
  moduleCount: 5,
};

function harness(
  options: { context?: LiveVitalsContext | null; accept?: boolean; max?: number } = {},
) {
  const sent: LiveVitalsBatch[] = [];
  const timers: { fn: () => void; ms: number; cancelled: boolean }[] = [];
  let context = options.context === undefined ? CONTEXT : options.context;
  const batcher = createVitalsBatcher({
    send: (batch) => {
      sent.push(batch);
      return options.accept ?? true;
    },
    context: () => context,
    maxPerBatch: options.max ?? 4,
    flushDelayMs: 5_000,
    schedule: (fn, ms) => {
      const timer = { fn, ms, cancelled: false };
      timers.push(timer);
      return timer;
    },
    cancel: (handle) => {
      (handle as { cancelled: boolean }).cancelled = true;
    },
  });
  const fire = () => {
    for (const timer of timers.splice(0)) if (!timer.cancelled) timer.fn();
  };
  return {
    batcher,
    sent,
    timers,
    fire,
    setContext: (next: LiveVitalsContext | null) => {
      context = next;
    },
  };
}

describe('createVitalsBatcher', () => {
  it('sends nothing until the delay passes, then one batch with the context', () => {
    const h = harness();
    h.batcher.add({ name: 'TTFB', value: 120, rating: 'good' });
    h.batcher.add({ name: 'FCP', value: 600, rating: 'good' });
    expect(h.sent).toHaveLength(0);
    expect(h.timers).toHaveLength(1);
    expect(h.timers[0]?.ms).toBe(5_000);
    h.fire();
    expect(h.sent).toEqual([
      {
        ...CONTEXT,
        metrics: [
          { name: 'TTFB', value: 120, rating: 'good' },
          { name: 'FCP', value: 600, rating: 'good' },
        ],
      },
    ]);
    expect(h.batcher.pending()).toHaveLength(0);
  });

  it('keeps only the latest value of a metric reported again before it leaves', () => {
    const h = harness();
    h.batcher.add({ name: 'CLS', value: 0.01, rating: 'good' });
    h.batcher.add({ name: 'INP', value: 80, rating: 'good' });
    h.batcher.add({ name: 'CLS', value: 0.2, rating: 'needs-improvement' });
    expect(h.batcher.pending()).toEqual([
      { name: 'INP', value: 80, rating: 'good' },
      { name: 'CLS', value: 0.2, rating: 'needs-improvement' },
    ]);
  });

  it('queues every Live timing as its own sample: two tab switches are two rows', () => {
    const h = harness();
    h.batcher.add({ name: 'live-tab-switch-ready', value: 400, rating: 'good', family: 'saved' });
    h.batcher.add({ name: 'live-tab-switch-ready', value: 900, rating: 'good', family: 'now' });
    h.batcher.add({ name: 'live-chat-complete', value: 7000, rating: 'poor', settled: false });
    expect(h.batcher.pending().map((m) => [m.name, m.value])).toEqual([
      ['live-tab-switch-ready', 400],
      ['live-tab-switch-ready', 900],
      ['live-chat-complete', 7000],
    ]);
  });

  it('flushes at once when the batch is full, and cancels the pending timer', () => {
    const h = harness({ max: 3 });
    h.batcher.add({ name: 'TTFB', value: 1, rating: 'good' });
    h.batcher.add({ name: 'FCP', value: 2, rating: 'good' });
    h.batcher.add({ name: 'LCP', value: 3, rating: 'good' });
    expect(h.sent).toHaveLength(1);
    expect(h.sent[0]?.metrics.map((m) => m.name)).toEqual(['TTFB', 'FCP', 'LCP']);
    expect(h.timers[0]?.cancelled).toBe(true);
  });

  it('splits a flush into batches no larger than the cap', () => {
    const h = harness({ context: null, max: 2 });
    for (const name of ['TTFB', 'FCP', 'LCP', 'CLS', 'INP'] as const)
      h.batcher.add({ name, value: 1, rating: 'good' });
    expect(h.sent).toHaveLength(0);
    h.setContext(CONTEXT);
    expect(h.batcher.flush()).toBe(5);
    expect(h.sent.map((b) => b.metrics.map((m) => m.name))).toEqual([
      ['TTFB', 'FCP'],
      ['LCP', 'CLS'],
      ['INP'],
    ]);
  });

  it('holds metrics while there is no context, and sends them once there is', () => {
    const h = harness({ context: null });
    h.batcher.add({ name: 'LCP', value: 900, rating: 'good' });
    h.fire();
    expect(h.sent).toHaveLength(0);
    expect(h.batcher.pending()).toHaveLength(1);
    h.setContext(CONTEXT);
    expect(h.batcher.flush()).toBe(1);
    expect(h.sent[0]?.metrics).toEqual([{ name: 'LCP', value: 900, rating: 'good' }]);
  });

  it('drops a batch the browser refused instead of retrying it', () => {
    const h = harness({ accept: false });
    h.batcher.add({ name: 'LCP', value: 900, rating: 'good' });
    expect(h.batcher.flush()).toBe(0);
    expect(h.sent).toHaveLength(1);
    expect(h.batcher.pending()).toHaveLength(0);
  });

  it('flush with nothing queued sends nothing; clear drops the queue and the timer', () => {
    const h = harness();
    expect(h.batcher.flush()).toBe(0);
    h.batcher.add({ name: 'LCP', value: 900, rating: 'good' });
    h.batcher.clear();
    expect(h.batcher.pending()).toHaveLength(0);
    expect(h.timers[0]?.cancelled).toBe(true);
    h.batcher.flush();
    expect(h.sent).toHaveLength(0);
  });
});
