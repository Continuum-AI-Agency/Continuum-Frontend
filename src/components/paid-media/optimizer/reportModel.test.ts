import { describe, expect, it } from 'bun:test';
import type { CycleRunReport, PortfolioListItem } from '@continuum/contracts';
import { FreezeReasonSchema } from '@continuum/contracts';
import test1Google from './__fixtures__/optimizer-status-test1-google.json';
import { entityOf } from './entityNoun';

import {
  actionRoute,
  applyModePill,
  CREATIVE_RECOMMENDATION_KINDS,
  CREATIVE_REQUEST_KINDS,
  confidenceBand,
  conversionVolume,
  creativeBriefForRec,
  deliveryLabel,
  firstCycleState,
  freezeLabel,
  hasPendingWork,
  isExecutable,
  measuredCpa,
  notImplementedMessage,
  parseReport,
  partitionHeldItems,
  pendingWorkCount,
  recommendationActionCopy,
  recommendationLabel,
  upperBoundNote,
} from './reportModel';

describe('pending work spans two stores, and the queue must count both', () => {
  const portfolio = (over: Partial<PortfolioListItem>): PortfolioListItem =>
    ({ pending_recommendations: 0, pending_budget_moves: 0, ...over }) as PortfolioListItem;

  it('counts a budget-move-only portfolio as having work', () => {
    // The live shape that vanished from the Actions queue: cycle_items had two approvable
    // moves, optimizer.recommendations had nothing.
    expect(pendingWorkCount(portfolio({ pending_budget_moves: 2 }))).toBe(2);
  });

  it('sums both stores rather than picking one', () => {
    expect(
      pendingWorkCount(portfolio({ pending_recommendations: 3, pending_budget_moves: 2 })),
    ).toBe(5);
  });

  it('is zero only when neither store has work', () => {
    expect(pendingWorkCount(portfolio({}))).toBe(0);
  });
});

describe('a null cycle report means four different things', () => {
  const base = { isSuccess: true, isError: false, hasRun: false, pollExpired: false };

  it('calls a failed read an error, never a first-cycle wait', () => {
    // The reported bug: ALEIRA / FORMULARIOS showed "Scoring your first cycle…" forever with
    // five days of persisted runs, because a failed read and a new portfolio both produce
    // latest_run === null.
    expect(firstCycleState({ ...base, isSuccess: false, isError: true })).toBe('error');
  });

  it('waits on nothing while the read is still in flight', () => {
    expect(firstCycleState({ ...base, isSuccess: false })).toBe('none');
  });

  it('waits when the read succeeded and the portfolio genuinely has no cycle', () => {
    expect(firstCycleState(base)).toBe('waiting');
  });

  it('stops waiting once a run exists', () => {
    expect(firstCycleState({ ...base, hasRun: true })).toBe('none');
  });

  it('stops waiting on a SKIPPED cycle, which can never produce a run', () => {
    expect(firstCycleState({ ...base, runStatus: 'skipped' })).toBe('none');
  });

  it('reports a stall once the poll window lapses instead of spinning unattended', () => {
    expect(firstCycleState({ ...base, pollExpired: true })).toBe('stalled');
  });

  it('lets an error win over a lapsed poll', () => {
    expect(firstCycleState({ ...base, isError: true, pollExpired: true })).toBe('error');
  });
});

describe('pause is an executable ad-set write, not an advisory', () => {
  it('labels a pause recommendation as the write it authorizes', () => {
    // The app pauses the ad set on Meta through the audited drain, so the label names it.
    expect(recommendationLabel('pause').label).toBe('Pause ad set');
  });

  it('gives a pause row a "Pause ad set" action with no advisory', () => {
    const copy = recommendationActionCopy('pause');
    expect(copy.approveLabel).toBe('Pause ad set');
    expect(copy.advisory).toBeNull();
  });

  it('keeps "Approve" (no advisory) for fatigue kinds that DO open a renewal task', () => {
    for (const kind of ['creative_refresh', 'audience_expand']) {
      const copy = recommendationActionCopy(kind);
      expect(copy.approveLabel).toBe('Approve');
      expect(copy.advisory).toBeNull();
    }
  });
});

