import { afterEach, beforeEach, describe, expect, it, mock } from 'bun:test';
import { CrossPlatformMoveCardSchema, PlatformCardSchema } from '@continuum/contracts';
import { cleanup, fireEvent, waitFor } from '@testing-library/react';
import { render } from '@/i18n/__tests__/render';
import { PORTFOLIO_ID, RAISE_GOOGLE_BUDGET } from './__fixtures__/platformCardActions';
import {
  CROSS_PLATFORM_MOVE,
  EVERY_CARD,
  GOOGLE_ACCOUNT_CHECKLIST,
  GOOGLE_ACCOUNT_COURSE_SPLIT,
  GOOGLE_ACCOUNT_NEGATIVES,
  GOOGLE_AD_DRAG,
  GOOGLE_AD_WINNER,
  GOOGLE_AUDIENCE_SATURATION,
  GOOGLE_BID_TARGET,
  GOOGLE_BUDGET_LIMITED,
  GOOGLE_DELIVERY_ACCOUNT_WIDE,
  GOOGLE_DELIVERY_ONE_CAMPAIGN,
  GOOGLE_LOW_QUALITY_KEYWORD,
  GOOGLE_NEGATIVE_TERMS,
  GOOGLE_PMAX,
  GOOGLE_PMAX_ASSETS,
  GOOGLE_PROMOTE_TERM,
  GOOGLE_VIDEO,
  META_COST_CAP,
  META_FATIGUE,
  TIKTOK_ATTRIBUTION_WINDOW,
  TIKTOK_BUDGET_BELOW_LEARNING,
  TIKTOK_DELIVERY,
  TIKTOK_FATIGUE,
  TIKTOK_HOOK_RETENTION,
  TIKTOK_SCHEDULED,
  TIKTOK_SPARK_CANDIDATE,
} from './__fixtures__/platformCards';
import { PlatformCardBody } from './PlatformCardBody';
import {
  accountBarGeometry,
  bidCooldownNote,
  costCapCooldownNote,
  googleReasonInWords,
  isReadOnly,
  legChangeLabel,
  markedPlatformOf,
  movedPerDay,
  PLATFORM_CARD_TYPE,
  platformCardActionLabel,
  platformCardOf,
  platformCardTitle,
  platformsOf,
  scheduledLabel,
  tiktokStatusInWords,
} from './platformCardModel';

afterEach(cleanup);

describe('Google budget-limited', () => {
  it('leads with the impression share lost to budget and the cost per result', () => {
    const { getByRole, getByTestId } = render(<PlatformCardBody card={GOOGLE_BUDGET_LIMITED} />);
    expect(getByRole('heading').textContent).toBe(
      'AGENCIA DEMO-EKATAR loses 28% of impressions to budget with leads at $773 MXN, 6 days running',
    );
    expect(getByTestId('platform-card-budget').textContent).toBe(
      'Campaign budget $1,179 MXN/day, 28% of impressions lost to budget. Proposed: $1,474 MXN/day.',
    );
  });

  it("projects what the proposed budget buys, in the card's currency", () => {
    const card = PlatformCardSchema.parse({
      ...GOOGLE_BUDGET_LIMITED,
      projection: {
        results_per_day_now: 1.5,
        results_per_day_low: 1.7,
        results_per_day_high: 2.25,
        basis_days: 28,
      },
    });
    const { getByTestId } = render(<PlatformCardBody card={card} />);
    expect(getByTestId('platform-card-projection').textContent).toBe(
      'At $1,474 MXN/day: about 1.7–2.3 leads/day (now 1.5), based on 28 days',
    );
  });

  it('projects nothing when the projection is absent or null', () => {
    const absent = render(<PlatformCardBody card={GOOGLE_BUDGET_LIMITED} />);
    expect(absent.queryByTestId('platform-card-projection')).toBeNull();
    cleanup();
    const card = PlatformCardSchema.parse({ ...GOOGLE_BUDGET_LIMITED, projection: null });
    const nulled = render(<PlatformCardBody card={card} />);
    expect(nulled.queryByTestId('platform-card-projection')).toBeNull();
  });

  it('says no increase is proposed when the producer proposes none', () => {
    const card = PlatformCardSchema.parse({
      ...GOOGLE_BUDGET_LIMITED,
      proposed_budget_per_day: null,
    });
    const { getByTestId } = render(<PlatformCardBody card={card} />);
    expect(getByTestId('platform-card-budget').textContent).toEndWith('No increase proposed.');
  });
});

describe('PMax asset group', () => {
  it('lists what each group is missing and never a per-group conversion', () => {
    const { getByRole, getByTestId, container } = render(<PlatformCardBody card={GOOGLE_PMAX} />);
    expect(getByRole('heading').textContent).toBe(
      'PMax Necesidades SLP: 1 of 2 asset groups are missing assets',
    );
    const groups = getByTestId('platform-card-asset-groups').textContent ?? '';
    expect(groups).toContain(
      'Canadas · ad strength Poor · missing 3 vertical videos, 4 long headlines',
    );
    expect(groups).toContain('ITESO · ad strength Excellent · nothing missing');
    expect(container.textContent).toContain('Google does not report conversions per asset group');
    expect(container.textContent).not.toMatch(/conversions? at|per lead/);
  });
});

