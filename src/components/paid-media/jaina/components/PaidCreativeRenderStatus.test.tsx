import { afterEach, beforeEach, describe, expect, it, jest, mock } from 'bun:test';
import { act, cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { render } from '@/i18n/__tests__/render';

import { ApiError } from '@/lib/api/errors';
import type { RowBroadcastSubscription } from '@/lib/supabase/realtime';

let subscription: RowBroadcastSubscription;
mock.module('@/lib/client-render/ClientRenderProvider', () => ({
  useClientRenderQueueIfMounted: () => ({ viewerId: 'operator' }),
}));
mock.module('@/lib/supabase/realtime', () => ({
  subscribeToRowBroadcasts: (sub: RowBroadcastSubscription) => {
    subscription = sub;
    return () => {};
  },
}));

const getJobMock = mock(() => Promise.resolve({ job: {} as never }));

mock.module('@/lib/api/clientRenderJobs.client', () => ({
  getClientRenderJob: getJobMock,
}));
mock.module('@/components/chat/media/ChatMedia', () => ({
  ChatMediaCarousel: ({ items }: { items: Array<{ url: string }> }) => (
    <div data-testid="rendered-media">{items.map((item) => item.url).join(',')}</div>
  ),
}));

import { PaidCreativeRenderStatus } from './PaidCreativeRenderStatus';

const renderHandle = {
  render_job_id: '11111111-1111-4111-8111-111111111111',
  brand_id: '22222222-2222-4222-8222-222222222222',
  draft_id: 'draft-1',
  clip_count: 3,
  state: 'awaiting_client_render' as const,
};

const job = (state: string, patch: Record<string, unknown> = {}) =>
  ({
    id: renderHandle.render_job_id,
    brandId: renderHandle.brand_id,
    state,
    progress: 0,
    phase: null,
    resultAssetRefs: [],
    errorMessage: null,
    ...patch,
  }) as never;

describe('PaidCreativeRenderStatus', () => {
  const originalFetch = global.fetch;

  beforeEach(() => {
    cleanup();
    getJobMock.mockReset();
  });

  afterEach(() => {
    jest.useRealTimers();
    global.fetch = originalFetch;
    cleanup();
  });

  it.each([403, 404])('stops on %d until manual retry', async (status) => {
    jest.useFakeTimers();
    getJobMock
      .mockRejectedValueOnce(new ApiError('unavailable', status))
      .mockResolvedValue({ job: job('ready') });
    render(<PaidCreativeRenderStatus render={renderHandle} />);
    await act(async () => {});
    for (let i = 0; i < 10; i++) {
      await act(async () => {
        jest.advanceTimersByTime(3_000);
      });
    }
    expect(getJobMock).toHaveBeenCalledTimes(1);
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
    });
    expect(getJobMock).toHaveBeenCalledTimes(2);
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('reads once in 30 quiet subscribed seconds, falls back on disconnect and stops at completion', async () => {
    jest.useFakeTimers();
    getJobMock.mockResolvedValue({ job: job('ready') });
    render(<PaidCreativeRenderStatus render={renderHandle} />);
    await act(async () => {});
    expect(subscription.topic).toBe('client_render_jobs:operator');
    const join = async () =>
      act(async () => {
        subscription.onStatus?.('SUBSCRIBED');
        await subscription.onSubscribed?.();
      });
    await join();
    getJobMock.mockClear();
    for (let i = 0; i < 10; i++) {
      await act(async () => {
        jest.advanceTimersByTime(3_000);
      });
    }
    expect(getJobMock).toHaveBeenCalledTimes(1);
    const send = (id: string, state: string) =>
      act(async () => {
        for (const binding of subscription.bindings) {
          if (binding.event === 'UPDATE' || binding.event === '*') {
            binding.onRow({ id, state }, { eventType: 'UPDATE', old: {} });
          }
        }
      });
    await send('other', 'completed');
    await send(renderHandle.render_job_id, 'ready');
    expect(getJobMock).toHaveBeenCalledTimes(1);
    await act(async () => subscription.onStatus?.('CLOSED'));
    await act(async () => {
      jest.advanceTimersByTime(3_000);
    });
    expect(getJobMock).toHaveBeenCalledTimes(2);
    await join();
    expect(getJobMock).toHaveBeenCalledTimes(3);
    getJobMock.mockResolvedValue({ job: job('completed') });
    await send(renderHandle.render_job_id, 'completed');
    await act(async () => {
      jest.advanceTimersByTime(300_000);
    });
    await join();
    expect(getJobMock).toHaveBeenCalledTimes(4);
    expect(screen.getByRole('status').textContent).toContain('Completed');
  });

  it('backs off transient failures and resumes fallback after recovery', async () => {
    jest.useFakeTimers();
    getJobMock
      .mockRejectedValueOnce(new ApiError('busy', 503))
      .mockRejectedValueOnce(new ApiError('busy', 503))
      .mockResolvedValue({ job: job('ready') });
    render(<PaidCreativeRenderStatus render={renderHandle} />);
    await act(async () => {});
    const tick = () =>
      act(async () => {
        jest.advanceTimersByTime(3_000);
      });
    await tick();
    await tick();
    expect(getJobMock).toHaveBeenCalledTimes(2);
    await tick();
    expect(screen.queryByRole('alert')).toBeNull();
    await tick();
    expect(getJobMock).toHaveBeenCalledTimes(4);
  });

  it('shows queued while ready and bounded rendering progress while active', async () => {
    getJobMock.mockResolvedValue({
      job: job('rendering', { progress: 4, phase: `Encoding ${'x'.repeat(200)}` }),
    });
    render(<PaidCreativeRenderStatus render={renderHandle} />);

    expect(screen.getByRole('status').textContent).toContain('Queued');
    await waitFor(() => expect(screen.getByRole('status').textContent).toContain('Rendering'));
    expect(screen.getByRole('progressbar').getAttribute('aria-valuenow')).toBe('100');
    expect(screen.getByRole('status').textContent?.length).toBeLessThan(160);
    expect(getJobMock).toHaveBeenCalledWith(
      renderHandle.render_job_id,
      renderHandle.brand_id,
      expect.any(AbortSignal),
    );
  });

  it('signs and renders only completed exact-version Library media', async () => {
    getJobMock.mockResolvedValue({
      job: job('completed', {
        resultAssetIds: ['aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'],
        resultAssetRefs: [
          {
            asset_id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
            version_id: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
          },
        ],
      }),
    });
    global.fetch = mock(() =>
      Promise.resolve({
        ok: true,
        json: () => Promise.resolve({ signedUrl: 'https://signed.test/reel.mp4' }),
      } as Response),
    ) as typeof fetch;

    const finished = mock(() => {});
    const canvasTarget = {
      brand_id: renderHandle.brand_id,
      ad_account_id: 'act_1',
      node_id: 'slot',
      revision: 'a'.repeat(64),
    };
    render(
      <PaidCreativeRenderStatus
        render={{ ...renderHandle, canvas_target: canvasTarget }}
        onCreativeReady={finished}
      />,
    );

    await waitFor(() => expect(screen.getByRole('status').textContent).toContain('Completed'));
    await screen.findByText('https://signed.test/reel.mp4');
    await waitFor(() =>
      expect(finished).toHaveBeenCalledWith(
        expect.objectContaining({
          asset_id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
          canvas_target: canvasTarget,
          format: 'video',
        }),
      ),
    );
    expect(global.fetch).toHaveBeenCalledWith(
      '/api/library/sign',
      expect.objectContaining({
        body: JSON.stringify({
          brandId: renderHandle.brand_id,
          assetId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
          versionId: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
        }),
      }),
    );
  });

  it('surfaces completed media signing failures', async () => {
    getJobMock.mockResolvedValue({
      job: job('completed', {
        resultAssetRefs: [
          {
            asset_id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
            version_id: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
          },
        ],
      }),
    });
    global.fetch = mock(() => Promise.resolve({ ok: false } as Response)) as typeof fetch;

    render(<PaidCreativeRenderStatus render={renderHandle} />);

    expect((await screen.findByRole('alert')).textContent).toBe(
      'Rendered media is temporarily unavailable',
    );
  });

  it('renders bounded terminal failures accessibly', async () => {
    getJobMock.mockResolvedValue({ job: job('failed', { errorMessage: 'x'.repeat(500) }) });
    render(<PaidCreativeRenderStatus render={renderHandle} />);

    await waitFor(() => expect(screen.getByRole('status').textContent).toContain('Failed'));
    expect(screen.getByRole('alert').textContent?.length).toBe(240);
  });
});