describe('actionRoute — which drain a rec kind executes through', () => {
  it('routes a pause to the audited ad-set status drain', () => {
    expect(actionRoute('pause')).toBe('pause');
  });

  it('routes fatigue kinds (and unknown kinds) to the renewal-task path', () => {
    expect(actionRoute('creative_refresh')).toBe('fatigue');
    expect(actionRoute('audience_expand')).toBe('fatigue');
    expect(actionRoute('some_future_kind')).toBe('fatigue');
  });

  it('routes the creative-request kinds to the creative path', () => {
    expect(actionRoute('variate_creative')).toBe('creative');
    expect(actionRoute('seed_experiment')).toBe('creative');
  });

  it('still hides pause_ad — found, but no single-ad pause drain yet', () => {
    expect(actionRoute('pause_ad')).toBe('hidden');
  });
});

describe('freezeLabel', () => {
  it('returns null when the item was not held (budget actually moved)', () => {
    expect(freezeLabel(null)).toBeNull();
    expect(freezeLabel(undefined)).toBeNull();
  });
  it('labels each freeze reason as a distinct Held state', () => {
    expect(freezeLabel('no_conversions')?.label).toBe('Held · no conversion signal');
    expect(freezeLabel('missing_window')?.label).toBe('Held · incomplete data');
    expect(freezeLabel('unsupported_budget')?.label).toBe('Held · CBO/lifetime');
    expect(freezeLabel('no_own_budget')?.label).toBe('Held · no budget of its own');
    expect(freezeLabel('no_declared_objective')?.label).toBe('Held · no declared goal');
  });
  it('distinguishes no_own_budget from the campaign-level unsupported_budget', () => {
    // Both are zero-budget ad sets, and the operator's next action differs: one needs an
    // ad-set budget created, the other has a budget already — on the campaign.
    expect(freezeLabel('no_own_budget')?.hint).not.toBe(freezeLabel('unsupported_budget')?.hint);
    expect(freezeLabel('no_own_budget')?.hint).toContain('boosted');
  });
  it('falls back to a generic Held for an unknown loose reason', () => {
    expect(freezeLabel('some_future_reason')?.label).toBe('Held');
  });
  it('has a real label for EVERY reason in the contracts union — none degrade to bare "Held"', () => {
    // The drift fence. A reason added to the contracts enum without a case here renders as an
    // unexplained "Held", which tells an operator nothing about why their budget did not move.
    for (const reason of FreezeReasonSchema.options) {
      const rendered = freezeLabel(reason);
      expect(rendered).not.toBeNull();
      expect(rendered?.label).not.toBe('Held');
      expect(rendered?.hint.length).toBeGreaterThan(0);
    }
  });
});