describe('YouTube read-only', () => {
  it('sends a person to Google Ads and is read-only', () => {
    const { getByRole, getByTestId } = render(<PlatformCardBody card={GOOGLE_VIDEO} />);
    expect(getByRole('heading').textContent).toBe(
      'Video | Agencia Demo | 2025 is a Video campaign, read-only here',
    );
    const link = getByTestId('platform-card-open-google');
    expect(link.textContent).toBe('Open in Google Ads');
    expect(link.getAttribute('href')).toBe(
      'https://ads.google.com/aw/campaigns?campaignId=22357506361',
    );
    expect(link.getAttribute('target')).toBe('_blank');
    expect(getByTestId('platform-card-readonly').textContent).toContain(
      'Google does not let the API pause or change budgets on Video campaigns',
    );
    expect(isReadOnly(GOOGLE_VIDEO)).toBe(true);
    expect(EVERY_CARD.filter(isReadOnly)).toEqual([
      GOOGLE_VIDEO,
      TIKTOK_ATTRIBUTION_WINDOW,
      GOOGLE_DELIVERY_ACCOUNT_WIDE,
      TIKTOK_DELIVERY,
      GOOGLE_AD_WINNER,
      GOOGLE_AUDIENCE_SATURATION,
      GOOGLE_PMAX_ASSETS,
      GOOGLE_ACCOUNT_COURSE_SPLIT,
    ]);
  });
});

describe('TikTok creative fatigue', () => {
  it('states the CTR before and now, the frequency and the replacement', () => {
    const { getByRole, getByTestId } = render(<PlatformCardBody card={TIKTOK_FATIGUE} />);
    expect(getByRole('heading').textContent).toBe(
      '"21-day challenge" fell from 2.1% to 0.8% CTR in 9 days with frequency 4.3',
    );
    expect(getByTestId('platform-card-fatigue').textContent).toContain(
      '"Post 22/09" runs at 3.4% CTR.',
    );
  });
});

describe('Meta creative fatigue', () => {
  it('reads like the TikTok fatigue card, about an ad set, under the Meta mark', () => {
    const { getByRole, getByTestId } = render(<PlatformCardBody card={META_FATIGUE} />);
    expect(getByRole('heading').textContent).toBe(
      '"Before-and-after reel" fell from 1.8% to 0.9% CTR in 14 days with frequency 2.6',
    );
    expect(getByTestId('platform-card-fatigue').textContent).toBe(
      'Ad set "EF | Leads | Intereses fitness": the same people keep seeing the same creative. "Testimonials carousel" runs at 1.5% CTR.',
    );
    expect(getByTestId('platform-card-mark').getAttribute('data-platform')).toBe('meta');
    expect(platformsOf(META_FATIGUE)).toEqual(['meta']);
    expect(PLATFORM_CARD_TYPE.meta_creative_fatigue).toBe(
      PLATFORM_CARD_TYPE.tiktok_creative_fatigue,
    );
    expect(platformCardActionLabel(META_FATIGUE)).toBeNull();
  });

  it('says nothing of a replacement or a frequency it was not given', () => {
    const card = { ...META_FATIGUE, frequency: null, replacement: null };
    const { getByRole, getByTestId } = render(<PlatformCardBody card={card} />);
    expect(getByRole('heading').textContent).toBe(
      '"Before-and-after reel" fell from 1.8% to 0.9% CTR in 14 days',
    );
    expect(getByTestId('platform-card-fatigue').textContent).toBe(
      'Ad set "EF | Leads | Intereses fitness": the same people keep seeing the same creative.',
    );
  });
});

describe('TikTok scheduled decrease', () => {
  it("explains the 105% floor and when the decrease lands, in the advertiser's timezone", () => {
    const { getByRole, getByTestId } = render(<PlatformCardBody card={TIKTOK_SCHEDULED} />);
    expect(getByRole('heading').textContent).toBe(
      'EF | Leads | Intereses fitness: budget down to $825 MXN/day from $1,000 MXN, scheduled for Thu, 1 Oct at 00:00 (America/Mexico_City)',
    );
    const body = getByTestId('platform-card-scheduled').textContent ?? '';
    expect(body).toContain('TikTok already spent $986 MXN today');
    expect(body).toContain('under $1,035 MXN (105% of today');
  });

  it('falls back to UTC for a timezone Intl does not know', () => {
    expect(scheduledLabel('2026-10-01T06:00:00Z', 'Not/AZone')).toBe('2026-10-01 06:00 (UTC)');
  });
});

describe('cross-platform move', () => {
  it('shows every leg, the same percentage on each giving leg, and the approval note', () => {
    const { getByRole, getAllByTestId, getByTestId } = render(
      <PlatformCardBody card={CROSS_PLATFORM_MOVE} />,
    );
    expect(getByRole('heading').textContent).toBe('Move $59.22 MXN/day from TikTok to Meta');
    const legs = getAllByTestId('platform-card-leg');
    expect(legs).toHaveLength(3);
    const changes = getAllByTestId('platform-card-leg-change').map((node) => node.textContent);
    expect(changes).toEqual(['−4.2%', '−4.2%', '+18%']);
    expect(legs[1]?.textContent).toContain('scheduled for');
    expect(getByTestId('platform-card-approval-note').textContent).toContain(
      'We recommend a person approves moves between platforms',
    );
    expect(platformsOf(CROSS_PLATFORM_MOVE)).toEqual(['tiktok_ads', 'meta']);
    expect(movedPerDay(CROSS_PLATFORM_MOVE.legs)).toBeCloseTo(59.22, 2);
  });

  it('refuses giving legs with different percentages, or a move that does not net to zero', () => {
    const uneven = {
      ...CROSS_PLATFORM_MOVE,
      legs: CROSS_PLATFORM_MOVE.legs.map((leg, index) =>
        index === 0 ? { ...leg, to_per_day: 360, scheduled_at: null } : leg,
      ),
    };
    expect(CrossPlatformMoveCardSchema.safeParse(uneven).success).toBe(false);
    expect(
      legChangeLabel({
        platform: 'meta',
        entity_name: 'x',
        from_per_day: 0,
        to_per_day: 5,
        scheduled_at: null,
      }),
    ).toBe('new');
  });
});

