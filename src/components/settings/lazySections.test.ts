import { describe, expect, it } from 'bun:test';
import { retryOnce } from './lazySections';

function importerFailing(times: number) {
  let calls = 0;
  const importer = async () => {
    calls += 1;
    if (calls <= times) throw new Error(`Loading chunk failed (${calls})`);
    return { Section: 'loaded' };
  };
  return { importer, calls: () => calls };
}

describe('retryOnce', () => {
  it('imports again once when the first chunk request fails', async () => {
    const { importer, calls } = importerFailing(1);
    expect(await retryOnce(importer)()).toEqual({ Section: 'loaded' });
    expect(calls()).toBe(2);
  });

  it('does not retry an import that succeeded', async () => {
    const { importer, calls } = importerFailing(0);
    await retryOnce(importer)();
    expect(calls()).toBe(1);
  });

  it('surfaces the second failure, and stops there', async () => {
    const { importer, calls } = importerFailing(5);
    await expect(retryOnce(importer)()).rejects.toThrow('Loading chunk failed (2)');
    expect(calls()).toBe(2);
  });
});
