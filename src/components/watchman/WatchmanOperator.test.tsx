// The operator page against a faked watchman_manage: a non-admin sees why, an admin's approve
// sends the decision for that proposal, and the timeline shows each wake's calls and cost.

import { afterEach, describe, expect, it, mock } from 'bun:test';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { render } from '@/i18n/__tests__/render';
import { ApiError } from '@/lib/api/errors';

const BRAND = '0f3a3d1e-6b7e-4f52-9e0a-2c9a1d5b7f11';
const WATCHMAN = {
  id: 'wm-1',
  name: 'Scout',
  kind: 'organic',
  status: 'active',
  timezone: 'America/Mexico_City',
  autonomy: { publish: 'approve' },
  budget: { month_spend_usd: 0.42, budget_usd: 25, state: 'ok' },
  held_reports: 0,
  active_tasks: 0,
  failures_24h: 0,
  unacked_inbox: {},
};
const PROPOSAL = {
  id: 'p-1',
  kind: 'publish',
  tool: 'content_create',
  input: { action: 'approve', draftId: 'd-1' },
  summary: 'Schedule Friday’s reel',
  status: 'pending',
  note: null,
  decided_at: null,
  executed_at: null,
  outcome: null,
  created_at: '2026-11-16T10:00:00Z',
  expires_at: '2026-11-23T10:00:00Z',
};
const WAKE = {
  id: 'w-1',
  reason: 'heartbeat',
  status: 'completed',
  attempt: 1,
  cost_usd: 0.0044,
  note_to_self: null,
  error: null,
  escalation_reason: null,
  wall_ms: 7400,
  created_at: '2026-11-16T09:00:00Z',
  started_at: '2026-11-16T09:00:01Z',
  completed_at: '2026-11-16T09:00:08Z',
  tool_calls: [
    { tool: 'analytics_query', status: 'ok', duration_ms: 812, error_code: null, at: 'a' },
  ],
};

let admin = true;
const sent: Array<Record<string, unknown>> = [];
const manageWatchman = mock(async (_brand: string, input: Record<string, unknown>) => {
  if (!admin) throw new ApiError('needs_role', 403, 'needs_role');
  sent.push(input);
  const results: Record<string, unknown> = {
    status: { watchmen: [WATCHMAN] },
    proposal_list: { proposals: [PROPOSAL] },
    report_list: { reports: [] },
    task_list: { tasks: [] },
    wake_list: { wakes: [WAKE] },
  };
  return results[String(input.action)] ?? {};
});
const read = (action: string) => (brandId: string, watchmanId?: string) =>
  manageWatchman(brandId, { action, watchman_id: watchmanId });
mock.module('@/lib/watchman/api', () => ({
  manageWatchman,
  watchmanReads: {
    status: read('status'),
    proposals: read('proposal_list'),
    reports: read('report_list'),
    tasks: read('task_list'),
    wakes: read('wake_list'),
  },
  watchmanQueryKeys: {
    all: (b: string) => ['watchman', b],
    part: (b: string, p: string, w?: string) => ['watchman', b, p, w ?? null],
  },
}));

const { WatchmanOperator } = await import('./WatchmanOperator');

const mount = () =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <WatchmanOperator brandId={BRAND} />
    </QueryClientProvider>,
  );

afterEach(() => {
  cleanup();
  sent.length = 0;
  admin = true;
});

describe('WatchmanOperator', () => {
  it('tells a non-admin the page is for brand admins', async () => {
    admin = false;
    mount();
    await screen.findByText('Brand admins only');
  });

  it("approves a proposal by its id, and shows each wake's calls and cost", async () => {
    mount();
    await screen.findByText('Schedule Friday’s reel');
    fireEvent.click(screen.getByRole('button', { name: 'Approve' }));
    await waitFor(() =>
      expect(sent).toContainEqual(
        expect.objectContaining({
          action: 'proposal_decide',
          proposal_id: 'p-1',
          decision: 'approve',
          watchman_id: 'wm-1',
        }),
      ),
    );
    const wake = await screen.findByRole('button', { name: /heartbeat/ });
    expect(wake.textContent).toContain('1 call');
    expect(wake.textContent).toContain('$0.0044');
    fireEvent.click(wake);
    await screen.findByText(/analytics_query/);
  });
});