describe('platformCardOf', () => {
  const candidate = (platform_card: unknown) =>
    ({ platform_card }) as unknown as Parameters<typeof platformCardOf>[0];

  it('is null when the row carries no platform card, or one the contract refuses', () => {
    expect(platformCardOf(candidate(undefined))).toBeNull();
    expect(platformCardOf(candidate(null))).toBeNull();
    expect(platformCardOf(candidate({ variant: 'google_budget_limited' }))).toBeNull();
  });

  it('returns the parsed card for every variant', () => {
    for (const card of EVERY_CARD) {
      expect(platformCardOf(candidate(card))?.variant).toBe(card.variant);
    }
  });
});

describe('Google negative terms', () => {
  it('lists each term with spend, clicks and conversions, and what the negatives stop', () => {
    const { getByRole, getAllByTestId, getByTestId } = render(
      <PlatformCardBody card={GOOGLE_NEGATIVE_TERMS} onAddNegatives={() => {}} />,
    );
    expect(getByRole('heading').textContent).toBe(
      '3 search terms in Search | Leads MX spent $478 MXN in 14 days without a conversion',
    );
    const rows = getAllByTestId('platform-card-term').map((row) => row.textContent);
    expect(rows).toEqual([
      '"free gym"$214 MXN380',
      '"gym jobs"$168 MXN290',
      '"gym near me cheap"$96.00 MXN170',
    ]);
    expect(getByTestId('platform-card-negatives').textContent).toBe(
      'Adding them as exact negatives stops about $34.14 MXN/day.',
    );
    expect(getByTestId('platform-card-mark').getAttribute('data-platform')).toBe('google_ads');
  });

  it('adds every term at once, or the ones chosen in the review step', () => {
    const added: string[][] = [];
    const { getByTestId, getAllByTestId, queryByTestId } = render(
      <PlatformCardBody
        card={GOOGLE_NEGATIVE_TERMS}
        onAddNegatives={(terms) => added.push(terms)}
      />,
    );
    expect(getByTestId('platform-card-add-negatives').textContent).toBe('Add 3 negatives');
    fireEvent.click(getByTestId('platform-card-add-negatives'));
    expect(added).toEqual([['free gym', 'gym jobs', 'gym near me cheap']]);

    fireEvent.click(getByTestId('platform-card-choose-terms'));
    expect(queryByTestId('platform-card-add-negatives')).toBeNull();
    fireEvent.click(getAllByTestId('negative-terms-review-checkbox')[1] as HTMLElement);
    expect(getByTestId('negative-terms-review-confirm').textContent).toBe('Add 2 negatives');
    fireEvent.click(getByTestId('negative-terms-review-confirm'));
    expect(added[1]).toEqual(['free gym', 'gym near me cheap']);
    expect(queryByTestId('negative-terms-review')).toBeNull();
  });

  it('offers no buttons when the caller has nowhere to approve them', () => {
    const { queryByTestId } = render(<PlatformCardBody card={GOOGLE_NEGATIVE_TERMS} />);
    expect(queryByTestId('platform-card-add-negatives')).toBeNull();
    expect(queryByTestId('platform-card-choose-terms')).toBeNull();
  });
});

describe('Google promote term', () => {
  it('says what the term brought and the keyword it comes in through', () => {
    const { getByRole, getByTestId } = render(<PlatformCardBody card={GOOGLE_PROMOTE_TERM} />);
    expect(getByRole('heading').textContent).toBe(
      '"24 hour gym guadalajara" brought 19 conversions at $22.10 MXN in 14 days and is not a keyword yet',
    );
    expect(getByTestId('platform-card-promote').textContent).toBe(
      'It comes in through "gym guadalajara". As an exact keyword in "Locations" it gets its own bid and its own ad.',
    );
    expect(platformCardActionLabel(GOOGLE_PROMOTE_TERM)).toBe('Add as exact keyword');
  });
});

describe('Google bid target', () => {
  it('shows the current target, the actual cost and the proposal, with the cooldown in words', () => {
    const { getByRole, getByTestId } = render(<PlatformCardBody card={GOOGLE_BID_TARGET} />);
    expect(getByRole('heading').textContent).toBe(
      'Search | Leads MX: Google Ads bid target (tCPA) $35.00 MXN, actual $31.40 MXN over 14 days',
    );
    expect(getByTestId('platform-card-bid').textContent).toBe(
      'Current target$35.00 MXNActual, 14 days$31.40 MXNProposed$32.00 MXN',
    );
    expect(getByTestId('platform-card-cooldown').textContent).toBe(
      'The target last changed 3 days ago. Google is still relearning, so wait 4 more days before changing it again.',
    );
    expect(platformCardActionLabel(GOOGLE_BID_TARGET)).toBe(
      'Lower the Google Ads bid target (tCPA) to $32.00 MXN',
    );
  });

  it('reads a target ROAS as a percentage and says when the cooldown is over', () => {
    const roas = PlatformCardSchema.parse({
      ...GOOGLE_BID_TARGET,
      strategy: 'target_roas',
      current_target: 3,
      actual: 3.6,
      proposed_target: 3.4,
      days_since_last_change: 12,
    });
    expect(platformCardTitle(roas)).toBe(
      'Search | Leads MX: Google Ads bid target (tROAS) 300%, actual 360% over 14 days',
    );
    expect(platformCardActionLabel(roas)).toBe('Raise the Google Ads bid target (tROAS) to 340%');
    expect(bidCooldownNote(12)).toBe(
      "The target last changed 12 days ago, past Google's 7-day relearning period.",
    );
    expect(bidCooldownNote(null)).toStartWith('No recent bid change on record.');
  });
});