describe('parseReport', () => {
  it('returns null for a null report', () => {
    expect(parseReport(null)).toBeNull();
    expect(parseReport(undefined)).toBeNull();
  });

  it('narrows a well-formed loose report into typed rows', () => {
    const parsed = parseReport({
      portfolio: {
        id: '11111111-1111-4111-8111-111111111111',
        name: 'P',
        mode: 'balanced',
        apply_mode: 'recommend',
        status: 'active',
      },
      latest_run: {
        id: '22222222-2222-4222-8222-222222222222',
        cycle_ts: '2026-07-05T00:00:00Z',
        mode: 'balanced',
        confidence: { band: 'high', score: 0.86 },
      },
      latest_items: [
        {
          adset_id: 'a1',
          current_budget: 100,
          final_budget: 120,
          change_abs: 20,
          change_pct: 0.2,
          diagnostics: { ci: { cpa: 29, lo: 26, hi: 33, events: 410 } },
        },
      ],
      recommendations: [
        {
          id: '33333333-3333-4333-8333-333333333333',
          adset_id: 'a2',
          kind: 'pause',
          trigger: 'P2_sustained_poor',
          severity: 'high',
          reason: 'CPA high',
          status: 'pending',
        },
      ],
      history: [],
    });

    expect(parsed).not.toBeNull();
    expect(parsed?.latest_items[0]?.diagnostics?.ci?.cpa).toBe(29);
    expect(parsed?.recommendations[0]?.kind).toBe('pause');
    expect(parsed?.latest_run?.confidence?.band).toBe('high');
  });

  it('drops only the malformed row, and counts it', () => {
    // recommendations[0] is missing the required `id`. It goes; nothing else does.
    const parsed = parseReport({
      portfolio: null,
      latest_run: null,
      latest_items: [],
      recommendations: [{ adset_id: 'x' } as never],
      history: [],
    });
    expect(parsed?.recommendations).toEqual([]);
    expect(parsed?.droppedRows).toBe(1);
  });

  // The failure mode that blanked real portfolios: ONE row that fails its schema used to throw
  // away the run, every item, every recommendation and the stored brief, and the page then
  // rendered a healthy portfolio as "Scoring your first cycle" / "Nothing worth changing today".
  it('keeps the run, the recommendations and the brief when one item row is bad', () => {
    const warn = console.warn;
    const warnings: unknown[][] = [];
    console.warn = (...args: unknown[]) => {
      warnings.push(args);
    };
    try {
      const parsed = parseReport({
        portfolio: {
          id: '11111111-1111-4111-8111-111111111111',
          name: 'Lead forms',
          mode: 'balanced',
          apply_mode: 'autopilot',
          status: 'active',
        },
        latest_run: {
          id: '22222222-2222-4222-8222-222222222222',
          cycle_ts: '2026-09-25T19:03:03Z',
          mode: 'balanced',
        },
        latest_items: [
          { adset_id: 'bad', current_budget: 'ten' },
          {
            adset_id: 'good',
            current_budget: 100,
            final_budget: 90,
            change_abs: -10,
            change_pct: -0.1,
          },
        ],
        recommendations: [
          {
            id: '33333333-3333-4333-8333-333333333333',
            adset_id: 'a2',
            kind: 'pause',
            trigger: 'P2_sustained_poor',
            severity: 'high',
            reason: 'CPA high',
            status: 'pending',
          },
        ],
        history: [],
        hero_brief: {
          id: '44444444-4444-4444-8444-444444444444',
          portfolio_id: '11111111-1111-4111-8111-111111111111',
          brand_id: '55555555-5555-4555-8555-555555555555',
          utc_day: '2026-09-25',
          status: 'ready',
          created_at: '2026-09-25T19:04:39Z',
          updated_at: '2026-09-25T19:04:46Z',
        },
      });
      expect(parsed?.portfolio?.name).toBe('Lead forms');
      expect(parsed?.latest_run).not.toBeNull();
      expect(parsed?.latest_items.map((item) => item.adset_id)).toEqual(['good']);
      expect(parsed?.recommendations).toHaveLength(1);
      expect(parsed?.hero_brief).not.toBeNull();
      expect(parsed?.droppedRows).toBe(1);
      const logged = JSON.stringify(warnings);
      expect(logged).toContain('latest_items[0]');
      expect(logged).toContain('11111111-1111-4111-8111-111111111111');
    } finally {
      console.warn = warn;
    }
  });

  it('reports no dropped rows on a clean report', () => {
    const parsed = parseReport({
      portfolio: null,
      latest_run: null,
      latest_items: [],
      recommendations: [],
      history: [],
    });
    expect(parsed?.droppedRows).toBe(0);
  });
});

describe('confidenceBand', () => {
  it('maps known bands to variants', () => {
    expect(confidenceBand('high')).toEqual({ variant: 'success', label: 'High' });
    expect(confidenceBand('LOW')).toEqual({ variant: 'destructive', label: 'Low' });
    expect(confidenceBand('medium')).toEqual({ variant: 'secondary', label: 'Medium' });
  });

  it('defaults unknown/empty bands to medium', () => {
    expect(confidenceBand(null).label).toBe('Medium');
    expect(confidenceBand(undefined).variant).toBe('secondary');
  });
});

describe('recommendationLabel', () => {
  it('maps known kinds', () => {
    expect(recommendationLabel('pause').label).toBe('Pause ad set');
    expect(recommendationLabel('creative_refresh').label).toBe('Refresh creative');
    expect(recommendationLabel('audience_expand').label).toBe('Expand audience');
  });

  it('humanizes unknown kinds', () => {
    expect(recommendationLabel('some_new_kind').label).toBe('some new kind');
  });
});

describe('applyModePill', () => {
  it('maps the three autonomy tiers to short labeled identifiers', () => {
    expect(applyModePill('observe')).toEqual({
      label: 'Observe',
      variant: 'muted',
      indicator: 'info',
    });
    expect(applyModePill('recommend')?.label).toBe('Recommend');
    expect(applyModePill('recommend')?.variant).toBe('violet');
    expect(applyModePill('autopilot')?.label).toBe('Autopilot');
    expect(applyModePill('autopilot')?.variant).toBe('success');
    expect(applyModePill('yolo')).toBeNull();
  });
});

