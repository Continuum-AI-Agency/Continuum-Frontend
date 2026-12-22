// One card per variant, from the scenarios that motivate it (escenarios 01, 03, 05, 07, 09;
// frontend.html §5). Parsed through the contract, so a card the producer could not emit fails
// at import rather than in a render assertion.

import { type PlatformCard, PlatformCardSchema } from '@continuum/contracts';

const parse = (card: unknown): PlatformCard => PlatformCardSchema.parse(card);

/** Escenario 07, branch B: Agencia Demo loses 28% of impressions to budget, proposed +25%. */
export const GOOGLE_BUDGET_LIMITED = parse({
  variant: 'google_budget_limited',
  campaign_name: 'AGENCIA DEMO-EKATAR',
  budget_lost_impression_share: 0.28,
  days_limited: 6,
  currency: 'MXN',
  cost_per_result: 772.98,
  result_label: 'leads',
  budget_per_day: 1179,
  proposed_budget_per_day: 1473.75,
});

/** Escenario 03: PMax, what each asset group lacks — no per-group conversions. */
export const GOOGLE_PMAX = parse({
  variant: 'google_pmax_asset_group',
  campaign_name: 'PMax Necesidades SLP',
  asset_groups: [
    { name: 'Canadas', ad_strength: 'POOR', missing: ['3 vertical videos', '4 long headlines'] },
    { name: 'ITESO', ad_strength: 'EXCELLENT', missing: [] },
  ],
});

/** Escenario 05: a Video campaign the API cannot write. */
export const GOOGLE_VIDEO = parse({
  variant: 'google_video_readonly',
  campaign_name: 'Video | Agencia Demo | 2025',
  campaign_id: '22357506361',
  customer_id: '7000001002',
});

export const TIKTOK_FATIGUE = parse({
  variant: 'tiktok_creative_fatigue',
  ad_group_name: 'Leads MX · Spark',
  creative_name: '21-day challenge',
  ctr_now: 0.008,
  ctr_before: 0.021,
  days: 9,
  frequency: 4.3,
  replacement: { name: 'Post 22/09', ctr: 0.034 },
});

/** Feature 18: the same fatigue card for a Meta ad set. */
export const META_FATIGUE = parse({
  variant: 'meta_creative_fatigue',
  ad_set_name: 'EF | Leads | Intereses fitness',
  creative_name: 'Before-and-after reel',
  ctr_now: 0.009,
  ctr_before: 0.018,
  days: 14,
  frequency: 2.6,
  replacement: { name: 'Testimonials carousel', ctr: 0.015 },
});

/** Escenario 09: TikTok spent 986 today, floor 1,035.30, the decrease lands at midnight. */
export const TIKTOK_SCHEDULED = parse({
  variant: 'tiktok_scheduled_decrease',
  ad_group_name: 'EF | Leads | Intereses fitness',
  currency: 'MXN',
  spent_today: 986,
  floor: 1035.3,
  budget_per_day: 1000,
  target_budget_per_day: 825,
  effective_at: '2026-10-01T06:00:00Z',
  timezone: 'America/Mexico_City',
});

/** Escenario 01: two TikTok ad groups give the same 4.23%, Meta takes it all. */
export const CROSS_PLATFORM_MOVE = parse({
  variant: 'cross_platform_move',
  currency: 'MXN',
  decrease_pct: 0.0423,
  legs: [
    {
      platform: 'tiktok_ads',
      entity_name: 'Ad group 201',
      from_per_day: 400,
      to_per_day: 383.08,
      scheduled_at: null,
    },
    {
      platform: 'tiktok_ads',
      entity_name: 'Ad group 202',
      from_per_day: 1000,
      to_per_day: 957.7,
      scheduled_at: '2026-10-01T06:00:00Z',
    },
    {
      platform: 'meta',
      entity_name: 'FORMULARIOS // TODOS',
      from_per_day: 324,
      to_per_day: 383.22,
      scheduled_at: null,
    },
  ],
});