describe('Google low-quality keyword', () => {
  it('shows the Quality Score as n/10 and what the keyword spent', () => {
    const { getByRole, getByTestId } = render(
      <PlatformCardBody card={GOOGLE_LOW_QUALITY_KEYWORD} />,
    );
    expect(getByRole('heading').textContent).toBe(
      '"fitness classes" has Quality Score 3/10 and spent $412 MXN in 14 days with 0 conversions',
    );
    expect(getByTestId('platform-card-quality').textContent).toContain(
      'Phrase match in ad group "Generic" · Quality Score 3/10.',
    );
    expect(platformCardActionLabel(GOOGLE_LOW_QUALITY_KEYWORD)).toBe('Pause keyword');
  });
});

describe('TikTok hook retention', () => {
  it('compares the 2-second hold against the portfolio', () => {
    const { getByRole, getByTestId } = render(<PlatformCardBody card={TIKTOK_HOOK_RETENTION} />);
    expect(getByRole('heading').textContent).toBe(
      '"Studio tour" holds 18% of viewers past 2 seconds, against 34% across the portfolio',
    );
    expect(getByTestId('platform-card-hook').textContent).toContain(
      '2-second hold 18% against 34% for the portfolio, over 42,100 impressions in 6 days',
    );
    expect(getByTestId('platform-card-mark').getAttribute('data-platform')).toBe('tiktok_ads');
    expect(platformCardActionLabel(TIKTOK_HOOK_RETENTION)).toBe('Request a new opening');
  });
});

describe('TikTok Spark candidate', () => {
  it("shows the post's views and engagement and asks for the creator's code", () => {
    const { getByRole, getByTestId, container } = render(
      <PlatformCardBody card={TIKTOK_SPARK_CANDIDATE} />,
    );
    expect(getByRole('heading').textContent).toBe(
      'An organic post has 48,000 views and 3.4% engagement, and is not promoted',
    );
    expect(getByTestId('platform-card-spark').textContent).toBe(
      '"Morning class in 30 seconds" · 48,000 views · 3.4% engagement · better than 92% of the account\'s posts · would run in "Leads MX · Spark"',
    );
    expect(container.textContent).toContain("creator's authorization code");
    expect(platformCardActionLabel(TIKTOK_SPARK_CANDIDATE)).toBe('Request the Spark code');
  });
});

describe('TikTok budget below learning', () => {
  it('states the documented multiple and the budget it implies', () => {
    const { getByRole, getByTestId } = render(
      <PlatformCardBody card={TIKTOK_BUDGET_BELOW_LEARNING} />,
    );
    expect(getByRole('heading').textContent).toBe(
      'Leads MX · Broad: budget $300 MXN/day, under the $900 MXN/day learning needs',
    );
    expect(getByTestId('platform-card-learning').textContent).toBe(
      'TikTok documents a daily budget of 20× the cost per result for this goal; at $45.00 MXN per result that is $900 MXN/day. 4 results so far.',
    );
    expect(platformCardActionLabel(TIKTOK_BUDGET_BELOW_LEARNING)).toBe(
      'Raise the budget to $900 MXN/day',
    );
  });
});

describe('TikTok attribution window', () => {
  it('says why the platforms are not compared and offers nothing to apply', () => {
    const { getByRole, getByTestId } = render(
      <PlatformCardBody card={TIKTOK_ATTRIBUTION_WINDOW} />,
    );
    expect(getByRole('heading').textContent).toBe(
      'Leads MX · Spark counts 28-day click / 1-day view, Meta counts 7-day click / 1-day view',
    );
    expect(getByTestId('platform-card-attribution').textContent).toContain(
      'so we do not compare these platforms until the windows match',
    );
    expect(platformCardActionLabel(TIKTOK_ATTRIBUTION_WINDOW)).toBeNull();
    expect(isReadOnly(TIKTOK_ATTRIBUTION_WINDOW)).toBe(true);
  });
});

describe('every variant', () => {
  it('has a platform, a type label, and no chart', () => {
    for (const card of EVERY_CARD) {
      expect(platformsOf(card).length).toBeGreaterThan(0);
      expect(PLATFORM_CARD_TYPE[card.variant]).toBeTruthy();
      const { container, unmount } = render(<PlatformCardBody card={card} />);
      expect(container.querySelector('svg.recharts-surface, canvas')).toBeNull();
      unmount();
    }
  });

  it('marks only the new variants with the platform mark', () => {
    const marked = EVERY_CARD.filter((card) => markedPlatformOf(card) !== null).map(
      (card) => card.variant,
    );
    expect(marked).toEqual([
      'meta_creative_fatigue',
      'google_negative_terms',
      'google_promote_term',
      'google_bid_target',
      'google_low_quality_keyword',
      'tiktok_hook_retention',
      'tiktok_spark_candidate',
      'tiktok_budget_below_learning',
      'tiktok_attribution_window',
      'google_delivery_issue',
      'tiktok_delivery_issue',
      'google_ad_drag',
      'google_ad_winner',
      'google_audience_saturation',
      'google_pmax_assets',
      'google_account_finding',
      'meta_cost_cap',
    ]);
  });
});