describe('partitionHeldItems', () => {
  const items = [
    { adset_id: 'a', apply_status: 'held' as const },
    { adset_id: 'b', apply_status: 'approved_pending' as const },
    { adset_id: 'c', apply_status: 'applied' as const },
    { adset_id: 'd', apply_status: 'failed' as const },
    { adset_id: 'e', apply_status: null },
    { adset_id: 'f' },
  ];

  it('surfaces only the two states that need a human', () => {
    const { held, approved } = partitionHeldItems(items);
    expect(held.map((i) => i.adset_id)).toEqual(['a']);
    expect(approved.map((i) => i.adset_id)).toEqual(['b']);
  });

  it('never treats an applied, failed, skipped or unset item as awaiting approval', () => {
    // A guardrail hold is the ONLY thing that strands a scored change; everything else has
    // already resolved. Mis-classifying here would offer to re-apply a written budget.
    const { held, approved } = partitionHeldItems(
      items.filter((i) => i.apply_status !== 'held' && i.apply_status !== 'approved_pending'),
    );
    expect(held).toHaveLength(0);
    expect(approved).toHaveLength(0);
  });
});

describe('creative-level recommendations', () => {
  it('labels each creative kind as being about ONE AD, not the ad set', () => {
    expect(recommendationLabel('pause_ad').label).toBe('Pause this ad');
    expect(recommendationLabel('variate_creative').label).toBe('Make variations of the winner');
    expect(recommendationLabel('seed_experiment').label).toContain('add variants');
  });

  it('makes the creative-request kinds executable — approving opens a request', () => {
    // variate_creative / seed_experiment now graduate: approving one opens a creative
    // request (a tracked task, or a generation job when autogen is on).
    expect(isExecutable('variate_creative')).toBe(true);
    expect(isExecutable('seed_experiment')).toBe(true);
    expect(actionRoute('variate_creative')).toBe('creative');
    expect(actionRoute('seed_experiment')).toBe('creative');
  });

  it('keeps pause_ad NOT executable — there is no single-ad pause drain yet', () => {
    // Pausing ONE ad (not the whole ad set) has no drain, so approving it would do nothing
    // and leave a burning ad running while the queue looked handled.
    expect(isExecutable('pause_ad')).toBe(false);
    expect(actionRoute('pause_ad')).toBe('hidden');
  });

  it('keeps the kinds that DO work executable — this guard must not over-reach', () => {
    expect(isExecutable('creative_refresh')).toBe(true);
    expect(isExecutable('audience_expand')).toBe(true);
    expect(isExecutable('pause')).toBe(true); // the ad-set pause is a real, audited Meta write
  });

  it('pause_ad still says out loud that it cannot act, instead of implying it did', () => {
    const { advisory } = recommendationActionCopy('pause_ad');
    expect(advisory).toContain('Not built yet');
    expect(advisory).not.toMatch(/wired up/i);
    expect(notImplementedMessage('pause_ad')).toMatch(/not built yet/i);
    expect(notImplementedMessage('pause_ad')).toContain('pause it in Meta');
    expect(advisory).toContain('Pause it in Meta');
  });

  it('the creative-request kinds describe what approving does — a request, not a dead end', () => {
    for (const kind of ['variate_creative', 'seed_experiment']) {
      const { approveLabel, advisory } = recommendationActionCopy(kind);
      expect(approveLabel).toBe('Request creative');
      expect(advisory).toContain('creative request');
      expect(advisory).not.toMatch(/not built yet/i);
    }
  });

  it('renders a brief from the recommendation seed, and falls back to null without one', () => {
    const seed = {
      adSetId: '2385',
      winnerAdId: 'ad_9',
      labels: { hookArchetype: 'social_proof' },
      rebuildCraft: true,
      groundedOn: ['hook_archetype=social_proof @ tof'],
    };
    const brief = creativeBriefForRec({ kind: 'variate_creative', reason: 'winner wins', seed });
    expect(brief).not.toBeNull();
    expect(brief?.title.length).toBeGreaterThan(0);
    expect(brief?.groundedOn).toEqual(seed.groundedOn);
    // An older rec with no seed has no brief to render — the caller shows the plain reason.
    expect(creativeBriefForRec({ kind: 'variate_creative', reason: 'x', seed: null })).toBeNull();
    expect(creativeBriefForRec({ kind: 'variate_creative', reason: 'x', seed: {} })).toBeNull();
  });
});

