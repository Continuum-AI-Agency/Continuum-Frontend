// The Sentinel panel against a faked watchman_manage: episodes in words grouped open before
// resolved, open ones ordered by what needs an operator first, delivery receipts behind a toggle, coverage gaps listed, the read-only evaluation,
// the empty state, and nothing at all for a non-staff caller (403).

import { afterEach, describe, expect, it, mock } from 'bun:test';
import type {
  SentinelEpisode,
  SentinelEpisodeList,
  SentinelEvaluation,
} from '@continuum/contracts';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { render } from '@/i18n/__tests__/render';
import { ApiError } from '@/lib/api/errors';

const BRAND = '0f3a3d1e-6b7e-4f52-9e0a-2c9a1d5b7f11';
const NOW = Date.now();
const daysAgo = (days: number) => new Date(NOW - days * 86_400_000).toISOString();

function episode(overrides: Partial<SentinelEpisode>): SentinelEpisode {
  return {
    id: 'ep',
    brand_id: BRAND,
    signal_type: 'onboarding_inactive',
    status: 'open',
    first_seen_at: daysAgo(4),
    detected_at: daysAgo(1),
    resolved_at: null,
    resolve_reason: null,
    value: {},
    evidence_url: 'https://app.trycontinuum.ai/open/planner',
    open_delivery: 'pending',
    resolve_delivery: null,
    hold_reason: null,
    cp_open_candidate_id: null,
    cp_resolved_candidate_id: null,
    cp_mapping: null,
    previous_episode_id: null,
    deliveries: [],
    ...overrides,
  };
}

const DELIVERED = episode({
  id: 'ep-delivered',
  signal_type: 'onboarding_inactive',
  value: { days_inactive: 5, never_seen: false },
  open_delivery: 'delivered',
  cp_open_candidate_id: 'cand1234-5678-90ab',
  deliveries: [
    {
      id: 'r-1',
      phase: 'open',
      attempt: 1,
      reconcile: false,
      idempotency_key: 'k-1',
      outcome: 'timeout',
      candidate_id: null,
      created: null,
      mapping: null,
      error: 'upstream timed out',
      started_at: daysAgo(2),
      finished_at: daysAgo(2),
    },
    {
      id: 'r-2',
      phase: 'open',
      attempt: 2,
      reconcile: true,
      idempotency_key: 'k-1',
      outcome: 'accepted',
      candidate_id: 'cand1234-5678-90ab',
      created: true,
      mapping: 'verified',
      error: null,
      started_at: daysAgo(1),
      finished_at: daysAgo(1),
    },
  ],
});
const HELD = episode({
  id: 'ep-held',
  signal_type: 'meta_connect_stuck',
  first_seen_at: daysAgo(2),
  value: { stuck_reason: 'not_finished', hours_stuck: 30 },
  open_delivery: 'held',
  hold_reason: 'delivery_disabled',
});
const RESOLVED = episode({
  id: 'ep-resolved',
  signal_type: 'connection_broken',
  status: 'resolved',
  first_seen_at: daysAgo(20),
  resolved_at: daysAgo(3),
  resolve_reason: 'aged_out',
  value: { providers: ['meta', 'tiktok'] },
  open_delivery: 'held',
  resolve_delivery: 'skipped',
  hold_reason: 'delivery_disabled',
});
const SIGNALS: SentinelEpisodeList['signals'] = [
  { signal_type: 'onboarding_inactive', supported: true, why: null, cohort: 'new_brands_30d' },
  {
    signal_type: 'creative_awaiting_approval',
    supported: false,
    why: 'No record shows when a client was asked to approve a planner post.',
    cohort: 'all_active',
  },
];
const EVALUATION: SentinelEvaluation = {
  brand_id: BRAND,
  evaluated_at: new Date(NOW).toISOString(),
  delivery_enabled: false,
  signals: [
    {
      signal_type: 'connection_broken',
      supported: true,
      why: null,
      cohort: 'all_active',
      scan: 'failed',
      firing: false,
      value: null,
      transition: 'none',
      resolve_reason: null,
    },
  ],
  planned: [
    {
      phase: 'open',
      signal_type: 'meta_connect_stuck',
      episode_id: null,
      would_send: false,
      hold_reason: 'awaiting_mapping',
      statement: 'Meta connection started and not finished (30 h)',
      category: 'request',
      source_ref: 'https://app.trycontinuum.ai/open/integrations',
      confidence: 0.9,
      idempotency_key: 'plan-1',
    },
  ],
};