describe('Google delivery issue', () => {
  it("quotes Google's reasons in plain words and names one cause for the whole account", () => {
    const { getByRole, getByTestId, queryByRole } = render(
      <PlatformCardBody card={GOOGLE_DELIVERY_ACCOUNT_WIDE} />,
    );
    expect(getByRole('heading').textContent).toBe(
      'No campaign in the account has served for 6 days: one cause for the whole account',
    );
    expect(getByTestId('platform-card-delivery').textContent).toBe(
      'Google says: ads disapproved by policy; limited by budget. 3 ads disapproved. Budget $500 MXN/day.',
    );
    expect(getByTestId('platform-card-account-wide').textContent).toContain(
      'one cause for the whole account',
    );
    const link = getByTestId('platform-card-open-google');
    expect(link.textContent).toBe('Open in Google Ads');
    expect(link.getAttribute('href')).toBe('https://ads.google.com/aw/policymanager');
    expect(link.getAttribute('target')).toBe('_blank');
    expect(queryByRole('button')).toBeNull();
    expect(isReadOnly(GOOGLE_DELIVERY_ACCOUNT_WIDE)).toBe(true);
    expect(platformCardActionLabel(GOOGLE_DELIVERY_ACCOUNT_WIDE)).toBeNull();
    expect(platformsOf(GOOGLE_DELIVERY_ACCOUNT_WIDE)).toEqual(['google_ads']);
  });

  it('names the one campaign when the account is not dark, and reads a code it does not know', () => {
    const { getByRole, getByTestId, queryByTestId } = render(
      <PlatformCardBody card={GOOGLE_DELIVERY_ONE_CAMPAIGN} />,
    );
    expect(getByRole('heading').textContent).toBe('PMax Necesidades SLP has not served for 1 day');
    expect(getByTestId('platform-card-delivery').textContent).toBe(
      'Google says: no asset groups; delivery status unavailable (SOME_NEW_REASON).',
    );
    expect(queryByTestId('platform-card-account-wide')).toBeNull();
    expect(getByTestId('platform-card-open-google').getAttribute('href')).toBe(
      'https://ads.google.com/aw/campaigns',
    );
    expect(googleReasonInWords('BUDGET_CONSTRAINED')).toBe('limited by budget');
    expect(googleReasonInWords('HAS_ADS_DISAPPROVED')).not.toContain('_');
  });
});

describe('TikTok delivery issue', () => {
  it("quotes TikTok's review reasons and its suggestion, and offers nothing to apply", () => {
    const { getByRole, getAllByTestId, queryByRole } = render(
      <PlatformCardBody card={TIKTOK_DELIVERY} />,
    );
    expect(getByRole('heading').textContent).toBe(
      'EF | Leads | Intereses fitness has not served for 3 days: rejected in review',
    );
    const rows = getAllByTestId('platform-card-rejection').map((row) => row.textContent);
    expect(rows).toEqual([
      'TikTok\'s review: "Exaggerated or misleading claims", "Before-and-after imagery". Its suggestion: "Remove the before-and-after frames and resubmit the ad."',
      'TikTok\'s review: "Unclear landing page".',
    ]);
    expect(queryByRole('button')).toBeNull();
    expect(isReadOnly(TIKTOK_DELIVERY)).toBe(true);
    expect(platformsOf(TIKTOK_DELIVERY)).toEqual(['tiktok_ads']);
    expect(PLATFORM_CARD_TYPE.tiktok_delivery_issue).toBe('Delivery');
  });

  it('says TikTok gave no reason when there is no rejection, and reads an unknown status', () => {
    const card = PlatformCardSchema.parse({
      ...TIKTOK_DELIVERY,
      secondary_status: 'ADGROUP_STATUS_SOMETHING_NEW',
      dark_days: 0,
      rejected_ads: [],
    });
    const { getByRole, getByTestId } = render(<PlatformCardBody card={card} />);
    expect(getByRole('heading').textContent).toBe(
      'EF | Leads | Intereses fitness is not serving: status unavailable (ADGROUP_STATUS_SOMETHING_NEW)',
    );
    expect(getByTestId('platform-card-delivery').textContent).toContain(
      'TikTok gives no review reason',
    );
    expect(tiktokStatusInWords('ADGROUP_STATUS_BUDGET_EXCEED')).toBe('out of budget');
  });
});

describe('Google ad drag (G09)', () => {
  it("says how much of the group's spend the ad holds and at what cost, against the group's best", () => {
    const { getByRole, getByTestId } = render(<PlatformCardBody card={GOOGLE_AD_DRAG} />);
    expect(getByRole('heading').textContent).toBe(
      '"Gimnasio Familiar" takes 88% of Agencia Demo\'s spend at $27.93 MXN per conversion',
    );
    expect(getByTestId('platform-card-ad-drag').textContent).toBe(
      '"Gimnasio con alberca" converts at $9.24 MXN in the same ad group. Pausing it leaves 1 enabled ad.',
    );
    expect(platformCardActionLabel(GOOGLE_AD_DRAG)).toBe('Pause ad');
    expect(isReadOnly(GOOGLE_AD_DRAG)).toBe(false);
    expect(platformsOf(GOOGLE_AD_DRAG)).toEqual(['google_ads']);
    expect(PLATFORM_CARD_TYPE.google_ad_drag).toBe('Ad');
  });

  it('says the ad bought nothing when it has no conversion, and how many ads the group keeps', () => {
    const card = PlatformCardSchema.parse({
      ...GOOGLE_AD_DRAG,
      spend: 1200,
      spend_share: 0.3,
      conversions: 0,
      cost_per_result: null,
      winner: null,
      ads_remaining: 2,
    });
    const { getByRole, getByTestId } = render(<PlatformCardBody card={card} />);
    expect(getByRole('heading').textContent).toBe(
      '"Gimnasio Familiar" in Agencia Demo spent $1,200 MXN in 30 days without a conversion',
    );
    expect(getByTestId('platform-card-ad-drag').textContent).toBe(
      'Pausing it leaves 2 enabled ads.',
    );
  });
});