/** Search terms that spend without a lead, on a gym's Search campaign. */
export const GOOGLE_NEGATIVE_TERMS = parse({
  variant: 'google_negative_terms',
  campaign_name: 'Search | Leads MX',
  currency: 'MXN',
  window_days: 14,
  terms: [
    { term: 'free gym', spend: 214, clicks: 38, conversions: 0 },
    { term: 'gym jobs', spend: 168, clicks: 29, conversions: 0 },
    { term: 'gym near me cheap', spend: 96, clicks: 17, conversions: 0 },
  ],
  savings_per_day: 34.14,
  match_type: 'EXACT',
});

/** A converting term that only comes in through a broad keyword. */
export const GOOGLE_PROMOTE_TERM = parse({
  variant: 'google_promote_term',
  campaign_name: 'Search | Leads MX',
  ad_group_name: 'Locations',
  term: '24 hour gym guadalajara',
  currency: 'MXN',
  window_days: 14,
  conversions: 19,
  cost_per_result: 22.1,
  matched_keyword: 'gym guadalajara',
});

/** Target CPA 35 while leads close at 31.4; the last change was 3 days ago. */
export const GOOGLE_BID_TARGET = parse({
  variant: 'google_bid_target',
  campaign_name: 'Search | Leads MX',
  currency: 'MXN',
  strategy: 'target_cpa',
  current_target: 35,
  actual: 31.4,
  proposed_target: 32,
  window_days: 14,
  days_since_last_change: 3,
});

export const GOOGLE_LOW_QUALITY_KEYWORD = parse({
  variant: 'google_low_quality_keyword',
  campaign_name: 'Search | Leads MX',
  ad_group_name: 'Generic',
  keyword: 'fitness classes',
  match_type: 'PHRASE',
  quality_score: 3,
  currency: 'MXN',
  spend: 412,
  conversions: 0,
  window_days: 14,
});

export const TIKTOK_HOOK_RETENTION = parse({
  variant: 'tiktok_hook_retention',
  ad_group_name: 'Leads MX · Interests',
  creative_name: 'Studio tour',
  hold_2s: 0.18,
  portfolio_hold_2s: 0.34,
  impressions: 42100,
  days_live: 6,
});

export const TIKTOK_SPARK_CANDIDATE = parse({
  variant: 'tiktok_spark_candidate',
  post_caption: 'Morning class in 30 seconds',
  post_id: '7000000000000001001',
  views: 48000,
  engagement_rate: 0.034,
  account_percentile: 92,
  target_ad_group_name: 'Leads MX · Spark',
});

/** TikTok documents 20× the cost per result; at 45 per lead that is 900/day. */
export const TIKTOK_BUDGET_BELOW_LEARNING = parse({
  variant: 'tiktok_budget_below_learning',
  ad_group_name: 'Leads MX · Broad',
  currency: 'MXN',
  budget_per_day: 300,
  cost_per_result: 45,
  required_multiple: 20,
  required_budget_per_day: 900,
  results_so_far: 4,
});

export const TIKTOK_ATTRIBUTION_WINDOW = parse({
  variant: 'tiktok_attribution_window',
  ad_group_name: 'Leads MX · Spark',
  click_window_days: 28,
  view_window_days: 1,
  compared_to: { platform: 'meta', click_window_days: 7, view_window_days: 1 },
});

/** Marca Uno 2026: every enabled campaign dark for 6 days with ads disapproved — one cause. */
export const GOOGLE_DELIVERY_ACCOUNT_WIDE = parse({
  variant: 'google_delivery_issue',
  campaign_name: 'Search | Leads MX',
  reasons: ['HAS_ADS_DISAPPROVED', 'BUDGET_CONSTRAINED'],
  dark_days: 6,
  currency: 'MXN',
  budget_per_day: 500,
  disapproved_ads: 3,
  account_wide: true,
});

/** One campaign dark for a reason Google has not named to us before. */
export const GOOGLE_DELIVERY_ONE_CAMPAIGN = parse({
  variant: 'google_delivery_issue',
  campaign_name: 'PMax Necesidades SLP',
  reasons: ['NO_ASSET_GROUPS', 'SOME_NEW_REASON'],
  dark_days: 1,
  currency: null,
  budget_per_day: null,
  disapproved_ads: 0,
  account_wide: false,
});

