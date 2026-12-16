import { afterEach, beforeEach, expect, mock, test } from 'bun:test';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import {
  act,
  cleanup,
  renderHook,
  waitFor,
} from '@/components/library/__tests__/renderWithCreativeI18n';
import type { RowBroadcastSubscription } from '@/lib/supabase/realtime';

let subscription: RowBroadcastSubscription;
const child = {
  compId: 1,
  compName: 'Main',
  runId: 'run',
  templateKey: 'key',
  state: 'needs_input',
};
const parked = {
  id: 'bundle',
  sourceSha256: 'a'.repeat(64),
  children: [child, { ...child, compId: 2, state: 'draft_ready' }],
};
const fetchBundle = mock(async () => parked);
const fetchRun = mock(async (_brandId: string, _assetId: string): Promise<unknown> => null);
// queryKeys reads the module's other exports, so only the status reads are replaced.
const actualTemplateSources = { ...(await import('@/lib/library/templateSources')) };
mock.module('@/lib/library/templateSources', () => ({
  ...actualTemplateSources,
  fetchTemplateRun: fetchRun,
  fetchTemplateForgeBundle: fetchBundle,
}));
mock.module('@/lib/supabase/realtime', () => ({
  subscribeToRowBroadcasts: (options: RowBroadcastSubscription) => {
    subscription = options;
    return () => undefined;
  },
}));

const { useForgeRun, bundlePollInterval } = await import('./useForgeRun');
afterEach(cleanup);
beforeEach(() => {
  fetchBundle.mockClear();
  fetchRun.mockReset();
  fetchRun.mockImplementation(async () => null);
});

const withClient = (client: QueryClient) =>
  function QueryWrapper({ children }: { children: ReactNode }) {
    return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
  };

test('late reads and notifications cannot replace another brand or current source run', async () => {
  let release!: (value: unknown) => void;
  fetchRun.mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        release = resolve;
      }),
  );
  fetchRun.mockImplementation(async () => ({ run_id: 'current', state: 'rendering' }));
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const hook = renderHook(({ brand }) => useForgeRun(brand, 'asset'), {
    initialProps: { brand: 'first' },
    wrapper: withClient(client),
  });
  hook.rerender({ brand: 'second' });
  await waitFor(() => expect(hook.result.current.run?.run_id).toBe('current'));
  await act(async () => release({ run_id: 'old-brand', state: 'failed' }));
  expect(hook.result.current.run?.run_id).toBe('current');
  const before = fetchRun.mock.calls.length;
  act(() =>
    subscription.bindings[0]!.onRow(
      { asset_id: 'asset', brand_id: 'first', run_id: 'old-brand' },
      { eventType: 'UPDATE', old: {} },
    ),
  );
  expect(fetchRun.mock.calls.length).toBe(before);
  act(() =>
    subscription.bindings[0]!.onRow(
      { asset_id: 'asset', brand_id: 'second', run_id: 'old-source', state: 'failed' },
      { eventType: 'UPDATE', old: {} },
    ),
  );
  await waitFor(() => expect(fetchRun.mock.calls.length).toBe(before + 1));
  expect(hook.result.current.run?.run_id).toBe('current');
});

test('reuses a fresh run after its detail view remounts', async () => {
  fetchRun.mockImplementation(async () => ({ run_id: 'current', state: 'rendering' }));
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const wrapper = withClient(client);
  const first = renderHook(() => useForgeRun('brand', 'asset'), { wrapper });
  await waitFor(() => expect(first.result.current.run?.run_id).toBe('current'));
  first.unmount();

  const second = renderHook(() => useForgeRun('brand', 'asset'), { wrapper });
  await waitFor(() => expect(second.result.current.run?.run_id).toBe('current'));

  expect(fetchRun).toHaveBeenCalledTimes(1);
});

test('parked bundles reconcile once a minute with broadcasts, active or disconnected ones stay live', () => {
  const reads = (interval: number | false) => (interval ? Math.floor(600_000 / interval) : 0);
  expect(reads(bundlePollInterval(parked, true))).toBe(10);
  expect(reads(bundlePollInterval(parked, false))).toBe(120);
  expect(
    reads(bundlePollInterval({ ...parked, children: [{ ...child, state: 'building' }] }, true)),
  ).toBe(120);
  expect(reads(bundlePollInterval({ ...parked, activation: { state: 'promoting' } }, true))).toBe(
    120,
  );
  expect(reads(bundlePollInterval({ ...parked, activation: { state: 'published' } }, true))).toBe(
    0,
  );
  expect(reads(bundlePollInterval(undefined, true))).toBe(120);
});

test('a version change reads a new run and bundle, and a burst of run hints refreshes both once', async () => {
  fetchRun.mockImplementation(async () => ({ run_id: 'run', done: true }));
  const client = new QueryClient();
  const view = renderHook(
    ({ versionId }) => useForgeRun('brand', 'asset', { versionId, forgeRunId: 'run' }, true),
    {
      initialProps: { versionId: 'one' },
      wrapper: withClient(client),
    },
  );
  await waitFor(() => expect(view.result.current.bundle).toEqual(parked));
  view.rerender({ versionId: 'two' });
  await waitFor(() => expect(fetchBundle).toHaveBeenCalledTimes(2));
  expect(fetchRun).toHaveBeenCalledTimes(2);
  act(() => {
    for (let i = 0; i < 20; i++)
      subscription.bindings[0]!.onRow(
        { asset_id: 'asset', brand_id: 'brand' },
        { eventType: 'UPDATE', old: {} },
      );
  });
  await waitFor(() => expect(fetchBundle).toHaveBeenCalledTimes(3));
  expect(fetchRun).toHaveBeenCalledTimes(3);
  await act(async () => view.result.current.refresh());
  expect(fetchBundle).toHaveBeenCalledTimes(4);
  expect(fetchRun).toHaveBeenCalledTimes(4);
  await act(async () => {
    await subscription.onSubscribed?.();
  });
  expect(fetchBundle).toHaveBeenCalledTimes(5);
  expect(fetchRun).toHaveBeenCalledTimes(5);
});

test('a stale run pin invalidates the source list without fetching a single-delivery bundle', async () => {
  const client = new QueryClient();
  const sourceKey = ['forge', 'brand', 'template-sources'];
  client.setQueryData(sourceKey, []);
  fetchRun.mockRejectedValueOnce(
    Object.assign(new Error('moved'), { code: 'template_source_version_stale' }),
  );
  renderHook(() => useForgeRun('brand', 'asset', { versionId: 'one', forgeRunId: 'old' }), {
    wrapper: withClient(client),
  });
  await waitFor(() => expect(client.getQueryState(sourceKey)?.isInvalidated).toBeTrue());
  expect(fetchBundle).not.toHaveBeenCalled();
});

test('a write during the opening read still refreshes the committed run', async () => {
  let release!: (value: unknown) => void;
  fetchRun.mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        release = resolve;
      }),
  );
  fetchRun.mockImplementation(async () => ({ run_id: 'new', done: true }));
  const view = renderHook(() => useForgeRun('brand', 'asset'), {
    wrapper: withClient(new QueryClient()),
  });
  await act(async () => {
    const refresh = view.result.current.refresh();
    release({ run_id: 'old', done: false });
    await refresh;
  });
  await waitFor(() => expect(view.result.current.run?.run_id).toBe('new'));
  expect(fetchRun).toHaveBeenCalledTimes(2);
});