describe('Google ad winner (G10)', () => {
  it('names the winner against the sibling it beats and sends a person to write a new ad', () => {
    const { getByRole, getByTestId, queryByRole } = render(
      <PlatformCardBody card={GOOGLE_AD_WINNER} />,
    );
    expect(getByRole('heading').textContent).toBe(
      '"Gimnasio con alberca" is the best ad in Agencia Demo: $9.24 MXN per conversion against $27.93 MXN',
    );
    expect(getByTestId('platform-card-ad-winner').textContent).toBe(
      '441.1 conversions in 30 days. Write a new ad from it in Google Ads.',
    );
    expect(getByTestId('platform-card-open-google').getAttribute('href')).toBe(
      'https://ads.google.com/aw/campaigns',
    );
    expect(queryByRole('button')).toBeNull();
    expect(isReadOnly(GOOGLE_AD_WINNER)).toBe(true);
    expect(PLATFORM_CARD_TYPE.google_ad_winner).toBe('Creative');
  });

  it('quotes the texts Google rates Best', () => {
    const card = PlatformCardSchema.parse({
      ...GOOGLE_AD_WINNER,
      best_assets: ['Alberca techada', 'Clases para toda la familia'],
    });
    const { getByTestId } = render(<PlatformCardBody card={card} />);
    expect(getByTestId('platform-card-ad-winner').textContent).toBe(
      '441.1 conversions in 30 days. Google rates these texts Best: "Alberca techada", "Clases para toda la familia". Write a new ad from it in Google Ads.',
    );
  });
});

describe('Google audience saturation (G23)', () => {
  it('states the frequency against its cap and the cost per result before and now, read-only', () => {
    const { getByRole, getByTestId, queryByRole } = render(
      <PlatformCardBody card={GOOGLE_AUDIENCE_SATURATION} />,
    );
    expect(getByRole('heading').textContent).toBe(
      'The same people saw AGENCIA DEMO-EKATAR 3.4 times in 7 days, and a result now costs $1,374 MXN against $1,080 MXN',
    );
    expect(getByTestId('platform-card-saturation').textContent).toBe(
      'Display campaign · frequency 3.4 against a cap of 3 · 17,796 people. Widen or rotate the audience in Google Ads.',
    );
    expect(queryByRole('button')).toBeNull();
    expect(isReadOnly(GOOGLE_AUDIENCE_SATURATION)).toBe(true);
    expect(PLATFORM_CARD_TYPE.google_audience_saturation).toBe('Audience');
  });
});

describe('Google PMax assets (G18)', () => {
  it('lists each asset against the best of its kind, names the group once when it is the campaign', () => {
    const { getByRole, getAllByTestId, getByTestId, queryByRole } = render(
      <PlatformCardBody card={GOOGLE_PMAX_ASSETS} />,
    );
    expect(getByRole('heading').textContent).toBe(
      '2 assets in PMax | Octubre | Marca Uno | Leads cost more than the best of their kind',
    );
    const rows = getAllByTestId('platform-card-asset').map((row) => row.textContent);
    expect(rows).toEqual([
      'Description "Promociones mensuales para que aproveches al máximo tu entrenamiento." costs $894 MXN per conversion (1 conversion, $894 MXN spent); the best description, "Marca Uno: un lema de ejemplo para la marca.", converts at $47.97 MXN.',
      'Headline "Clases de fitness" spent $230 MXN with no conversion; the best headline, "Marca Uno: Comodidad Familiar", converts at $58.06 MXN.',
    ]);
    expect(getByTestId('platform-card-assets-note').textContent).toBe(
      'Add a replacement before removing one: Google needs enough assets of each kind.',
    );
    expect(queryByRole('button')).toBeNull();
    expect(isReadOnly(GOOGLE_PMAX_ASSETS)).toBe(true);
    expect(PLATFORM_CARD_TYPE.google_pmax_assets).toBe('Assets');
  });

  it('names the campaign too when the asset group has its own name, and counts one asset', () => {
    const card = PlatformCardSchema.parse({
      ...GOOGLE_PMAX_ASSETS,
      campaign_name: 'Necesidades SLP',
      asset_group_name: 'MARCAAZUL',
      assets:
        GOOGLE_PMAX_ASSETS.variant === 'google_pmax_assets'
          ? GOOGLE_PMAX_ASSETS.assets.slice(0, 1)
          : [],
    });
    const { getByRole } = render(<PlatformCardBody card={card} />);
    expect(getByRole('heading').textContent).toBe(
      '1 asset in MARCAAZUL (Necesidades SLP) costs more than the best of its kind',
    );
  });
});

