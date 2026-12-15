import { afterEach, expect, mock, test } from 'bun:test';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, renderHook } from '@testing-library/react';
import type { ReactNode } from 'react';
import type { PostgresChangesSubscription } from '@/lib/supabase/realtime';

const unsubscribe = mock(() => {});
const subscribe = mock((_channel: PostgresChangesSubscription) => unsubscribe);
mock.module('@/lib/supabase/realtime', () => ({ subscribeToPostgresChanges: subscribe }));
const { useGenerationJobsRealtime } = await import('./useGenerationJobsRealtime');

afterEach(cleanup);

test('header and workspace share one listener only for the same brand and cache', () => {
  const client = new QueryClient();
  function mount(cache = client) {
    return renderHook((brand: string) => useGenerationJobsRealtime(brand), {
      initialProps: 'one',
      wrapper: ({ children }: { children: ReactNode }) => (
        <QueryClientProvider client={cache}>{children}</QueryClientProvider>
      ),
    });
  }
  const header = mount();
  const workspace = mount();
  expect(subscribe).toHaveBeenCalledTimes(1);
  header.rerender('two');
  expect(subscribe).toHaveBeenCalledTimes(2);
  expect(unsubscribe).not.toHaveBeenCalled();
  const separate = mount(new QueryClient());
  expect(subscribe).toHaveBeenCalledTimes(3);
  workspace.rerender('two');
  expect(unsubscribe).toHaveBeenCalledTimes(1);
  header.unmount();
  expect(unsubscribe).toHaveBeenCalledTimes(1);
  workspace.unmount();
  separate.unmount();
  expect(unsubscribe).toHaveBeenCalledTimes(3);
});
