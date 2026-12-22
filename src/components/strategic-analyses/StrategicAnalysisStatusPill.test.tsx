import { afterEach, expect, it, jest, mock } from 'bun:test';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup } from '@testing-library/react';
import { render } from '@/i18n/__tests__/render';
import type { RowBroadcastSubscription } from '@/lib/supabase/realtime';
import { registerStrategicRunsCatchUp, requestStrategicRunsCatchUp } from './realtimeBus';

const read = mock(async () => ({ data: null, error: null }));
const query = {
  schema: () => query,
  from: () => query,
  select: () => query,
  eq: () => query,
  in: () => query,
  order: () => query,
  limit: () => query,
  maybeSingle: read,
};
mock.module('@/lib/supabase/client', () => ({ createSupabaseBrowserClient: () => query }));
let subscription: RowBroadcastSubscription;
mock.module('@/lib/supabase/realtime', () => ({
  subscribeToRowBroadcasts: (sub: RowBroadcastSubscription) => {
    subscription = sub;
    return () => {};
  },
}));
const { StrategicAnalysisStatusPill } = await import('./StrategicAnalysisStatusPill');

afterEach(() => {
  cleanup();
  jest.useRealTimers();
});

it('keeps both catch-up readers registered and removes only the unmounted reader', async () => {
  const toast = mock(() => {});
  const pill = mock(() => {});
  const stopToast = registerStrategicRunsCatchUp('brand', toast);
  const stopPill = registerStrategicRunsCatchUp('brand', pill);
  await requestStrategicRunsCatchUp('brand');
  stopPill();
  await requestStrategicRunsCatchUp('brand');
  stopToast();
  expect(toast).toHaveBeenCalledTimes(2);
  expect(pill).toHaveBeenCalledTimes(1);
});

it('checks once per five idle minutes, wakes on run changes and resumes fallback on disconnect', async () => {
  jest.useFakeTimers();
  const client = new QueryClient();
  render(
    <QueryClientProvider client={client}>
      <StrategicAnalysisStatusPill brandId="brand" />
    </QueryClientProvider>,
  );
  await act(async () => {});
  expect(subscription.topic).toBe('strategic_analysis_runs:brand');
  const join = async () =>
    act(async () => {
      subscription.onStatus?.('SUBSCRIBED');
      await subscription.onSubscribed?.();
    });
  await join();
  read.mockClear();
  for (let i = 0; i < 10; i++) {
    await act(async () => {
      jest.advanceTimersByTime(30_000);
    });
  }
  expect(read).toHaveBeenCalledTimes(1);
  const send = async (eventType: 'UPDATE' | 'INSERT', status: string, previous?: string) => {
    await act(async () => {
      for (const binding of subscription.bindings) {
        if (binding.event === eventType || binding.event === '*') {
          binding.onRow({ id: 'run', status }, { eventType, old: { status: previous } });
        }
      }
    });
  };
  await send('INSERT', 'queued');
  await send('UPDATE', 'running', 'running');
  expect(read).toHaveBeenCalledTimes(2);
  await send('UPDATE', 'completed', 'running');
  expect(read).toHaveBeenCalledTimes(3);
  await act(async () => subscription.onStatus?.('CLOSED'));
  await act(async () => {
    jest.advanceTimersByTime(30_000);
  });
  expect(read).toHaveBeenCalledTimes(4);
  await join();
  expect(read).toHaveBeenCalledTimes(5);
  client.clear();
});
