import { afterEach, expect, mock, test } from 'bun:test';
import { act, cleanup } from '@testing-library/react';
import { renderHook } from '@/i18n/__tests__/render';
import type { RowBroadcastSubscription } from '@/lib/supabase/realtime';

const channels = new Map<string, RowBroadcastSubscription>();
mock.module('@/lib/supabase/realtime', () => ({
  subscribeToRowBroadcasts: (channel: RowBroadcastSubscription) => {
    channels.set(channel.topic, channel);
    return () => channels.delete(channel.topic);
  },
}));
const show = mock(() => {});
mock.module('@/components/ui/ToastProvider', () => ({ useToast: () => ({ show }) }));
mock.module('@tanstack/react-query', () => ({ useQueryClient: () => client }));
const client = {};
const readDay = mock(() => '2026-10-14');
const summaries = [
  {
    jobId: 'post',
    status: 'queued',
    get dayId() {
      return readDay();
    },
  },
  { jobId: 'failed', status: 'failed', error: { message: 'Error' } },
];
mock.module('@/lib/organic/generationSummaries', () => ({
  useGenerationSummaries: () => ({ summaries, windowStats: null }),
  generationSummariesQueryKey: () => [],
}));
const starterStateLine = mock(() => 'Running');
mock.module('@/lib/onboarding/starterKit', () => ({
  useOnboardingStarter: () => ({ run: { id: 'kit', status: 'running' } }),
  starterStateLine,
  retryableStarterSlots: () => [],
}));
const { useInFlightJobs } = await import('./useInFlightJobs');

afterEach(cleanup);

test('the closed bell tracks live counts and waits until open to build display rows', () => {
  const { result, rerender, unmount } = renderHook(
    ({ brand, open }) => useInFlightJobs(brand, open),
    { initialProps: { brand: 'one', open: false } },
  );
  expect(result.current.runningCount).toBe(2);
  expect(channels.has('post_generation_jobs:one')).toBe(true);
  const report = {
    brand_id: 'one',
    job_id: 'report',
    created_at: '2026-10-14T12:00:00Z',
    file_path: null,
    updated_at: null,
    ad_account_id: null,
    error_message: null,
  };
  const bindings = channels.get('report_jobs:one')?.bindings;
  function send(eventType: 'INSERT' | 'UPDATE', status: string) {
    act(() => {
      bindings
        ?.find((b) => b.event === eventType)
        ?.onRow({ ...report, status }, { eventType, old: {} });
    });
  }
  send('INSERT', 'pending');
  expect(result.current.runningCount).toBe(3);
  expect(readDay).not.toHaveBeenCalled();
  expect(starterStateLine).not.toHaveBeenCalled();
  rerender({ brand: 'one', open: true });
  expect(result.current.jobs.map((j) => j.jobId)).toEqual(['report', 'post', 'kit', 'failed']);
  rerender({ brand: 'one', open: false });
  send('UPDATE', 'done');
  expect(result.current.runningCount).toBe(2);
  expect(show).toHaveBeenCalledTimes(1);
  expect(readDay).toHaveBeenCalledTimes(1);
  rerender({ brand: 'one', open: true });
  expect(result.current.jobs.at(-1)?.canDownload).toBe(true);
  rerender({ brand: 'two', open: true });
  expect(result.current.jobs.some((j) => j.source === 'jaina')).toBe(false);
  unmount();
  expect(channels.size).toBe(0);
});
