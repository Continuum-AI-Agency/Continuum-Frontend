import { describe, expect, it } from 'bun:test';
import {
  type AutomationCheck,
  type AutomationDecision,
  type AutomationWatch,
  automationDraftSchema,
} from '@continuum/contracts/scout/agent';
import {
  cadenceToCron,
  cronToCadence,
  decisionCeiling,
  isRefusal,
  newWatchDraft,
  orderedWatches,
  readWatchPrefill,
  waitingDecisionGroups,
  watchHealth,
  watchPrefillHref,
  watchReach,
  withDetector,
  withRender,
} from './watchDraft';

const AD = {
  detector: 'fatigue' as const,
  accountId: 'act_1',
  scope: 'ad' as const,
  entityId: 'ad_9',
  name: 'Morning routine',
};
const draft = newWatchDraft(AD, 'Head start', 'America/New_York');
const UUID = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;

describe('schedule as people say it', () => {
  it('round-trips every cadence the sentence offers', () => {
    for (const days of ['everyday', 'weekdays', 'monday'] as const)
      for (const hour of [0, 8, 23])
        expect(cronToCadence(cadenceToCron({ days, hour }))).toEqual({ days, hour });
    expect(cadenceToCron({ days: 'weekdays', hour: 8 })).toBe('0 8 * * 1-5');
  });

  it('keeps a cron the sentence cannot say as custom, and clamps hours', () => {
    expect(cronToCadence('*/15 * * * *')).toBeNull();
    expect(cronToCadence('0 25 * * *')).toBeNull();
    expect(cadenceToCron({ days: 'everyday', hour: 40 })).toBe('0 23 * * *');
  });
});

describe('prefill from an entry point', () => {
  it('reads back what the ad link wrote', () => {
    const href = watchPrefillHref(AD);
    const params = Object.fromEntries(new URL(href, 'https://x.test').searchParams);
    expect(href.startsWith('/watches?')).toBe(true);
    expect(readWatchPrefill(params)).toEqual(AD);
  });

  it('refuses a partial or inconsistent selection rather than guessing', () => {
    expect(readWatchPrefill({ detector: 'fatigue', account: 'a', scope: 'ad' })).toBeNull();
    expect(
      readWatchPrefill({ ...{ detector: 'x', account: 'a', scope: 'ad', entity: 'e' } }),
    ).toBeNull();
    expect(
      readWatchPrefill({ detector: 'cpl', account: 'a', scope: 'account', entity: 'b' }),
    ).toBeNull();
    expect(
      readWatchPrefill({ detector: 'cpl', account: 'a', scope: 'account', entity: 'a' })?.name,
    ).toBe('a');
  });
});

describe('a new watch', () => {
  it('is "just alert me": a valid draft with no explanation, generation or spend', () => {
    expect(automationDraftSchema.safeParse(draft).success).toBe(true);
    expect(draft).toMatchObject({
      explain: false,
      render: 'off',
      creditsPerCheck: 0,
      cron: '0 8 * * 1-5',
    });
    expect(watchReach(draft)).toBe('alert');
  });

  it('switching to cost per lead drops generation and asks for a limit', () => {
    const generating = { ...withRender(draft, 'approve'), templateKey: 't', creditsPerCheck: 5 };
    const cpl = withDetector(generating, 'cpl');
    expect(cpl).toMatchObject({ detector: 'cpl', render: 'off', creditsPerCheck: 0, threshold: 1 });
    expect(cpl.templateKey).toBeUndefined();
    expect(withDetector(cpl, 'fatigue').threshold).toBeUndefined();
  });

  it('turning generation off clears its template and credits', () => {
    const on = {
      ...withRender(draft, 'auto'),
      templateKey: 't',
      creditsPerCheck: 4,
      creditsPerMonth: 40,
    };
    expect(watchReach(on)).toBe('auto_generate');
    const off = withRender(on, 'off');
    expect(off).toMatchObject({ render: 'off', creditsPerCheck: 0, creditsPerMonth: 0 });
    expect(off.templateKey).toBeUndefined();
    expect(watchReach({ ...draft, explain: true })).toBe('explain');
    expect(watchReach(withRender(draft, 'approve'))).toBe('ask_generate');
  });
});