/** A TikTok ad group rejected in review, with TikTok's own reasons and suggestion. */
export const TIKTOK_DELIVERY = parse({
  variant: 'tiktok_delivery_issue',
  ad_group_name: 'EF | Leads | Intereses fitness',
  secondary_status: 'ADGROUP_STATUS_AUDIT_DENY',
  dark_days: 3,
  rejected_ads: [
    {
      reasons: ['Exaggerated or misleading claims', 'Before-and-after imagery'],
      suggestion: 'Remove the before-and-after frames and resubmit the ad.',
    },
    { reasons: ['Unclear landing page'], suggestion: null },
  ],
});

/** Escenario 45, the other side: "Gimnasio con alberca" moved into EKATAR's "Agencia Demo" group,
 *  so the brand ad holds 88% of the group's spend at 3× the cost per conversion (REAL figures). */
export const GOOGLE_AD_DRAG = parse({
  variant: 'google_ad_drag',
  campaign_name: 'AGENCIA DEMO-EKATAR',
  ad_group_name: 'Agencia Demo',
  ad_label: 'Gimnasio Familiar',
  currency: 'MXN',
  window_days: 30,
  spend: 31366.43,
  spend_share: 0.88,
  conversions: 1123.23,
  cost_per_result: 27.93,
  winner: { label: 'Gimnasio con alberca', cost_per_result: 9.24 },
  ads_remaining: 1,
});

/** Escenario 45: the same group's winner, the ad a new one starts from. */
export const GOOGLE_AD_WINNER = parse({
  variant: 'google_ad_winner',
  campaign_name: 'AGENCIA DEMO-EKATAR',
  ad_group_name: 'Agencia Demo',
  currency: 'MXN',
  window_days: 30,
  winner: { label: 'Gimnasio con alberca', cost_per_result: 9.24, conversions: 441.1 },
  comparator: { label: 'Gimnasio Familiar', cost_per_result: 27.93 },
  best_assets: [],
});

/** Escenario 47, the other side (invented): EKATAR as Display, 3.4 views per person in 7 days,
 *  a lead 27% dearer over 3 days than over 14. */
export const GOOGLE_AUDIENCE_SATURATION = parse({
  variant: 'google_audience_saturation',
  campaign_name: 'AGENCIA DEMO-EKATAR',
  channel_type: 'DISPLAY',
  frequency: 3.4,
  frequency_cap: 3,
  unique_users: 17796,
  currency: 'MXN',
  cost_per_result_now: 1373.95,
  cost_per_result_before: 1080.17,
});

/** Escenario 46: Marca Uno's PMax at b9cebbcf's 99 MXN target, two of its five assets (REAL). */
export const GOOGLE_PMAX_ASSETS = parse({
  variant: 'google_pmax_assets',
  campaign_name: 'PMax | Octubre | Marca Uno | Leads',
  asset_group_name: 'PMax | Octubre | Marca Uno | Leads',
  currency: 'MXN',
  window_days: 30,
  assets: [
    {
      field_type: 'DESCRIPTION',
      label: 'Promociones mensuales para que aproveches al máximo tu entrenamiento.',
      spend: 894.24,
      conversions: 1,
      cost_per_result: 894.24,
      best_of_kind: {
        label: 'Marca Uno: un lema de ejemplo para la marca.',
        cost_per_result: 47.97,
      },
    },
    {
      field_type: 'HEADLINE',
      label: 'Clases de fitness',
      spend: 229.75,
      conversions: 0,
      cost_per_result: null,
      best_of_kind: { label: 'Marca Uno: Comodidad Familiar', cost_per_result: 58.06 },
    },
  ],
});