describe('conversionVolume reads the one term that survives', () => {
  it('counts events, names the ad sets under the floor and bands by the sample term', () => {
    const volume = conversionVolume({
      score: 0.9,
      sampleSize: 0.86,
      consistency: 0.9,
      events: 786,
      band: 'high',
      underFloor: { adsetIds: ['a', 'b'], floorEvents: 20 },
      actionables: [
        { code: 'under_event_floor', adsetIds: ['a', 'b'], message: 'Consolidate.' },
        { code: 'windows_disagree', adsetIds: ['c'], message: 'ignored here' },
      ],
    });
    expect(volume?.events).toBe(786);
    expect(volume?.band).toBe('strong');
    expect(volume?.underFloorIds).toEqual(['a', 'b']);
    expect(volume?.note).toBe('786 conversions in 14 days · 2 ad sets under the 20-event floor');
    expect(volume?.actionables.map((a) => a.code)).toEqual(['under_event_floor']);
  });
  it('says kpi_mismatch first: more events cannot help ad sets that bid for something else', () => {
    const volume = conversionVolume({
      events: 0,
      sampleSize: 0,
      actionables: [
        { code: 'under_event_floor', adsetIds: ['a'], message: 'Consolidate.' },
        { code: 'tracking_gap', adsetIds: ['b'], message: 'Fix the pixel.' },
        {
          code: 'kpi_mismatch',
          adsetIds: ['a', 'b'],
          message: '2 of 2 ad sets bid for purchases.',
        },
      ],
    });
    expect(volume?.actionables.map((a) => a.code)).toEqual([
      'kpi_mismatch',
      'under_event_floor',
      'tracking_gap',
    ]);
  });
  it('is thin under half the sample term and null without an event count', () => {
    expect(conversionVolume({ events: 3, sampleSize: 0.13 })?.band).toBe('thin');
    expect(conversionVolume({ events: 40, sampleSize: 0.6 })?.band).toBe('building');
    expect(conversionVolume({ sampleSize: 0.6 })).toBeNull();
    expect(conversionVolume(null)).toBeNull();
  });
});

describe('pending work counts BUDGET MOVES, not just recommendations', () => {
  const portfolio = (recs: number, moves?: number) => ({
    pending_recommendations: recs,
    ...(moves === undefined ? {} : { pending_budget_moves: moves }),
  });

  it('counts a money-only cycle as work', () => {
    // The regression this exists for: a cycle that wants to move budget but fired no
    // trigger has zero recommendations, and the Actions tab filtered it out entirely.
    expect(hasPendingWork(portfolio(0, 2))).toBe(true);
    expect(pendingWorkCount(portfolio(0, 2))).toBe(2);
  });

  it('sums both kinds so the tab badge matches what the tab renders', () => {
    expect(pendingWorkCount(portfolio(2, 8))).toBe(10);
  });

  it('still counts a recommendation-only cycle', () => {
    expect(hasPendingWork(portfolio(1, 0))).toBe(true);
  });

  it('is false only when BOTH are zero', () => {
    expect(hasPendingWork(portfolio(0, 0))).toBe(false);
    expect(pendingWorkCount(portfolio(0, 0))).toBe(0);
  });

  it('treats a payload predating the RPC change as zero moves, never NaN', () => {
    expect(pendingWorkCount(portfolio(3))).toBe(3);
    expect(hasPendingWork(portfolio(0))).toBe(false);
  });
});

describe('restore_delivery — the kind whose answer is never a creative', () => {
  it('has its own label, not the generic underscore fallback', () => {
    // Without a case here it renders as "restore delivery" with a bullet, in a queue where
    // every other row names an action.
    expect(recommendationLabel('restore_delivery').label).toBe('Not being delivered');
    expect(recommendationLabel('restore_delivery').glyph).not.toBe('•');
  });

  it('is not a creative-level kind — D1/D2/D3 are about the ad set', () => {
    expect(CREATIVE_RECOMMENDATION_KINDS.has('restore_delivery')).toBe(false);
    expect(CREATIVE_REQUEST_KINDS.has('restore_delivery')).toBe(false);
  });

  it('approving it tracks the task and never resumes an ad set on its own', () => {
    const copy = recommendationActionCopy('restore_delivery');
    expect(copy.approveLabel).toBe('Track this');
    expect(copy.advisory).toContain('will not resume');
    // It routes to the renewal path (a tracked task), not to a Meta write.
    expect(actionRoute('restore_delivery')).toBe('fatigue');
  });
});