// ── Watches (plan 079) ──────────────────────────────────────────────────────────────────────
// The watches home against an in-memory runAutomation that keeps the Backend's rules: saves land
// in draft at revision+1, every existing mutation must carry the current revision (409
// otherwise), activation answers a capability refusal with issues and no watch, and a non-owner
// gets 403. The screens are driven the way a brand admin would: from an ad's prefill and from a
// blank start.

type Cmd = Record<string, unknown> & { op: string };
const AD_PREFILL = {
  detector: 'fatigue' as const,
  accountId: 'act_1',
  scope: 'ad' as const,
  entityId: 'ad_9',
  name: 'Morning routine',
};
const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const FINDING = {
  entityId: 'ad_9',
  assetRevision: 'r1',
  episode: 'ep-1',
  kind: 'creative',
  summary: 'Morning routine is losing viewers in the first three seconds',
  evidence: { hook_rate_this_week: 0.24, hook_rate_last_week: 0.32 },
  observedAt: '2026-12-15T13:00:00Z',
};

const backend = {
  owner: true,
  refuseActivation: false,
  catalogUnavailable: false,
  watches: [] as Array<Record<string, unknown>>,
  checks: [] as Array<Record<string, unknown>>,
  decisions: [] as Array<Record<string, unknown>>,
  sent: [] as Cmd[],
};
function resetBackend() {
  backend.owner = true;
  backend.refuseActivation = false;
  backend.catalogUnavailable = false;
  backend.watches = [];
  backend.checks = [];
  backend.decisions = [];
  backend.sent = [];
}
function storedWatch(n: number, state: string, draft: Record<string, unknown>) {
  return {
    id: uuid(n),
    revision: 1,
    brandId: BRAND,
    ownerId: uuid(77),
    draft,
    state,
    nextAt: state === 'active' ? '2026-12-17T13:00:00Z' : null,
  };
}
// The wire is JSON: a reply never shares objects with the fake's own state.
const runAutomation = mock(async (brand: string, cmd: Cmd) =>
  structuredClone(await answer(brand, structuredClone(cmd))),
);
async function answer(_brand: string, cmd: Cmd): Promise<unknown> {
  if (!backend.owner) throw new ApiError('Only a current brand admin can manage watches.', 403);
  backend.sent.push(cmd);
  const find = () => backend.watches.find((w) => w.id === cmd.watchId);
  const bump = (w: Record<string, unknown>, patch: Record<string, unknown>) => {
    Object.assign(w, patch, { revision: Number(w.revision) + 1 });
    return { watches: [w] };
  };
  switch (cmd.op) {
    case 'dashboard':
      return { watches: backend.watches, checks: backend.checks, decisions: backend.decisions };
    case 'capabilities':
      if (backend.catalogUnavailable) throw new ApiError('Forbidden', 403);
      return {
        catalog: {
          scopes: [
            { accountId: 'act_1', scope: 'account', entityId: 'act_1', name: 'US prospecting' },
            { accountId: 'act_1', scope: 'ad', entityId: 'ad_9', name: 'Morning routine' },
          ],
          templates: [{ key: 'summer', name: 'Summer demo' }],
          issues: [],
        },
        issues: [],
      };
    case 'simulate':
      return {
        preview: {
          checked: 18,
          skipped: 4,
          findings: [FINDING],
          issues: ['4 mornings had no data'],
        },
        issues: [],
        nextRuns: [],
      };
    case 'validate':
      return {
        issues: [],
        nextRuns: ['2026-12-16T13:00:00Z', '2026-12-17T13:00:00Z', '2026-12-18T13:00:00Z'],
      };
    case 'history':
      return {
        watches: [find()],
        checks: backend.checks.filter((c) => c.watchId === cmd.watchId),
        decisions: backend.decisions.filter((d) => d.watchId === cmd.watchId),
      };
    case 'save': {
      if (!cmd.watchId) {
        const created = storedWatch(backend.watches.length + 1, 'draft', cmd.draft as never);
        backend.watches.push(created);
        return { watches: [created], issues: [] };
      }
      break;
    }
  }
  const watch = find();
  if (!watch || watch.revision !== cmd.revision) throw new ApiError('changed', 409);
  switch (cmd.op) {
    case 'save':
      return bump(watch, { draft: cmd.draft, state: 'draft' });
    case 'activate':
      if (backend.refuseActivation)
        return { issues: ['Reconnect Meta to check this ad'], nextRuns: [] };
      return { ...bump(watch, { state: 'active', nextAt: '2026-12-16T13:00:00Z' }), nextRuns: [] };
    case 'pause':
      return bump(watch, { state: 'paused', nextAt: null });
    case 'revoke':
      return bump(watch, { state: 'revoked', nextAt: null });
    case 'check':
      return { watches: [watch] };
    case 'approve':
    case 'reject': {
      const decision = backend.decisions.find((d) => d.id === cmd.decisionId);
      if (decision?.state !== 'waiting') throw new ApiError('changed', 409);
      decision.state = cmd.op === 'approve' ? 'approved' : 'rejected';
      return { watches: [watch] };
    }
    case 'duplicate': {
      const copy = storedWatch(backend.watches.length + 1, 'draft', {
        ...(watch.draft as object),
        render: 'off',
        explain: false,
        creditsPerCheck: 0,
        creditsPerMonth: 0,
      });
      backend.watches.push(copy);
      return { watches: [copy] };
    }
  }
  throw new Error(`unexpected op ${cmd.op}`);
}
mock.module('@/lib/watchman/automation', () => ({
  runAutomation,
  automationQueryKeys: {
    all: (b: string) => ['watchman-automation', b],
    dashboard: (b: string) => ['watchman-automation', b, 'dashboard'],
    capabilities: (b: string) => ['watchman-automation', b, 'capabilities'],
    history: (b: string, w: string) => ['watchman-automation', b, 'history', w],
  },
}));