/** P8 course_line_split: the whole account's spend by course line against the agreed split. */
export const GOOGLE_ACCOUNT_COURSE_SPLIT = parse({
  variant: 'google_account_finding',
  idea: 'course_line_split',
  headline: 'Bachillerato takes 71% of the spend against an agreed 50%',
  campaign_name: null,
  currency: 'MXN',
  window_days: 30,
  recommend_only: false,
  facts: [
    { label: 'Spend, 30 days', value: '$42,180 MXN' },
    { label: 'Lines off their split', value: '2 of 3' },
  ],
  bars: [
    { label: 'Bachillerato', value: 29947.8, share: 0.71, target_share: 0.5, flagged: true },
    { label: 'Licenciatura', value: 8436, share: 0.2, target_share: 0.35, flagged: false },
    { label: 'Posgrado', value: 3796.2, share: 0.09, target_share: 0.15, flagged: false },
  ],
  unit: 'money',
  checklist: [],
  blocked: null,
});

/** P8 client_executes_checklist: the client runs the account; change history verifies the steps. */
export const GOOGLE_ACCOUNT_CHECKLIST = parse({
  variant: 'google_account_finding',
  idea: 'client_executes_checklist',
  headline: '1 of 3 agreed changes is done in Search | Marca',
  campaign_name: 'Search | Marca',
  currency: 'MXN',
  window_days: 14,
  recommend_only: true,
  facts: [{ label: 'Real cost per lead', value: '$1,151 MXN' }],
  checklist: [
    { label: 'Make "Lead form" the only primary conversion', status: 'done', detail: null },
    {
      label: 'Lower the target CPA to $900 MXN',
      status: 'partial',
      detail: 'Set to $1,000 MXN on 21 Oct',
    },
    { label: 'Pause the broad-match keywords', status: 'pending', detail: '4 still enabled' },
    { label: 'Review again in two weeks', status: null, detail: null },
  ],
  blocked: null,
});

/** P8 intent_negatives: search terms with no buying intent, grouped by theme, plus a blocked read. */
export const GOOGLE_ACCOUNT_NEGATIVES = parse({
  variant: 'google_account_finding',
  idea: 'intent_negatives',
  headline: '14 search terms with no buying intent spent $3,420 MXN in 30 days',
  campaign_name: 'Search | Genérica',
  currency: 'MXN',
  window_days: 30,
  recommend_only: false,
  facts: [{ label: 'Spend without intent', value: '$3,420 MXN' }],
  checklist: [{ label: 'Paste each list as phrase negatives', status: null, detail: null }],
  negatives: [
    { theme: 'Jobs', terms: ['empleo', 'vacantes', 'trabajo de maestro'] },
    { theme: 'Free', terms: ['gratis', 'becas 100%'] },
  ],
  blocked: 'GHL → WooCommerce: no connector, so sales per term are not measured yet.',
});

/** An ABO ad set on COST_CAP at 400 MXN against a 300 MXN portfolio goal: a 20% step to 320. */
export const META_COST_CAP = parse({
  variant: 'meta_cost_cap',
  ad_set_name: 'Leads | Prospecting',
  campaign_name: 'Leads',
  currency: 'MXN',
  strategy_owner: 'adset',
  current_cap: 400,
  proposed_cap: 320,
  portfolio_goal: 300,
  max_change_pct: 0.2,
  days_since_last_change: null,
});

export const EVERY_CARD = [
  GOOGLE_BUDGET_LIMITED,
  GOOGLE_PMAX,
  GOOGLE_VIDEO,
  TIKTOK_FATIGUE,
  META_FATIGUE,
  TIKTOK_SCHEDULED,
  CROSS_PLATFORM_MOVE,
  GOOGLE_NEGATIVE_TERMS,
  GOOGLE_PROMOTE_TERM,
  GOOGLE_BID_TARGET,
  GOOGLE_LOW_QUALITY_KEYWORD,
  TIKTOK_HOOK_RETENTION,
  TIKTOK_SPARK_CANDIDATE,
  TIKTOK_BUDGET_BELOW_LEARNING,
  TIKTOK_ATTRIBUTION_WINDOW,
  GOOGLE_DELIVERY_ACCOUNT_WIDE,
  TIKTOK_DELIVERY,
  GOOGLE_AD_DRAG,
  GOOGLE_AD_WINNER,
  GOOGLE_AUDIENCE_SATURATION,
  GOOGLE_PMAX_ASSETS,
  GOOGLE_ACCOUNT_COURSE_SPLIT,
  META_COST_CAP,
] as const;