describe('Google account finding (P8)', () => {
  const texts = (nodes: HTMLElement[]) => nodes.map((node) => node.textContent);

  it('draws an account-wide split by share, with a target tick and the flagged line in warning', () => {
    const { getByRole, getByTestId, getAllByTestId } = render(
      <PlatformCardBody card={GOOGLE_ACCOUNT_COURSE_SPLIT} />,
    );
    expect(getByRole('heading', { level: 3 }).textContent).toBe(
      'Bachillerato takes 71% of the spend against an agreed 50%',
    );
    expect(getByTestId('platform-card-mark').getAttribute('data-platform')).toBe('google_ads');
    expect(getByTestId('account-finding-scope').textContent).toBe('Whole account · last 30 days');
    expect(texts(getAllByTestId('account-finding-fact'))).toEqual([
      'Spend, 30 days$42,180 MXN',
      'Lines off their split2 of 3',
    ]);
    const bars = getAllByTestId('account-finding-bar');
    expect(bars.map((bar) => bar.getAttribute('data-flagged'))).toEqual(['true', 'false', 'false']);
    expect(texts(getAllByTestId('account-finding-bar-value'))).toEqual([
      '$29,948 MXN',
      '$8,436 MXN',
      '$3,796 MXN',
    ]);
    expect(texts(getAllByTestId('account-finding-bar-share'))).toEqual([
      ' · 71%',
      ' · 20%',
      ' · 9.0%',
    ]);
    expect(texts(getAllByTestId('account-finding-bar-target'))).toEqual([
      ' · target 50%',
      ' · target 35%',
      ' · target 15%',
    ]);
    expect(getAllByTestId('account-finding-bar-tick')).toHaveLength(3);
    expect(bars[0]?.querySelector('.bg-warning')).not.toBeNull();
    expect(bars[1]?.querySelector('.bg-warning')).toBeNull();
    expect(getAllByTestId('account-finding-bar-tick')[0]?.style.left).toBe(
      `${(0.5 / 0.71) * 100}%`,
    );
  });

  it('scales bars by share and target together, or by value when nothing splits a whole', () => {
    const split = GOOGLE_ACCOUNT_COURSE_SPLIT;
    if (split.variant !== 'google_account_finding')
      throw new Error('fixture is an account finding');
    const [biggest, middle] = accountBarGeometry(split.bars ?? []);
    expect(biggest).toEqual({ width: 1, target: 0.5 / 0.71 });
    expect(middle).toEqual({ width: 0.2 / 0.71, target: 0.35 / 0.71 });
    expect(
      accountBarGeometry([
        { label: 'Mobile', value: 30, share: null, target_share: null, flagged: true },
        { label: 'Desktop', value: 60, share: null, target_share: 0.5, flagged: false },
      ]),
    ).toEqual([
      { width: 0.5, target: null },
      { width: 1, target: null },
    ]);
    expect(
      accountBarGeometry([
        { label: 'None', value: 0, share: null, target_share: null, flagged: false },
      ]),
    ).toEqual([{ width: 0, target: null }]);
  });

  it('orders the checklist with a chip for each verified status and none for an unverified step', () => {
    const { getByTestId, getAllByTestId } = render(
      <PlatformCardBody card={GOOGLE_ACCOUNT_CHECKLIST} />,
    );
    expect(getByTestId('account-finding-scope').textContent).toBe('Search | Marca · last 14 days');
    expect(getByTestId('account-finding-recommend-only').textContent).toBe(
      'Client executes · recommend only',
    );
    expect(getByTestId('account-finding-checklist').tagName).toBe('OL');
    const steps = getAllByTestId('account-finding-step');
    expect(steps.map((step) => step.getAttribute('data-status'))).toEqual([
      'done',
      'partial',
      'pending',
      'none',
    ]);
    expect(texts(getAllByTestId('account-finding-step-status'))).toEqual([
      '✓ Done',
      '◐ Partial',
      '✗ Pending',
    ]);
    expect(steps[1]?.textContent).toContain('Set to $1,000 MXN on 21 Oct');
    expect(steps[3]?.querySelector('[data-testid="account-finding-step-status"]')).toBeNull();
    expect(getByTestId('account-finding-facts').textContent).toBe('Real cost per lead$1,151 MXN');
  });

  it('shows no recommend-only badge on an account we run', () => {
    const { queryByTestId } = render(<PlatformCardBody card={GOOGLE_ACCOUNT_COURSE_SPLIT} />);
    expect(queryByTestId('account-finding-recommend-only')).toBeNull();
  });

  describe('negatives', () => {
    const clipboard = Object.getOwnPropertyDescriptor(navigator, 'clipboard');
    const writeText = mock(async (_text: string) => undefined);
    beforeEach(() => {
      Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } });
    });
    afterEach(() => {
      writeText.mockClear();
      if (clipboard) Object.defineProperty(navigator, 'clipboard', clipboard);
      else Reflect.deleteProperty(navigator, 'clipboard');
    });

    it('groups the terms by theme and copies one theme as one term per line', async () => {
      const { getAllByTestId, getByRole } = render(
        <PlatformCardBody card={GOOGLE_ACCOUNT_NEGATIVES} />,
      );
      const groups = getAllByTestId('account-finding-negative-group');
      expect(groups.map((group) => group.querySelector('h4')?.textContent)).toEqual([
        'Jobs · 3 terms',
        'Free · 2 terms',
      ]);
      expect(groups[0]?.textContent).toContain('"empleo", "vacantes", "trabajo de maestro"');
      fireEvent.click(getByRole('button', { name: 'Copy the Free negatives' }));
      expect(writeText).toHaveBeenCalledTimes(1);
      expect(writeText.mock.calls[0]?.[0]).toBe('gratis\nbecas 100%');
      // "Copied" only once the clipboard has taken the text.
      await waitFor(() =>
        expect(groups[1]?.querySelector('[data-testid="account-finding-copy"]')?.textContent).toBe(
          'Copied',
        ),
      );
    });

    it('says the copy failed when the clipboard refuses', async () => {
      writeText.mockImplementationOnce(async () => {
        throw new Error('denied');
      });
      const { getAllByTestId, getByRole } = render(
        <PlatformCardBody card={GOOGLE_ACCOUNT_NEGATIVES} />,
      );
      fireEvent.click(getByRole('button', { name: 'Copy the Free negatives' }));
      await waitFor(() =>
        expect(getAllByTestId('account-finding-copy')[1]?.textContent).toBe('Could not copy'),
      );
    });
  });

  it('says what it cannot measure yet as a muted notice', () => {
    const { getByTestId } = render(<PlatformCardBody card={GOOGLE_ACCOUNT_NEGATIVES} />);
    expect(getByTestId('account-finding-blocked').textContent).toBe(
      'GHL → WooCommerce: no connector, so sales per term are not measured yet.',
    );
    cleanup();
    const without = render(<PlatformCardBody card={GOOGLE_ACCOUNT_CHECKLIST} />);
    expect(without.queryByTestId('account-finding-blocked')).toBeNull();
  });

  it('offers no write: read-only, no action label, and no control even when handed an action', () => {
    for (const card of [
      GOOGLE_ACCOUNT_COURSE_SPLIT,
      GOOGLE_ACCOUNT_CHECKLIST,
      GOOGLE_ACCOUNT_NEGATIVES,
    ]) {
      expect(isReadOnly(card)).toBe(true);
      expect(platformCardActionLabel(card)).toBeNull();
      expect(PLATFORM_CARD_TYPE[card.variant]).toBe('Account finding');
      expect(platformsOf(card)).toEqual(['google_ads']);
      const { queryByTestId, queryAllByRole, unmount } = render(
        <PlatformCardBody
          action={{ portfolioId: PORTFOLIO_ID, action: RAISE_GOOGLE_BUDGET, applyEnabled: true }}
          card={card}
        />,
      );
      expect(queryByTestId('platform-card-action')).toBeNull();
      expect(queryByTestId('platform-card-action-unavailable')).toBeNull();
      expect(queryByTestId('platform-card-add-negatives')).toBeNull();
      expect(queryAllByRole('button').map((button) => button.getAttribute('data-testid'))).toEqual(
        card === GOOGLE_ACCOUNT_NEGATIVES ? ['account-finding-copy', 'account-finding-copy'] : [],
      );
      unmount();
    }
  });
});

