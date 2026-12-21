import { afterEach, expect, mock, test } from 'bun:test';

const load = mock(async () => {
  throw new Error('metrics timeout');
});
mock.module('@/lib/api/organicAnalytics.client', () => ({ fetchOrganicAnalytics: load }));

const { clearPrefetchCache, consumePrefetched, prefetchMetricsDashboard } = await import(
  './organic-metrics-cache'
);
afterEach(() => {
  clearPrefetchCache();
  mock.restore();
});

test('hover and focus share pending loads and a failed warmup leaves a fresh retry', async () => {
  const request = { platform: 'instagram', brandId: 'brand', integrationAccountId: 'account' } as const;
  prefetchMetricsDashboard(request);
  prefetchMetricsDashboard(request);
  expect(load).toHaveBeenCalledTimes(2);
  await new Promise((resolve) => setTimeout(resolve, 0));
  for (const scope of ['kpis', 'demographics'] as const) {
    expect(consumePrefetched('brand', 'account', 'instagram', 'last_7d', scope)).toBeNull();
  }
  prefetchMetricsDashboard(request);
  expect(load).toHaveBeenCalledTimes(4);
});