const watch = (n: number, state: AutomationWatch['state'], name = `W${n}`): AutomationWatch => ({
  id: UUID(n),
  revision: 3,
  brandId: UUID(90),
  ownerId: UUID(91),
  draft: { ...draft, name },
  state,
  nextAt: null,
});
const check = (n: number, at: string, error: string | null): AutomationCheck => ({
  id: UUID(100 + n),
  watchId: UUID(1),
  revision: 3,
  at,
  error,
  scan: error ? null : { checked: 3, skipped: 1, findings: [], issues: [] },
});
const finding = (entityId: string, episode: string) => ({
  entityId,
  assetRevision: 'r1',
  episode,
  kind: 'creative' as const,
  summary: 'Wearing out',
  evidence: {},
  observedAt: '2026-12-15T13:00:00Z',
});
const decision = (
  n: number,
  watchN: number,
  state: AutomationDecision['state'],
  entity = 'ad_9',
) => ({
  id: UUID(200 + n),
  watchId: UUID(watchN),
  revision: 3,
  finding: finding(entity, 'e1'),
  expiresAt: `2026-12-1${n}T00:00:00Z`,
  state,
  receipt: null,
});

describe('the home view', () => {
  it('tells a broken watch from a quiet one, and keeps its last good check', () => {
    const checks = [
      check(1, '2026-12-14T13:00:00Z', null),
      check(2, '2026-12-15T13:00:00Z', 'Reconnect Meta'),
    ];
    const health = watchHealth(checks, UUID(1));
    expect(health.broken).toBe(true);
    expect(health.lastCheck?.error).toBe('Reconnect Meta');
    expect(health.lastSuccess?.at).toBe('2026-12-14T13:00:00Z');
    expect(watchHealth([checks[0]], UUID(1))).toMatchObject({
      broken: false,
      checked: 3,
      skipped: 1,
    });
    expect(watchHealth(checks, UUID(2)).lastCheck).toBeNull();
  });

  it('groups one waiting finding seen by several watches, soonest first', () => {
    const groups = waitingDecisionGroups([
      decision(5, 1, 'waiting'),
      decision(3, 2, 'waiting'),
      decision(4, 1, 'approved'),
      decision(6, 1, 'waiting', 'ad_other'),
    ]);
    expect(groups.map((g) => g.lead.id)).toEqual([UUID(203), UUID(206)]);
    expect(groups[0].also.map((d) => d.id)).toEqual([UUID(205)]);
  });

  it('orders active, paused, then drafts, and hides stopped watches', () => {
    const ordered = orderedWatches([
      watch(1, 'draft'),
      watch(2, 'revoked'),
      watch(3, 'paused'),
      watch(4, 'active'),
    ]);
    expect(ordered.map((w) => w.state)).toEqual(['active', 'paused', 'draft']);
  });

  it('caps an approval at the watch’s per-check credits, zero when it never generates', () => {
    const generating = {
      ...watch(1, 'active'),
      draft: { ...withRender(draft, 'approve'), creditsPerCheck: 6 },
    };
    expect(decisionCeiling(generating)).toBe(6);
    expect(decisionCeiling(watch(1, 'active'))).toBe(0);
    expect(decisionCeiling(undefined)).toBe(0);
  });

  it('reads an activation refusal as issues with no watch', () => {
    expect(isRefusal({ issues: ['Reconnect Meta'], nextRuns: [] })).toBe(true);
    expect(isRefusal({ watches: [watch(1, 'active')], nextRuns: [] })).toBe(false);
    expect(isRefusal({})).toBe(false);
  });
});