// optimizer:p8:detectors:bench hands this test the cards the P8 detectors produced from live
// Google reads (OPTIMIZER_P8_CARDS_DOC); without it there is nothing to render.
describe('the P8 bench document', () => {
  const doc = process.env.OPTIMIZER_P8_CARDS_DOC;
  it.skipIf(!doc)('renders every live P8 card with its headline and no write control', async () => {
    const { readFileSync } = await import('node:fs');
    const cards = JSON.parse(readFileSync(doc as string, 'utf8')) as unknown[];
    expect(cards.length).toBeGreaterThan(0);
    for (const raw of cards) {
      const card = PlatformCardSchema.parse(raw);
      if (card.variant !== 'google_account_finding')
        throw new Error(`not a P8 card: ${card.variant}`);
      expect(isReadOnly(card)).toBe(true);
      const { getByRole, queryByTestId, getAllByTestId, unmount } = render(
        <PlatformCardBody card={card} />,
      );
      expect(getByRole('heading', { level: 3 }).textContent).toBe(card.headline);
      expect(getAllByTestId('account-finding-fact')).toHaveLength(card.facts.length);
      expect(queryByTestId('platform-card-action')).toBeNull();
      expect(queryByTestId('platform-card-add-negatives')).toBeNull();
      if (card.recommend_only)
        expect(queryByTestId('account-finding-recommend-only')).not.toBeNull();
      unmount();
    }
  });
});

describe('Meta cost cap', () => {
  it('names the Meta cost cap (bid setting) apart from the portfolio CPA goal, with the step and cooldown in words', () => {
    const { getByRole, getByTestId, queryByTestId } = render(
      <PlatformCardBody card={META_COST_CAP} />,
    );
    expect(getByRole('heading').textContent).toBe(
      'Leads | Prospecting: Meta cost cap (bid setting) $400 MXN, portfolio CPA goal $300 MXN',
    );
    expect(getByTestId('platform-card-cost-cap').textContent).toBe(
      'Meta cost cap (bid setting)$400 MXNProposed$320 MXNPortfolio CPA goal$300 MXN',
    );
    expect(getByTestId('platform-card-cost-cap-step').textContent).toBe(
      "The gap to the portfolio CPA goal is larger than this portfolio's 20% limit per cycle, so this is one step toward it.",
    );
    expect(queryByTestId('platform-card-cost-cap-cbo')).toBeNull();
    expect(getByTestId('platform-card-cooldown').textContent).toBe(
      'Continuum has not changed this cost cap before. It waits 7 days between changes.',
    );
    expect(platformCardActionLabel(META_COST_CAP)).toBe(
      'Lower the Meta cost cap (bid setting) to $320 MXN',
    );
    expect(platformsOf(META_COST_CAP)).toEqual(['meta']);
    expect(markedPlatformOf(META_COST_CAP)).toBe('meta');
    expect(PLATFORM_CARD_TYPE.meta_cost_cap).toBe('Cost cap');
    expect(isReadOnly(META_COST_CAP)).toBe(false);
  });

  it('says when the proposal is the goal itself, and where the strategy lives under CBO', () => {
    const cbo = PlatformCardSchema.parse({
      ...META_COST_CAP,
      strategy_owner: 'campaign',
      current_cap: 330,
      proposed_cap: 300,
      days_since_last_change: 9,
    });
    const { getByTestId } = render(<PlatformCardBody card={cbo} />);
    expect(getByTestId('platform-card-cost-cap-step').textContent).toBe(
      'The proposed cost cap is the portfolio CPA goal.',
    );
    expect(getByTestId('platform-card-cost-cap-cbo').textContent).toStartWith(
      'This campaign uses Advantage campaign budget',
    );
    expect(platformCardActionLabel(cbo)).toBe('Lower the Meta cost cap (bid setting) to $300 MXN');
    expect(costCapCooldownNote(0)).toBe(
      'Continuum last changed this cost cap today. It waits 7 days between changes.',
    );
    expect(costCapCooldownNote(1)).toStartWith('Continuum last changed this cost cap 1 day ago.');
  });

  it('drops a meta_cost_cap card whose figures are missing, rather than half-render it', () => {
    expect(
      PlatformCardSchema.safeParse({ ...META_COST_CAP, portfolio_goal: undefined }).success,
    ).toBe(false);
  });
});
