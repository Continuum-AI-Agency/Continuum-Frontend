// Scout's overlay polls only as the fallback (speed lever 4): its rule, alert and pin rows
// arrive on the brand's realtime topic, so while the tail is joined the open overlay does not poll;
// before it joins, after a drop, or on a refused join, it polls every minute as before.

import { afterEach, beforeAll, describe, expect, it, mock } from 'bun:test';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, render } from '@testing-library/react';
import type { ReactNode } from 'react';
import { BRAND_ID } from '../../shell/__fixtures__/canvas';

const COLD_IMPORT_TIMEOUT_MS = 30_000;
mock.module('@/lib/api/http', () => {
  const request = () => new Promise(() => {});
  return { request, http: { request } };
});

let rulesApi: typeof import('./api');
let joined: typeof import('@/lib/live/realtimeJoined');
beforeAll(async () => {
  rulesApi = await import('./api');
  joined = await import('@/lib/live/realtimeJoined');
}, COLD_IMPORT_TIMEOUT_MS);
afterEach(() => {
  cleanup();
  joined.setLiveRealtimeJoined(BRAND_ID, false);
});

function mount(open: boolean) {
  const client = new QueryClient();
  function Probe() {
    rulesApi.useWatchRules(BRAND_ID, open);
    rulesApi.useWatchAlerts(BRAND_ID, open);
    return null;
  }
  const wrap = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );
  render(<Probe />, { wrapper: wrap });
  const intervalOf = (key: readonly unknown[]) =>
    client.getQueryCache().find({ queryKey: key })?.observers[0]?.options.refetchInterval;
  return {
    rules: () => intervalOf(rulesApi.scoutRulesQueryKeys.rules(BRAND_ID)),
    alerts: () => intervalOf(rulesApi.scoutRulesQueryKeys.alerts(BRAND_ID)),
  };
}

describe('the open overlay polls only while realtime is not joined', () => {
  it('polls before the tail joins, stops while joined, polls again after a drop', () => {
    const read = mount(true);
    expect(read.rules()).toBe(60_000);
    expect(read.alerts()).toBe(60_000);
    act(() => joined.setLiveRealtimeJoined(BRAND_ID, true));
    expect(read.rules()).toBe(false);
    expect(read.alerts()).toBe(false);
    act(() => joined.setLiveRealtimeJoined(BRAND_ID, false));
    expect(read.rules()).toBe(60_000);
  });

  it('a closed overlay never polls; another brand joining changes nothing', () => {
    const closed = mount(false);
    expect(closed.rules()).toBe(false);
    cleanup();
    const open = mount(true);
    act(() => joined.setLiveRealtimeJoined('00000000-0000-4000-8000-0000000000b9', true));
    expect(open.rules()).toBe(60_000);
    joined.setLiveRealtimeJoined('00000000-0000-4000-8000-0000000000b9', false);
  });
});

describe('liveRealtimeJoined', () => {
  it('follows the tail', () => {
    expect(joined.liveRealtimeJoined(BRAND_ID)).toBe(false);
    joined.setLiveRealtimeJoined(BRAND_ID, true);
    expect(joined.liveRealtimeJoined(BRAND_ID)).toBe(true);
  });
});