let staff = true;
let list: SentinelEpisodeList = {
  brand_id: BRAND,
  delivery_enabled: false,
  signals: SIGNALS,
  episodes: [RESOLVED, HELD, DELIVERED],
};
const sentinelEpisodes = mock(async () => {
  if (!staff) throw new ApiError('needs_staff', 403, 'needs_staff');
  return list;
});
const sentinelEvaluate = mock(async () => EVALUATION);
mock.module('@/lib/watchman/api', () => ({
  manageWatchman: mock(async () => ({})),
  watchmanReads: { sentinelEpisodes, sentinelEvaluate },
  watchmanQueryKeys: {
    all: (b: string) => ['watchman', b],
    part: (b: string, p: string, w?: string) => ['watchman', b, p, w ?? null],
  },
}));

const { SentinelEpisodes } = await import('./SentinelEpisodes');

const mount = () =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <SentinelEpisodes brandId={BRAND} />
    </QueryClientProvider>,
  );

afterEach(() => {
  cleanup();
  staff = true;
  list = { ...list, signals: SIGNALS, episodes: [RESOLVED, HELD, DELIVERED] };
  sentinelEpisodes.mockClear();
  sentinelEvaluate.mockClear();
});

describe('SentinelEpisodes', () => {
  it('shows each episode in words, open before resolved, with its delivery', async () => {
    mount();
    await screen.findByText('Sentinel ops signals');
    const rows = screen.getAllByTestId('sentinel-episode');
    expect(rows.map((r) => r.querySelector('p')?.textContent)).toEqual([
      'Meta connection stuck',
      'No client visit in 3+ days',
      'Connection broken',
    ]);

    const [held, delivered, resolved] = rows as [HTMLElement, HTMLElement, HTMLElement];
    within(held).getByText('Connection started and never finished · stuck for 30 hours');
    within(held).getByText('Held — Live delivery is off');
    expect(within(held).queryByText('Open')).toBeNull();
    within(held).getByText('First seen 2 days ago');

    within(delivered).getByText('5 days without a client visit');
    expect(within(delivered).getByText(/Delivered to Control Plane/).textContent).toContain(
      'cand1234',
    );

    within(resolved).getByText('Resolved — aged out of the first month');
    within(resolved).getByText('Needs sign-in again: Meta, TikTok');
    expect(resolved.textContent).toContain('Resolution:');
    expect(resolved.textContent).toContain('Not sent: the opening was never delivered');
    screen.getByText('Live delivery off');
    expect(screen.queryByTestId('sentinel-attention')).toBeNull();
  });

  it('puts the episodes an operator must act on first and counts them', async () => {
    const failed = episode({
      id: 'ep-failed',
      signal_type: 'connection_broken',
      first_seen_at: daysAgo(6),
      value: { providers: ['google_ads'] },
      open_delivery: 'failed',
    });
    const unreconcilable = episode({
      id: 'ep-unreconcilable',
      signal_type: 'onboarding_inactive',
      first_seen_at: daysAgo(8),
      value: { days_inactive: 8, never_seen: false },
      open_delivery: 'held',
      hold_reason: 'unreconcilable',
    });
    const ambiguous = episode({
      id: 'ep-ambiguous',
      signal_type: 'meta_connect_stuck',
      first_seen_at: daysAgo(1),
      value: { stuck_reason: 'failed', hours_stuck: 3 },
      open_delivery: 'ambiguous',
    });
    list = { ...list, episodes: [DELIVERED, HELD, ambiguous, unreconcilable, failed, RESOLVED] };
    mount();
    const attention = await screen.findByTestId('sentinel-attention');
    expect(attention.textContent).toBe('3 need attention');

    const states = screen
      .getAllByTestId('sentinel-episode')
      .map((row) => row.querySelector('[data-testid="sentinel-delivery"]')?.textContent);
    expect(states).toEqual([
      'Failed, will retry',
      'Held — Needs a manual check in Review',
      'Unconfirmed, reconciling',
      'Held — Live delivery is off',
      expect.stringContaining('Delivered to Control Plane'),
      expect.stringContaining('Opening:'),
    ]);
  });

  it('marks each delivery state with its own icon, not colour alone', async () => {
    const failed = episode({ id: 'ep-f', open_delivery: 'failed' });
    const ambiguous = episode({ id: 'ep-a', open_delivery: 'ambiguous' });
    list = { ...list, episodes: [HELD, failed, ambiguous, DELIVERED] };
    mount();
    await screen.findByText('Sentinel ops signals');
    const icons = screen
      .getAllByTestId('sentinel-episode')
      .map(
        (row) =>
          row.querySelector('[data-testid="sentinel-delivery"] svg')?.getAttribute('class') ?? '',
      );
    const shapes = icons.map((cls) =>
      cls.split(' ').find((c) => /^(icon|lucide)-/.test(c) && c !== 'lucide-icon'),
    );
    expect(new Set(shapes).size).toBe(4);
  });

  it('keeps the delivery receipts behind a toggle', async () => {
    mount();
    const toggle = await screen.findByRole('button', { name: /2 delivery attempts/ });
    expect(screen.queryByText('upstream timed out')).toBeNull();
    fireEvent.click(toggle);
    await screen.findByText('upstream timed out');
    screen.getByText('Timed out');
    screen.getByText('Accepted');
    screen.getByText('(replay)');
    const receipts = screen.getAllByTestId('sentinel-receipt');
    expect(receipts.map((r) => r.querySelector('span')?.textContent)).toEqual([
      'Opening · Attempt 1',
      'Opening · Attempt 2(replay)',
    ]);
    expect(receipts[1]?.textContent).toContain('cand1234');
  });

  it('lists the signals Sentinel cannot measure yet, with why', async () => {
    mount();
    const gaps = await screen.findByRole('region', { name: 'Not measured yet' });
    within(gaps).getByText('Post waiting for client approval');
    expect(gaps.textContent).toContain('No record shows when a client was asked');
    expect(gaps.textContent).not.toContain('No client visit');
  });

  it('shows the empty state when the brand has no episodes', async () => {
    list = { ...list, episodes: [] };
    mount();
    await screen.findByText('No Sentinel signals for this brand.');
    expect(screen.queryAllByTestId('sentinel-episode')).toHaveLength(0);
  });

  it('renders nothing for a caller who is not Continuum staff', async () => {
    staff = false;
    const { container } = mount();
    await waitFor(() => expect(sentinelEpisodes).toHaveBeenCalledTimes(1));
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(container.textContent).toBe('');
    expect(sentinelEpisodes).toHaveBeenCalledTimes(1);
  });

  it('runs a read-only evaluation and shows what would be sent', async () => {
    mount();
    fireEvent.click(await screen.findByRole('button', { name: 'Preview next run' }));
    const result = await screen.findByTestId('sentinel-evaluation');
    expect(sentinelEvaluate).toHaveBeenCalledTimes(1);
    expect(result.textContent).toContain('Nothing was sent.');
    within(result).getByText('Opening · Meta connection stuck');
    within(result).getByText('Would hold — Waiting for account mapping');
    within(result).getByText('Meta connection started and not finished (30 h)');
    within(result).getByText('Could not check: Connection broken');
  });
});
