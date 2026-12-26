import { describe, expect, it } from 'bun:test';
import { PreviewCache, PreviewQueue } from './previewCache';

const live = () => new AbortController().signal;
const tick = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

describe('PreviewQueue', () => {
  it('never runs more jobs than its limit and starts the rest in order', async () => {
    const queue = new PreviewQueue(2);
    const started: number[] = [];
    let running = 0;
    let peak = 0;
    await Promise.all(
      [0, 1, 2, 3, 4].map((id) =>
        queue.run(live(), async () => {
          started.push(id);
          running += 1;
          peak = Math.max(peak, running);
          await tick();
          running -= 1;
        }),
      ),
    );
    expect(peak).toBe(2);
    expect(started).toEqual([0, 1, 2, 3, 4]);
  });

  it('drops an aborted waiter without running it or losing the slot', async () => {
    const queue = new PreviewQueue(1);
    const blocker = Promise.withResolvers<void>();
    const first = queue.run(live(), () => blocker.promise);
    const obsolete = new AbortController();
    let obsoleteRan = false;
    const second = queue
      .run(obsolete.signal, async () => {
        obsoleteRan = true;
      })
      .catch((error: Error) => error.name);
    const third = queue.run(live(), async () => 'third');
    obsolete.abort();
    expect(await second).toBe('AbortError');
    blocker.resolve();
    await first;
    expect(await third).toBe('third');
    expect(obsoleteRan).toBe(false);
  });

  it('frees the slot when a job fails', async () => {
    const queue = new PreviewQueue(1);
    const failed = await queue
      .run(live(), async () => {
        throw new Error('decode');
      })
      .catch((error: Error) => error.message);
    expect(failed).toBe('decode');
    expect(await queue.run(live(), async () => 'next')).toBe('next');
  });
});

describe('PreviewCache', () => {
  const sized = (maxBytes: number) =>
    new PreviewCache<string>(maxBytes, (_, value) => value.length);
  const settled = async (cache: PreviewCache<string>, key: string, value = 'xxxx') => {
    const lease = cache.acquire(key, async () => value);
    await lease.value;
    return lease;
  };
  /** True when the key had to be loaded again. */
  const reloads = async (cache: PreviewCache<string>, key: string) => {
    let loaded = false;
    const lease = cache.acquire(key, async () => {
      loaded = true;
      return 'xxxx';
    });
    await lease.value;
    lease.release();
    return loaded;
  };

  it('shares one load between concurrent leases', async () => {
    const cache = sized(100);
    let loads = 0;
    const load = async () => {
      loads += 1;
      return 'value';
    };
    const leases = [cache.acquire('a', load), cache.acquire('a', load)];
    expect(await Promise.all(leases.map((lease) => lease.value))).toEqual(['value', 'value']);
    expect(loads).toBe(1);
  });

  it('evicts the least recently used entries past its byte limit', async () => {
    const cache = sized(8);
    (await settled(cache, 'a')).release();
    (await settled(cache, 'b')).release();
    expect(await reloads(cache, 'a')).toBe(false);
    (await settled(cache, 'c')).release();
    expect(cache.bytes).toBe(8);
    expect(await reloads(cache, 'a')).toBe(false);
    expect(await reloads(cache, 'b')).toBe(true);
  });

  it('keeps a pinned entry over the limit and evicts it once released', async () => {
    const cache = sized(4);
    const pinned = await settled(cache, 'pinned');
    const other = await settled(cache, 'other');
    expect(cache.bytes).toBe(8);
    expect(await reloads(cache, 'pinned')).toBe(false);
    pinned.release();
    pinned.release();
    expect(cache.bytes).toBe(4);
    expect(await reloads(cache, 'other')).toBe(false);
    other.release();
  });

  it('aborts a load only when its last lease is released', async () => {
    const cache = sized(100);
    let signal: AbortSignal | undefined;
    const load = (given: AbortSignal) => {
      signal = given;
      return new Promise<string>((_, reject) => {
        given.addEventListener('abort', () => reject(given.reason), { once: true });
      });
    };
    const first = cache.acquire('a', load);
    const second = cache.acquire('a', load);
    const outcome = first.value.catch((error: Error) => error.name);
    first.release();
    await tick();
    expect(signal?.aborted).toBe(false);
    second.release();
    expect(await outcome).toBe('AbortError');
    expect(await reloads(cache, 'a')).toBe(true);
  });

  it('keeps a load that is released and leased again in the same tick', async () => {
    const cache = sized(100);
    const work = Promise.withResolvers<string>();
    let signal: AbortSignal | undefined;
    const old = cache.acquire('a', (given) => {
      signal = given;
      return work.promise;
    });
    old.release();
    const next = cache.acquire('a', async () => 'restarted');
    await tick();
    work.resolve('original');
    expect(await next.value).toBe('original');
    expect(signal?.aborted).toBe(false);
  });

  it('forgets a rejected load, so the next lease tries again', async () => {
    const cache = sized(100);
    const failed = cache.acquire('a', async () => {
      throw new Error('offline');
    });
    expect(await failed.value.catch((error: Error) => error.message)).toBe('offline');
    failed.release();
    expect(await reloads(cache, 'a')).toBe(true);
    expect(cache.bytes).toBe(4);
  });
});