const { WatchesHome } = await import('./WatchesHome');

const mountWatches = (prefill: typeof AD_PREFILL | null = null) =>
  render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      <WatchesHome brandId={BRAND} prefill={prefill} />
    </QueryClientProvider>,
  );
const sentOps = () => backend.sent.map((c) => c.op);
const generatingDraft = {
  name: 'Head start on fatigue · Morning routine',
  detector: 'fatigue',
  accountId: 'act_1',
  scope: 'ad',
  entityId: 'ad_9',
  timezone: 'America/New_York',
  cron: '0 8 * * 1-5',
  explain: true,
  render: 'approve',
  templateKey: 'summer',
  variations: 2,
  creditsPerCheck: 6,
  creditsPerMonth: 60,
};

describe('Watches', () => {
  afterEach(() => {
    cleanup();
    resetBackend();
  });

  it('tells someone who is not a brand owner or admin why, instead of an empty list', async () => {
    backend.owner = false;
    mountWatches();
    await screen.findByText('Only brand owners and admins manage watches');
    expect(screen.queryByText('Your watches')).toBeNull();
  });

  it('starts from an ad as "just alert me", replays recent data without side effects, then turns on against the saved revision', async () => {
    mountWatches(AD_PREFILL);
    const name = (await screen.findByLabelText('Name')) as HTMLInputElement;
    expect(name.value).toBe('Head start on fatigue · Morning routine');
    // Every bold phrase is a named control a keyboard or screen reader reaches.
    for (const label of [
      'What to watch for',
      'Which account, ad set or ad',
      'Which days',
      'What time',
      'Time zone',
      'What to tell you',
      'New versions',
    ])
      expect(screen.getByRole('combobox', { name: label })).toBeTruthy();
    expect(screen.getByText(/Never changes your ads, budget or audiences/)).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Try on recent data' }));
    await screen.findByText('We could check 18 of 22 times. It would have flagged 1 time.');
    expect(screen.getByText(FINDING.summary)).toBeTruthy();
    expect(screen.getByText('4 mornings had no data')).toBeTruthy();
    const simulate = backend.sent.find((c) => c.op === 'simulate');
    expect(simulate?.draft).toMatchObject({
      entityId: 'ad_9',
      scope: 'ad',
      render: 'off',
      explain: false,
    });
    expect(backend.watches).toHaveLength(0);

    fireEvent.click(screen.getByRole('button', { name: 'Review and turn on' }));
    await screen.findByText('Next three checks');
    expect(screen.getByTestId('watch-reach').textContent).toBe(
      'Send you an alert in Continuum. Nothing else.',
    );
    expect(screen.getByText('Nothing. It only reads and alerts.')).toBeTruthy();
    expect(screen.getByText('Delivery and performance data for Morning routine.')).toBeTruthy();
    expect(screen.getByText('You, in Continuum.')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Turn on' }));
    await waitFor(() => expect(sentOps()).toContain('activate'));
    const save = backend.sent.find((c) => c.op === 'save');
    const activate = backend.sent.find((c) => c.op === 'activate');
    expect(save?.watchId).toBeUndefined();
    expect(activate).toMatchObject({ watchId: uuid(1), revision: 1 });
    // It opens the watch it just turned on, on its history.
    await screen.findByRole('tab', { name: 'What happened' });
    await screen.findByText('It has not checked yet.');
    expect(backend.watches[0]).toMatchObject({ state: 'active', revision: 2 });
  });

  it('keeps editing and saving available when the reviewed name changes', async () => {
    backend.watches = [storedWatch(1, 'draft', generatingDraft)];
    mountWatches();
    fireEvent.click(await screen.findByRole('button', { name: /Head start on fatigue/ }));
    fireEvent.click(await screen.findByRole('tab', { name: 'Settings' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Review and turn on' }));
    await screen.findByRole('button', { name: 'Turn on' });
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'New name' } });
    fireEvent.click(await screen.findByRole('button', { name: 'Save draft' }));
    await screen.findByText('It has not checked yet.');
    expect(backend.watches[0]).toMatchObject({ draft: { name: 'New name' }, revision: 2 });
  });

  it('keeps an activation refusal visible after saving an existing watch', async () => {
    backend.refuseActivation = true;
    backend.watches = [storedWatch(1, 'draft', generatingDraft)];
    mountWatches();
    fireEvent.click(await screen.findByRole('button', { name: /Head start on fatigue/ }));
    fireEvent.click(await screen.findByRole('tab', { name: 'Settings' }));
    fireEvent.change(await screen.findByLabelText('Name'), { target: { value: 'Edited' } });
    fireEvent.click(screen.getByRole('button', { name: 'Review and turn on' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Turn on' }));
    await screen.findByText('Reconnect Meta to check this ad');
    expect(backend.watches[0]).toMatchObject({ state: 'draft', revision: 2 });
  });

  it('retries a failed catalog without telling the user to connect an account', async () => {
    backend.catalogUnavailable = true;
    mountWatches();
    const retry = await screen.findByRole('button', { name: 'Try again' });
    expect(screen.queryByText(/Connect a Meta ad account/)).toBeNull();
    backend.catalogUnavailable = false;
    fireEvent.click(retry);
    await waitFor(() =>
      expect((screen.getByRole('button', { name: 'New watch' }) as HTMLButtonElement).disabled).toBe(false),
    );
  });

  it('shows a capability refusal on the turn-on step and leaves the watch a saved draft', async () => {
    backend.refuseActivation = true;
    mountWatches(AD_PREFILL);
    fireEvent.click(await screen.findByRole('button', { name: 'Review and turn on' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Turn on' }));
    await screen.findByText('Reconnect Meta to check this ad');
    expect(backend.watches[0]).toMatchObject({ state: 'draft', revision: 1 });
    expect((screen.getByRole('button', { name: 'Turn on' }) as HTMLButtonElement).disabled).toBe(
      true,
    );
  });

  it('puts decisions first and approves one with its watch’s current revision and the firm credit ceiling', async () => {
    backend.watches = [
      { ...storedWatch(1, 'active', generatingDraft), revision: 4 },
      storedWatch(2, 'active', { ...generatingDraft, name: 'Second look' }),
    ];
    backend.decisions = [
      {
        id: uuid(301),
        watchId: uuid(1),
        revision: 4,
        finding: FINDING,
        expiresAt: '2026-12-18T00:00:00Z',
        state: 'waiting',
        receipt: null,
      },
      {
        id: uuid(302),
        watchId: uuid(2),
        revision: 1,
        finding: FINDING,
        expiresAt: '2026-12-19T00:00:00Z',
        state: 'waiting',
        receipt: null,
      },
    ];
    mountWatches();
    await screen.findByText('1 decision waiting');
    expect(screen.getByText('also seen by 1 other watch')).toBeTruthy();
    expect(
      screen.getByText(/Approving prepares 2 drafts and spends at most 6 creative credits/),
    ).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Generate 2 drafts' }));
    await waitFor(() =>
      expect(backend.sent).toContainEqual({
        op: 'approve',
        watchId: uuid(1),
        revision: 4,
        decisionId: uuid(301),
      }),
    );
    // The answered finding leaves the queue; the other watch's copy of it is still its own.
    await waitFor(() => expect(screen.queryByText('also seen by 1 other watch')).toBeNull());
    expect(backend.decisions.map((d) => d.state)).toEqual(['approved', 'waiting']);
    expect(screen.getByRole('article', { name: 'Decision from Second look' })).toBeTruthy();
  });

  it('tells a broken watch from a quiet one and pauses a row by its revision', async () => {
    backend.watches = [
      storedWatch(1, 'active', { ...generatingDraft, name: 'Morning watch' }),
      storedWatch(2, 'active', { ...generatingDraft, name: 'Quiet watch' }),
    ];
    backend.checks = [
      {
        id: uuid(401),
        watchId: uuid(1),
        revision: 1,
        at: '2026-12-15T13:00:00Z',
        scan: null,
        error: 'Couldn’t check 3 ads. Reconnect Meta.',
      },
      {
        id: uuid(402),
        watchId: uuid(2),
        revision: 1,
        at: '2026-12-15T13:00:00Z',
        scan: { checked: 5, skipped: 0, findings: [], issues: [] },
        error: null,
      },
    ];
    mountWatches();
    await screen.findByText('Morning watch could not check: Couldn’t check 3 ads. Reconnect Meta.');
    const quiet = screen.getByRole('button', { name: /Quiet watch/ });
    expect(quiet.textContent).toContain('All quiet');
    expect(quiet.textContent).toContain('checked 5 of 5');
    fireEvent.click(screen.getAllByRole('button', { name: 'Pause' })[1]);
    await waitFor(() =>
      expect(backend.sent).toContainEqual({ op: 'pause', watchId: uuid(2), revision: 1 }),
    );
  });

  it('opens a watch’s history with evidence and receipt, and stops it only after confirming', async () => {
    backend.watches = [storedWatch(1, 'active', generatingDraft)];
    backend.checks = [
      {
        id: uuid(401),
        watchId: uuid(1),
        revision: 1,
        at: '2026-12-15T13:00:00Z',
        scan: { checked: 3, skipped: 1, findings: [FINDING], issues: [] },
        error: null,
      },
    ];
    backend.decisions = [
      {
        id: uuid(301),
        watchId: uuid(1),
        revision: 1,
        finding: FINDING,
        expiresAt: '2026-12-18T00:00:00Z',
        state: 'settled',
        receipt: {
          status: 'completed',
          detail: 'Two openings saved to US refreshes',
          credits: 6,
          assetIds: ['a1', 'a2'],
        },
      },
    ];
    mountWatches();
    fireEvent.click(await screen.findByRole('button', { name: /Head start on fatigue/ }));
    await screen.findByText('Two openings saved to US refreshes');
    expect(screen.getByText('Completed · 6 credits')).toBeTruthy();
    expect(screen.getByText('2 files saved.')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Open Library 1' }).getAttribute('href')).toBe(
      '/library?assetId=a1',
    );
    expect(screen.getByRole('link', { name: 'Open Library 2' }).getAttribute('href')).toBe(
      '/library?assetId=a2',
    );
    expect(screen.getByText('1 finding')).toBeTruthy();
    expect(screen.getByText('hook_rate_last_week')).toBeTruthy();

    const confirm = mock(() => false);
    window.confirm = confirm;
    fireEvent.click(screen.getByRole('button', { name: 'Stop watching' }));
    expect(confirm).toHaveBeenCalled();
    expect(sentOps()).not.toContain('revoke');
    window.confirm = mock(() => true);
    fireEvent.click(screen.getByRole('button', { name: 'Stop watching' }));
    await waitFor(() =>
      expect(backend.sent).toContainEqual({ op: 'revoke', watchId: uuid(1), revision: 1 }),
    );
  });

  it('duplicates into a spend-free draft and opens its settings', async () => {
    backend.watches = [storedWatch(1, 'active', generatingDraft)];
    mountWatches();
    fireEvent.click(await screen.findByRole('button', { name: /Head start on fatigue/ }));
    fireEvent.click(await screen.findByRole('button', { name: 'Duplicate' }));
    await waitFor(() => expect(backend.watches).toHaveLength(2));
    await screen.findByRole('button', { name: 'Review and turn on' });
    expect(backend.watches[1]).toMatchObject({
      state: 'draft',
      draft: { render: 'off', creditsPerCheck: 0 },
    });
  });

  it('starts a blank watch from a familiar request and shows the unsupported ones as unavailable', async () => {
    mountWatches();
    expect(await screen.findAllByText('Not available as a watch yet.')).toHaveLength(2);
    const fatigue = await screen.findByRole('button', {
      name: /Prepare replacements for tired ads/,
    });
    await waitFor(() => expect((fatigue as HTMLButtonElement).disabled).toBe(false));
    fireEvent.click(fatigue);
    const name = (await screen.findByLabelText('Name')) as HTMLInputElement;
    expect(name.value).toBe('Head start on fatigue · US prospecting');
    fireEvent.click(screen.getByRole('button', { name: 'Save draft' }));
    await waitFor(() => expect(backend.watches).toHaveLength(1));
    expect(backend.watches[0]).toMatchObject({
      state: 'draft',
      draft: { scope: 'account', accountId: 'act_1', entityId: 'act_1' },
    });
  });

  it('a stale revision is refused with a refresh hint, not silently retried', async () => {
    backend.watches = [storedWatch(1, 'active', generatingDraft)];
    mountWatches();
    const pause = await screen.findByRole('button', { name: 'Pause' });
    backend.watches[0].revision = 9;
    fireEvent.click(pause);
    await waitFor(() => expect(sentOps().filter((op) => op === 'pause')).toHaveLength(1));
    expect(backend.sent.find((c) => c.op === 'pause')).toMatchObject({ revision: 1 });
    expect(backend.watches[0].state).toBe('active');
  });
});
