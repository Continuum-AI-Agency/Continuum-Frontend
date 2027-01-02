import { afterEach, beforeEach, expect, it, jest, mock } from 'bun:test';
import { act, cleanup } from '@testing-library/react';
import { render } from '@/i18n/__tests__/render';
import type { RowBroadcastSubscription } from '@/lib/supabase/realtime';

let viewerId = 'first';
let subscription: RowBroadcastSubscription;
const list = mock(async (): Promise<{ jobs: { id: string }[] }> => ({ jobs: [] }));
mock.module('@/hooks/useSession', () => ({ useSession: () => ({ user: { id: viewerId } }) }));
mock.module('@/lib/api/clientRenderJobs.client', () => ({ listClientRenderJobs: list }));
mock.module('@/lib/studio-render/StudioRenderProvider', () => ({
  useStudioRenderQueue: () => ({}),
}));
mock.module('@/components/ui/ToastProvider', () => ({ useToast: () => ({ show: () => {} }) }));
mock.module('./registerDefaultExecutors', () => ({
  registerDefaultClientRenderExecutors: () => {},
}));
mock.module('@/lib/supabase/realtime', () => ({
  subscribeToRowBroadcasts: (sub: RowBroadcastSubscription) => {
    subscription = sub;
    return () => {};
  },
}));
const { ClientRenderProvider, useClientRenderQueue } = await import('./ClientRenderProvider');
function Inbox() {
  return (
    <div>
      {useClientRenderQueue()
        .jobs.map((job) => job.id)
        .join(',')}
    </div>
  );
}

// happy-dom binds window.setInterval to the real clock when the window is built, so the
// fake clock never reaches the fallback poll the provider starts with window.setInterval.
// Route the window timers through the globals the fake clock does control.
const windowTimers = { set: window.setInterval, clear: window.clearInterval };
beforeEach(() => {
  window.setInterval = ((handler: () => void, ms?: number) =>
    setInterval(handler, ms)) as unknown as typeof window.setInterval;
  window.clearInterval = ((id?: number) =>
    clearInterval(id)) as unknown as typeof window.clearInterval;
});

afterEach(() => {
  cleanup();
  jest.useRealTimers();
  window.setInterval = windowTimers.set;
  window.clearInterval = windowTimers.clear;
});

it('joins once, preserves a wake during a read and discards a previous viewer’s late result', async () => {
  jest.useFakeTimers();
  const view = render(
    <ClientRenderProvider>
      <Inbox />
    </ClientRenderProvider>,
  );
  const join = async () =>
    act(async () => {
      subscription.onStatus?.('SUBSCRIBED');
      void subscription.onSubscribed?.();
    });
  await join();
  await act(async () => {
    jest.advanceTimersByTime(500);
  });
  expect(list).toHaveBeenCalledTimes(1);
  const slow = Promise.withResolvers<{ jobs: { id: string }[] }>();
  list.mockImplementationOnce(() => slow.promise);
  await join();
  await join();
  await join();
  expect(list).toHaveBeenCalledTimes(2);
  await act(async () => slow.resolve({ jobs: [] }));
  expect(list).toHaveBeenCalledTimes(3);
  const old = Promise.withResolvers<{ jobs: { id: string }[] }>();
  list.mockImplementationOnce(() => old.promise);
  await join();
  viewerId = 'second';
  view.rerender(
    <ClientRenderProvider>
      <Inbox />
    </ClientRenderProvider>,
  );
  expect(subscription.topic).toBe('client_render_jobs:second');
  await act(async () => {
    jest.advanceTimersByTime(500);
  });
  expect(list).toHaveBeenCalledTimes(5);
  await act(async () => old.resolve({ jobs: [{ id: 'private' }] }));
  expect(view.container.textContent).toBe('');
  await act(async () => {
    jest.advanceTimersByTime(60_000);
  });
  expect(list).toHaveBeenCalledTimes(6);
});