describe('deliveryLabel — a chip only where it changes what the row means', () => {
  it('says a dark ad set is not delivering, and why its numbers are history', () => {
    const dark = deliveryLabel('dark');
    expect(dark?.label).toBe('Not delivering');
    expect(dark?.tone).toBe('error');
    expect(dark?.hint).toContain('served nothing');
  });

  it('flags falling delivery without calling it a failure', () => {
    expect(deliveryLabel('throttled')?.tone).toBe('warning');
  });

  it('renders NOTHING for a serving ad set — the absence is the readable default', () => {
    expect(deliveryLabel('serving')).toBeNull();
  });

  it('renders nothing when delivery was not read, rather than claiming it was fine', () => {
    // A green "delivering" chip on an unmeasured row is a claim we cannot support, and
    // this is the state every row is in until the edge ships the provider fields.
    expect(deliveryLabel(null)).toBeNull();
    expect(deliveryLabel(undefined)).toBeNull();
    expect(deliveryLabel('off_meta')).toBeNull();
  });
});

// The engine's interval for an ad set with no conversions: spend ÷ 0 has no upper bound,
// and the zeros beside the null are placeholders, not a measured cost.
describe('measuredCpa / upperBoundNote', () => {
  const unbounded = { cpa: 0, lo: 0, hi: null, events: 0 };
  const bounded = { cpa: 22, lo: 16, hi: 30, events: 55 };

  it('never reads the zero-conversion placeholder as a cost', () => {
    expect(measuredCpa(unbounded)).toBeNull();
    expect(measuredCpa(bounded)).toBe(22);
    expect(measuredCpa({ cpa: 20 })).toBe(20);
    expect(measuredCpa(null)).toBeNull();
    expect(measuredCpa({ cpa: Number.NaN, hi: 3 })).toBeNull();
  });

  it('says why there is no upper bound, and only when there is none', () => {
    expect(upperBoundNote(unbounded)).toBe('no upper bound yet (0 conversions)');
    expect(upperBoundNote(bounded)).toBeNull();
    expect(upperBoundNote({ cpa: 20 })).toBeNull();
    expect(upperBoundNote(null)).toBeNull();
  });
});

describe('freezeLabel off Meta', () => {
  const google = { platform: 'google_ads', level: 'campaign' };

  it('names a Google campaign and Google Ads, never CBO or ad sets', () => {
    const held = freezeLabel('unsupported_budget', google);
    expect(held?.label).toBe('Held · budget not movable');
    expect(held?.hint).toContain("this campaign's budget");
    expect(held?.hint).toContain('Google Ads API');
    expect(held?.hint).not.toContain('ad set');
  });

  it('kpi_mismatch keeps its label and names the campaign', () => {
    const held = freezeLabel('kpi_mismatch', google);
    expect(held?.label).toBe('Held · different goal');
    expect(held?.hint).toStartWith('This campaign is bidding');
  });

  it('a TikTok ad group and an unspecified level', () => {
    expect(freezeLabel('no_own_budget', { platform: 'tiktok_ads', level: 'group' })?.hint).toStartWith(
      'This ad group has no budget',
    );
    expect(freezeLabel('no_declared_objective', { platform: 'google_ads' })?.hint).toContain(
      'Set a conversion goal on the campaign in Google Ads',
    );
  });

  it('Meta, or no entity at all, reads exactly as before', () => {
    for (const entity of [undefined, null, { platform: 'meta' }]) {
      expect(freezeLabel('unsupported_budget', entity)?.label).toBe('Held · CBO/lifetime');
      expect(freezeLabel('kpi_mismatch', entity)?.hint).toStartWith('This ad set is bidding');
    }
  });
});

describe('freezeLabel — Test 1, the real Google-only Agencia Demo cycle', () => {
  it('the held PMax campaign reads as a Google campaign', () => {
    const report = parseReport(test1Google as unknown as CycleRunReport);
    const held = report?.latest_items.find((item) => item.diagnostics?.freezeReason);
    expect(held?.adset_id).toBe('24331887298');
    const label = freezeLabel(held?.diagnostics?.freezeReason, entityOf(held));
    expect(label?.label).toBe('Held · different goal');
    expect(label?.hint).toStartWith('This campaign is bidding');
  });
});
