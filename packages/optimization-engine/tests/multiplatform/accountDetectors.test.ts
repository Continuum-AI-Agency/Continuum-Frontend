// The P8 account detectors (accountDetectors.ts): each idea fires on the pattern and stays
// silent without it, every card passes its contract with no action, and the two detectors
// that speak for a platform rule hold it back by name. What a card says follows the account's
// language — Spanish by default, English when the caller says so — with each title stating its
// figure and what it is compared with.

import { describe, expect, test } from 'bun:test';
import { PlatformCardSchema, type PlatformSignals } from '@continuum/contracts';
import {
  evaluatePlatformSignals,
  type PlatformSignalAbstention,
  type PlatformSignalRecommendation,
  type PlatformSignalsContext,
} from '../../src';
import type { AccountLanguage } from '../../src/multiplatform/accountDetectorCopy';
import {
  type DetectorRun,
  evaluateAccountDetectors,
} from '../../src/multiplatform/accountDetectors';

type Google = NonNullable<PlatformSignals['google']>;
const zero = { spend: 0, impressions: 0, clicks: 0, conversions: 0 };
const totals = (spend: number, conversions: number, clicks = 100) => ({
  spend,
  impressions: clicks * 10,
  clicks,
  conversions,
});

function campaign(
  id: string,
  name: string,
  over: Partial<NonNullable<Google['campaigns']>[number]> = {},
): NonNullable<Google['campaigns']>[number] {
  return {
    campaign_id: id,
    name,
    status: 'ENABLED',
    channel_type: 'SEARCH',
    budget_per_day: 100,
    totals: { ...totals(1000, 10), conversions_value: 0 },
    totals_60d: { ...totals(2000, 20), conversions_value: 0 },
    budget_lost_impression_share: 0.1,
    rank_lost_impression_share: 0.1,
    ...over,
  };
}

function action(
  id: string,
  name: string,
  over: Partial<NonNullable<Google['conversion_actions']>[number]> & {
    all?: number;
    reported?: number;
    value?: number;
  } = {},
): NonNullable<Google['conversion_actions']>[number] {
  const { all = 0, reported = 0, value = 0, ...rest } = over;
  return {
    conversion_action_id: id,
    name,
    category: 'SUBMIT_LEAD_FORM',
    type: 'WEBPAGE',
    primary_for_goal: true,
    status: 'ENABLED',
    ga4_event_name: null,
    ga4_engagement: false,
    default_value: 1,
    always_use_default_value: false,
    counted: true,
    excluded_reason: null,
    by_campaign: [{ campaign_id: '1', reported, all, value }],
    ...rest,
  };
}

function profile(
  over: Partial<NonNullable<Google['profile']>> = {},
): NonNullable<Google['profile']> {
  return {
    brand_name: 'Acme Club',
    customer_name: 'Acme Club',
    client_executes: false,
    brand_terms: ['acme club', 'acmeclub'],
    brand_terms_source: 'inferred',
    competitor_terms: ['smart fit'],
    competitor_terms_source: 'inferred',
    course_lines: null,
    checklist: [],
    ...over,
  };
}

function signals(google: Partial<Google>): PlatformSignals {
  return {
    account_id: '123',
    currency: 'MXN',
    window: { since: '2026-09-29', until: '2026-10-28' },
    google: {
      search_terms: [],
      keywords: [],
      bid_targets: [],
      asset_groups: [],
      delivery: [],
      campaigns: [campaign('1', 'Search Main')],
      profile: profile(),
      ...google,
    },
    tiktok: null,
  };
}

const context: PlatformSignalsContext = {
  cpaTarget: null,
  now: '2026-10-29T12:00:00Z',
  snapshots: [],
  kpiField: 'leads',
  crossPlatformComparison: false,
};

const fired = (s: PlatformSignals, ctx: PlatformSignalsContext = context) =>
  evaluatePlatformSignals(s, ctx);
const rules = (s: PlatformSignals, ctx?: PlatformSignalsContext) =>
  fired(s, ctx).recommendations.map((r) => r.rule);

const inflatedActions = [
  action('a1', 'GA4 user_engagement', {
    category: 'CONTACT',
    type: 'GOOGLE_ANALYTICS_4_CUSTOM',
    ga4_event_name: 'user_engagement',
    ga4_engagement: true,
    counted: false,
    excluded_reason: 'ga4_engagement_event',
    reported: 850,
    all: 850,
  }),
  action('a2', 'Lead formulario web', { primary_for_goal: false, reported: 0, all: 35 }),
  action('a3', 'Llamadas', { category: 'PHONE_CALL_LEAD', reported: 150, all: 150 }),
];

describe('P8 account detectors', () => {
  test('a read from before P8 adds nothing — no card and no abstention', () => {
    const s = signals({});
    delete s.google!.campaigns;
    delete s.google!.profile;
    const out = fired(s);
    expect(out.recommendations.filter((r) => r.rule.startsWith('acct_'))).toEqual([]);
    expect(out.abstentions.filter((a) => a.rule.startsWith('acct_'))).toEqual([]);
  });

  test('every P8 card passes the contract, carries no action, and states recommend_only', () => {
    const out = fired(
      signals({ conversion_actions: inflatedActions, profile: profile({ client_executes: true }) }),
    );
    const acct = out.recommendations.filter((r) => r.rule.startsWith('acct_'));
    expect(acct.length).toBeGreaterThan(0);
    for (const r of acct) {
      expect(r.action).toBeNull();
      expect(r.platform_card.variant).toBe('google_account_finding');
      if (r.platform_card.variant === 'google_account_finding')
        expect(r.platform_card.recommend_only).toBe(true);
      expect(r.reason).toContain('El cliente administra esta cuenta');
    }
  });

  test('inflated primary: fires when attention events dominate, silent otherwise', () => {
    expect(rules(signals({ conversion_actions: inflatedActions }))).toContain(
      'acct_inflated_primary_conversion',
    );
    const clean = [
      action('a3', 'Llamadas', { category: 'PHONE_CALL_LEAD', reported: 150, all: 150 }),
    ];
    expect(rules(signals({ conversion_actions: clean }))).not.toContain(
      'acct_inflated_primary_conversion',
    );
  });

  test('capped budget locked: holds G03 back by name while the conversion is inflated', () => {
    const capped = campaign('1', 'EKATAR', { budget_lost_impression_share: 0.7 });
    const s = signals({ conversion_actions: inflatedActions, campaigns: [capped] });
    const out = fired(s);
    expect(out.recommendations.map((r) => r.rule)).toContain('acct_capped_budget_locked');
    expect(out.recommendations.some((r) => r.rule === 'G03')).toBe(false);
    const clean = signals({ campaigns: [capped] });
    expect(rules(clean)).not.toContain('acct_capped_budget_locked');
  });

  test('brand vs non-brand: brand terms inside mixed campaigns over 30% of term spend', () => {
    const terms = [
      { term: 'acme club', spend: 600, conv: 20 },
      { term: 'gimnasio cerca', spend: 400, conv: 2 },
    ].map((t) => ({
      term: t.term,
      campaign_id: '1',
      ad_group_id: '11',
      status: 'NONE' as const,
      matched_keyword: null,
      totals: totals(t.spend, t.conv),
    }));
    expect(rules(signals({ search_terms: terms }))).toContain('acct_brand_vs_nonbrand');
    expect(
      rules(signals({ search_terms: terms.map((t) => ({ ...t, term: 'gimnasio' })) })),
    ).not.toContain('acct_brand_vs_nonbrand');
  });

  test('brand vs non-brand: its price is per conversion GOOGLE reports, and says when those are visits', () => {
    // PP-DT-B-brand-split-card-counts-ga4-visits (deep test 2026-10-31): Vivo 47's card read
    // "$8.95 MXN per conversion" beside a "$45.07 MXN per lead" headline, off search-term
    // conversions 85% of which the account's GA4 events made.
    const terms = [
      { term: 'acme club', spend: 600, conv: 20 },
      { term: 'gimnasio cerca', spend: 400, conv: 2 },
    ].map((t) => ({
      term: t.term,
      campaign_id: '1',
      ad_group_id: '11',
      status: 'NONE' as const,
      matched_keyword: null,
      totals: totals(t.spend, t.conv),
    }));
    const factsOf = (s: PlatformSignals) => {
      const card = fired(s).recommendations.find((r) => r.rule === 'acct_brand_vs_nonbrand');
      return card?.platform_card.variant === 'google_account_finding'
        ? card.platform_card.facts
        : [];
    };
    const inflated = factsOf(signals({ search_terms: terms, conversion_actions: inflatedActions }));
    const spendFacts = inflated.filter((f) => /^gasto/i.test(f.label));
    expect(spendFacts).toHaveLength(2);
    for (const fact of spendFacts) expect(fact.value).toMatch(/por conversión que Google reporta$/);
    expect(inflated).toContainEqual({
      label: 'No es costo por lead',
      value: '85% de las conversiones que Google reporta son visitas o eventos de interacción',
    });
    const clean = factsOf(signals({ search_terms: terms }));
    expect(clean.find((f) => f.label === 'Gasto de marca')?.value).toBe(
      '$600 MXN · $30.00 MXN por conversión que Google reporta',
    );
    expect(clean.find((f) => f.label === 'Gasto de no marca')?.value).toBe(
      '$400 MXN · $200 MXN por conversión que Google reporta',
    );
    expect(clean.some((f) => f.label === 'No es costo por lead')).toBe(false);
  });

  test('pmax rescue: dear PMax with weak assets fires and speaks for G18 coverage', () => {
    const pmax = campaign('9', 'PMAX OCT', {
      channel_type: 'PERFORMANCE_MAX',
      totals: { ...totals(4043, 1), conversions_value: 0 },
      rank_lost_impression_share: 0.82,
    });
    const s = signals({
      campaigns: [pmax],
      bid_targets: [
        {
          campaign_id: '9',
          strategy: 'target_cpa',
          target_cpa: 400,
          target_roas: null,
          system_status: null,
          last_changed_at: null,
        },
      ],
      asset_groups: [
        {
          asset_group_id: 'g',
          campaign_id: '9',
          name: 'AG',
          ad_strength: 'AVERAGE',
          primary_status: null,
          missing: ['3 videos'],
        },
      ],
    });
    expect(rules(s)).toContain('acct_pmax_rescue_or_pause');
    expect(rules(s)).not.toContain('G18_pmax_coverage');
    const cheap = { ...pmax, totals: { ...totals(400, 4), conversions_value: 0 } };
    expect(rules(signals({ ...s.google!, campaigns: [cheap] }))).not.toContain(
      'acct_pmax_rescue_or_pause',
    );
  });

  test('continuity calendar: a dark run after serving fires; an always-served month is silent', () => {
    const days = Array.from({ length: 30 }, (_, i) => {
      const date = new Date(Date.UTC(2026, 8, 29 + i)).toISOString().slice(0, 10);
      const dark = date >= '2026-10-15' && date <= '2026-10-19';
      return {
        date,
        spend: dark ? 0 : 100,
        impressions: dark ? 0 : 1000,
        clicks: dark ? 0 : 50,
        conversions: dark ? 0 : 2,
      };
    });
    expect(rules(signals({ account_daily: days }))).toContain('acct_continuity_calendar');
    const served = days.map((x) => ({ ...x, impressions: 1000 }));
    expect(rules(signals({ account_daily: served }))).not.toContain('acct_continuity_calendar');
  });

  test('paused beat active: a paused campaign at half the active cost fires', () => {
    const old = campaign('2', 'Easy Fit (old PMax)', {
      status: 'PAUSED',
      totals: { ...zero, conversions_value: 0 },
      totals_60d: { ...totals(5578, 270), conversions_value: 0 },
    });
    const active = campaign('1', 'PMax Oct', {
      totals: { ...totals(7976, 100), conversions_value: 0 },
    });
    expect(rules(signals({ campaigns: [old, active] }))).toContain('acct_paused_beat_active');
    const weak = { ...old, totals_60d: { ...totals(5578, 20), conversions_value: 0 } };
    expect(rules(signals({ campaigns: [weak, active] }))).not.toContain('acct_paused_beat_active');
  });

  test('competitor and intent negatives: grouped lists, competitor terms never double-listed', () => {
    const term = (t: string, spend: number) => ({
      term: t,
      campaign_id: '1',
      ad_group_id: '11',
      status: 'NONE' as const,
      matched_keyword: null,
      totals: totals(spend, 0),
    });
    const s = signals({
      search_terms: [
        term('smart fit precios', 340),
        term('que estudiar a los 50 años', 120),
        term('cursos disponibles gratis', 90),
        term('empleo gimnasio', 80),
        term('gimnasio en guadalajara', 1400),
      ],
    });
    const out = fired(s);
    const comp = out.recommendations.find((r) => r.rule === 'acct_competitor_terms');
    const intent = out.recommendations.find((r) => r.rule === 'acct_intent_negatives');
    expect(comp).toBeDefined();
    expect(intent).toBeDefined();
    if (intent?.platform_card.variant === 'google_account_finding') {
      const listed = intent.platform_card.negatives?.flatMap((n) => n.terms) ?? [];
      expect(listed).not.toContain('smart fit precios');
      expect(listed).not.toContain('gimnasio en guadalajara');
    }
  });

  test('device split: mobile spends, desktop converts', () => {
    const devices = [
      { campaign_id: '1', device: 'MOBILE', totals: totals(6000, 1, 3400) },
      { campaign_id: '1', device: 'DESKTOP', totals: totals(1000, 6, 212) },
    ];
    expect(rules(signals({ devices }))).toContain('acct_device_split');
    const even = devices.map((x) => ({
      ...x,
      totals: totals(x.totals.spend, x.totals.spend / 500, x.totals.clicks),
    }));
    expect(rules(signals({ devices: even }))).not.toContain('acct_device_split');
  });

  test('course line split: only with stored lines, and only when a line is off its share', () => {
    const lines = [
      { id: 'itsm', name: 'ITSM', target_share: 0.4, campaign_ids: ['2'], name_patterns: ['itsm'] },
      { id: 'iso', name: 'ISO', target_share: 0.6, campaign_ids: [], name_patterns: ['iso'] },
    ];
    const campaigns = [
      campaign('1', 'Cursos ISO', { totals: { ...totals(9000, 7), conversions_value: 0 } }),
      campaign('2', 'ITSM 2026', { totals: { ...totals(1000, 0), conversions_value: 0 } }),
    ];
    expect(rules(signals({ campaigns, profile: profile({ course_lines: lines }) }))).toContain(
      'acct_course_line_split',
    );
    expect(rules(signals({ campaigns }))).not.toContain('acct_course_line_split');
  });

  test('client checklist: statuses from change history, only on a client-executes account', () => {
    const checklist = [
      {
        id: 'display',
        label: 'Remove Display from Search',
        agreed_on: '2026-10-09',
        verify: {
          resource_type: 'CAMPAIGN',
          name_contains: null,
          field_pattern: 'network_settings',
          new_status: null,
        },
      },
    ];
    const changes = [
      {
        changed_at: '2026-10-12T10:00:00-06:00',
        resource_type: 'CAMPAIGN',
        operation: 'UPDATE',
        campaign_id: '1',
        ad_group_id: null,
        changed_fields: ['network_settings.target_content_network'],
        client_type: 'GOOGLE_ADS_WEB_CLIENT',
        new_status: null,
      },
    ];
    const out = fired(signals({ changes, profile: profile({ client_executes: true, checklist }) }));
    const card = out.recommendations.find((r) => r.rule === 'acct_client_executes_checklist');
    expect(
      card?.platform_card.variant === 'google_account_finding' &&
        card.platform_card.checklist[0]?.status,
    ).toBe('done');
    expect(rules(signals({ changes, profile: profile({ checklist }) }))).not.toContain(
      'acct_client_executes_checklist',
    );
  });

  test('lead to sale: leads that do not buy fire and say the funnel half is blocked', () => {
    const actions = [
      action('l', 'Lead', { all: 8, reported: 8 }),
      action('s', 'Compra', { category: 'PURCHASE', all: 1, reported: 1, value: 737 }),
    ];
    const s = signals({
      conversion_actions: actions,
      campaigns: [campaign('1', 'C', { totals: { ...totals(7350, 9), conversions_value: 737 } })],
    });
    const card = fired(s).recommendations.find((r) => r.rule === 'acct_lead_to_sale_funnel');
    expect(card).toBeDefined();
    expect(
      card?.platform_card.variant === 'google_account_finding' && card.platform_card.blocked,
    ).toContain('todavía no existe un conector');
    expect(rules(signals({ conversion_actions: [actions[0]!] }))).not.toContain(
      'acct_lead_to_sale_funnel',
    );
  });
  test('inflated primary also counts non-outcome primaries (directions), not only GA4 events', () => {
    const directions = [
      action('d', 'Local actions - Directions', {
        category: 'GET_DIRECTIONS',
        reported: 300,
        all: 300,
      }),
      action('w', 'Lead WhatsApp web', { category: 'CONTACT', reported: 100, all: 100 }),
    ];
    expect(rules(signals({ conversion_actions: directions }))).toContain(
      'acct_inflated_primary_conversion',
    );
  });

  test('continuity calendar: weekend-only dark days are an ad schedule, named as such', () => {
    const days = Array.from({ length: 30 }, (_, i) => {
      const date = new Date(Date.UTC(2026, 8, 29 + i)).toISOString().slice(0, 10);
      const day = new Date(`${date}T00:00:00Z`).getUTCDay();
      const dark = day === 0 || day === 6;
      return {
        date,
        spend: dark ? 0 : 100,
        impressions: dark ? 0 : 1000,
        clicks: 10,
        conversions: 1,
      };
    });
    const out = fired(signals({ account_daily: days }));
    expect(out.recommendations.map((r) => r.rule)).not.toContain('acct_continuity_calendar');
    expect(out.abstentions.find((a) => a.rule === 'acct_continuity_calendar')?.reason).toContain(
      'ad schedule',
    );
  });

  test('lead to sale: zero recorded sales abstains — unmeasured is not "the leads do not buy"', () => {
    const actions = [
      action('l', 'Lead', { all: 500, reported: 500 }),
      action('s', 'Compra', { category: 'PURCHASE', all: 0, reported: 0 }),
    ];
    const out = fired(signals({ conversion_actions: actions }));
    expect(out.recommendations.map((r) => r.rule)).not.toContain('acct_lead_to_sale_funnel');
    expect(out.abstentions.find((a) => a.rule === 'acct_lead_to_sale_funnel')?.reason).toContain(
      'sale tracking',
    );
  });
  test('client checklist reads Google camelCase fields, counts a removed group as paused, skips later campaigns', () => {
    const checklist = [
      {
        id: 'group',
        label: 'Pause the Gestión de Proyectos ad group',
        agreed_on: '2026-10-09',
        verify: {
          resource_type: 'AD_GROUP',
          name_contains: 'gestión de proyectos',
          field_pattern: 'status',
          new_status: 'PAUSED',
        },
      },
      {
        id: 'display',
        label: 'Remove Display from Search',
        agreed_on: '2026-10-09',
        verify: {
          resource_type: 'CAMPAIGN',
          name_contains: null,
          field_pattern: 'network_settings',
          new_status: null,
        },
      },
    ];
    const change = (over: Record<string, unknown>) => ({
      changed_at: '2026-10-12T10:00:00-06:00',
      resource_type: 'CAMPAIGN',
      operation: 'UPDATE',
      campaign_id: '1',
      ad_group_id: null,
      changed_fields: [] as string[],
      client_type: 'GOOGLE_ADS_WEB_CLIENT',
      new_status: null,
      ...over,
    });
    const s = signals({
      campaigns: [campaign('1', 'Cursos'), campaign('2', 'ITSM 2026')],
      ad_groups: [
        {
          ad_group_id: '77',
          campaign_id: '1',
          name: 'Gestión de Proyectos',
          status: 'REMOVED',
          final_urls: [],
        },
      ],
      changes: [
        change({ changed_fields: ['networkSettings.targetContentNetwork'] }),
        change({
          resource_type: 'AD_GROUP',
          ad_group_id: '77',
          changed_fields: ['status'],
          new_status: 'REMOVED',
        }),
        change({
          campaign_id: '2',
          operation: 'CREATE',
          changed_at: '2026-10-15T10:00:00-06:00',
          changed_fields: ['name'],
        }),
      ],
      profile: profile({ client_executes: true, checklist }),
    });
    const card = fired(s).recommendations.find((r) => r.rule === 'acct_client_executes_checklist');
    const statuses =
      card?.platform_card.variant === 'google_account_finding'
        ? card.platform_card.checklist.map((c) => c.status)
        : [];
    expect(statuses).toEqual(['done', 'done']);
  });
});

// Ramiro, 2026-10-12: text the Optimizer generates follows the account's language; decision 3
// of 2026-11-02 applies it to these cards. One scenario per idea, on an account the client
// runs so every reason also carries the hand-over line.
type Recommendation = ReturnType<typeof fired>['recommendations'][number];

/** English function words; none of them is a Spanish word. */
const ENGLISH_WORD =
  /\b(the|of|and|to|is|are|with|per|on|in|this|that|its|for|from|by|at|or|not|has|than|each|already|yet|still|only|before|after|over|under|into|was|it|you|your)\b/i;

/** Spanish function words; none of them is an English word. Letters, not \b, bound them, so
 *  an accented word ("está") is matched whole. */
const SPANISH_WORD =
  /(?<!\p{L})(de|del|la|las|el|los|que|y|en|es|con|por|para|una|sin|su|sus|se|al|hoy|más|ya|cada|desde|frente|está|pero|como|todavía|aquí|tiene|tienen|gasto|cuenta)(?!\p{L})/iu;

/** Every string a person reads on the card, quoted names left out: they stay as stored. */
const readable = (r: Recommendation): string[] => {
  const card = r.platform_card;
  const texts = [r.reason];
  if (card.variant === 'google_account_finding') {
    texts.push(card.headline, card.blocked ?? '');
    for (const f of card.facts) texts.push(f.label, f.value);
    for (const b of card.bars ?? []) texts.push(b.label);
    for (const c of card.checklist) texts.push(c.label, c.detail ?? '');
    for (const n of card.negatives ?? []) texts.push(n.theme);
  }
  return texts.map((t) => t.replace(/"[^"]*"/g, '""'));
};

const clientRuns = (
  google: Partial<Google>,
  over: Partial<NonNullable<Google['profile']>> = {},
): PlatformSignals => signals({ ...google, profile: profile({ client_executes: true, ...over }) });

const searchTerm = (text: string, spend: number, conversions = 0) => ({
  term: text,
  campaign_id: '1',
  ad_group_id: '11',
  status: 'NONE' as const,
  matched_keyword: null,
  totals: totals(spend, conversions),
});
const keyword = (id: string, adGroupId: string, text: string, qs: number, spend: number) => ({
  criterion_id: id,
  ad_group_id: adGroupId,
  campaign_id: '1',
  text,
  match_type: 'PHRASE' as const,
  status: 'ENABLED' as const,
  negative: false,
  quality_score: qs,
  totals: totals(spend, 0),
});
const adGroup = (id: string, name: string, url: string) => ({
  ad_group_id: id,
  campaign_id: '1',
  name,
  status: 'ENABLED' as const,
  final_urls: [url],
});
const recommendations = (type: string, n: number, campaignId: string | null = null) =>
  Array.from({ length: n }, (_, i) => ({
    resource_name: `customers/123/recommendations/${type}-${campaignId}-${i}`,
    type,
    campaign_id: campaignId,
  }));
const month = (dark: (date: string) => boolean) =>
  Array.from({ length: 30 }, (_, i) => {
    const date = new Date(Date.UTC(2026, 8, 29 + i)).toISOString().slice(0, 10);
    const off = dark(date);
    return {
      date,
      spend: off ? 0 : 100,
      impressions: off ? 0 : 1000,
      clicks: off ? 0 : 50,
      conversions: off ? 0 : 2,
    };
  });

const competitorAndIntentTerms = [
  searchTerm('smart fit precios', 340),
  searchTerm('que estudiar a los 50 años', 120),
  searchTerm('cursos disponibles gratis', 90),
  searchTerm('empleo gimnasio', 80),
  searchTerm('gimnasio en guadalajara', 1400),
];

const scenarios: { rule: string; signals: PlatformSignals; headline: string }[] = [
  {
    rule: 'acct_inflated_primary_conversion',
    signals: clientRuns({ conversion_actions: inflatedActions }),
    headline: 'La mayor parte de lo que Google cuenta como conversión es una visita',
  },
  {
    rule: 'acct_brand_vs_nonbrand',
    signals: clientRuns({
      conversion_actions: inflatedActions,
      search_terms: [searchTerm('acme club', 600, 20), searchTerm('gimnasio cerca', 400, 2)],
    }),
    headline: '60% del gasto en términos de búsqueda va a búsquedas de la marca',
  },
  {
    rule: 'acct_capped_budget_locked',
    signals: clientRuns({
      conversion_actions: inflatedActions,
      campaigns: [campaign('1', 'EKATAR', { budget_lost_impression_share: 0.7 })],
    }),
    headline:
      'EKATAR: 70% de las impresiones perdidas por presupuesto, con una conversión principal que registra visitas',
  },
  {
    rule: 'acct_pmax_rescue_or_pause',
    signals: clientRuns({
      campaigns: [
        campaign('9', 'PMAX OCT', {
          channel_type: 'PERFORMANCE_MAX',
          totals: { ...totals(4043, 1), conversions_value: 0 },
          rank_lost_impression_share: 0.82,
        }),
      ],
      bid_targets: [
        {
          campaign_id: '9',
          strategy: 'target_cpa',
          target_cpa: 400,
          target_roas: null,
          system_status: null,
          last_changed_at: null,
        },
      ],
      asset_groups: [
        {
          asset_group_id: 'g',
          campaign_id: '9',
          name: 'AG',
          ad_strength: 'AVERAGE',
          primary_status: null,
          missing: ['3 videos'],
        },
      ],
    }),
    headline: 'PMAX OCT: $4,043 MXN por conversión frente a un CPA objetivo de $400 MXN',
  },
  {
    rule: 'acct_quality_score_by_service',
    signals: clientRuns({
      keywords: [
        keyword('k1', 'g1', 'natacion cerca', 2, 300),
        keyword('k2', 'g2', 'entrenamiento funcional', 1, 500),
        keyword('k3', 'g1', 'clases de natacion', 7, 200),
      ],
      ad_groups: [
        adGroup('g1', 'Natación', 'https://acme.mx/?utm=1'),
        adGroup('g2', 'Entrenamiento funcional', 'https://acme.mx/'),
      ],
    }),
    headline: '2 palabras clave con QS 3 o menos: $800 MXN, 80% del gasto en palabras clave',
  },
  {
    rule: 'acct_continuity_calendar',
    signals: clientRuns({
      account_daily: month((date) => date >= '2026-10-15' && date <= '2026-10-19'),
    }),
    headline: '5 días sin anuncios: 2026-10-15 → 2026-10-19',
  },
  {
    rule: 'acct_paused_beat_active',
    signals: clientRuns({
      campaigns: [
        campaign('2', 'Easy Fit (old PMax)', {
          status: 'PAUSED',
          totals: { ...zero, conversions_value: 0 },
          totals_60d: { ...totals(5578, 270), conversions_value: 0 },
        }),
        campaign('1', 'PMax Oct', { totals: { ...totals(7976, 100), conversions_value: 0 } }),
      ],
    }),
    headline:
      'Easy Fit (old PMax), pausada: $20.66 MXN por conversión en 60 días, frente a $79.76 MXN de las campañas activas',
  },
  {
    rule: 'acct_conversion_value_map',
    signals: clientRuns({ conversion_actions: inflatedActions }),
    headline:
      '1 acción de lead no es principal y las 3 acciones de conversión tienen el mismo valor',
  },
  {
    rule: 'acct_competitor_terms',
    signals: clientRuns({ search_terms: competitorAndIntentTerms }),
    headline: 'Búsquedas de competidores: $340 MXN y 0 conversiones',
  },
  {
    rule: 'acct_google_recommendations_filtered',
    signals: clientRuns({
      recommendations: [
        ...recommendations('SITELINK_ASSET', 8),
        ...recommendations('KEYWORD', 6),
        ...recommendations('CAMPAIGN_BUDGET', 2, '1'),
        ...recommendations('CAMPAIGN_BUDGET', 2, 'gone'),
        ...recommendations('LEAD_FORM', 2),
      ],
    }),
    headline: '20 recomendaciones de Google, 10 valen la pena',
  },
  {
    rule: 'acct_client_executes_checklist',
    signals: clientRuns(
      {
        changes: [
          {
            changed_at: '2026-10-12T10:00:00-06:00',
            resource_type: 'CAMPAIGN',
            operation: 'UPDATE',
            campaign_id: '1',
            ad_group_id: null,
            changed_fields: ['network_settings.target_content_network'],
            client_type: 'GOOGLE_ADS_WEB_CLIENT',
            new_status: null,
          },
        ],
      },
      {
        checklist: [
          {
            id: 'display',
            label: 'Quitar Display de la red de Búsqueda',
            agreed_on: '2026-10-09',
            verify: {
              resource_type: 'CAMPAIGN',
              name_contains: null,
              field_pattern: 'network_settings',
              new_status: null,
            },
          },
        ],
      },
    ),
    headline: 'Acciones acordadas con el cliente: 1 de 1 aplicadas',
  },
  {
    rule: 'acct_device_split',
    signals: clientRuns({
      devices: [
        { campaign_id: '1', device: 'MOBILE', totals: totals(6000, 1, 3400) },
        { campaign_id: '1', device: 'DESKTOP', totals: totals(1000, 6, 212) },
      ],
    }),
    headline: 'Celular: 86% del gasto y 1 conversión; escritorio: 14% y 6 conversiones',
  },
  {
    rule: 'acct_intent_negatives',
    signals: clientRuns({ search_terms: competitorAndIntentTerms }),
    headline: '3 términos de búsqueda sin intención de compra: $290 MXN y 0 conversiones',
  },
  {
    rule: 'acct_course_line_split',
    signals: clientRuns(
      {
        campaigns: [
          campaign('1', 'Cursos ISO', { totals: { ...totals(9000, 7), conversions_value: 0 } }),
          campaign('2', 'ITSM 2026', { totals: { ...totals(1000, 0), conversions_value: 0 } }),
        ],
      },
      {
        course_lines: [
          {
            id: 'itsm',
            name: 'ITSM',
            target_share: 0.4,
            campaign_ids: ['2'],
            name_patterns: ['itsm'],
          },
          { id: 'iso', name: 'ISO', target_share: 0.6, campaign_ids: [], name_patterns: ['iso'] },
        ],
      },
    ),
    headline:
      'Gasto por línea de cursos: ITSM 10% frente a 40% acordado; ISO 90% frente a 60% acordado',
  },
  {
    rule: 'acct_lead_to_sale_funnel',
    signals: clientRuns({
      conversion_actions: [
        action('l', 'Lead', { all: 8, reported: 8 }),
        action('s', 'Compra', { category: 'PURCHASE', all: 1, reported: 1, value: 737 }),
      ],
      campaigns: [campaign('1', 'C', { totals: { ...totals(7350, 9), conversions_value: 737 } })],
    }),
    headline: '8 leads y 1 venta por $737 MXN: ROAS 0.10',
  },
];

describe('P8 cards speak the account language', () => {
  test('the scenarios cover all fifteen ideas', () => {
    expect(new Set(scenarios.map((s) => s.rule)).size).toBe(15);
  });

  for (const scenario of scenarios) {
    test(`${scenario.rule}: the title states its figure, and nothing on the card is English`, () => {
      const recs = fired(scenario.signals).recommendations.filter((r) =>
        r.rule.startsWith('acct_'),
      );
      const card = recs.find((r) => r.rule === scenario.rule)?.platform_card;
      expect(card?.variant === 'google_account_finding' && card.headline).toBe(scenario.headline);
      for (const r of recs) {
        expect({ rule: r.rule, english: readable(r).filter((t) => ENGLISH_WORD.test(t)) }).toEqual(
          { rule: r.rule, english: [] },
        );
      }
    });
  }
});

/**
 * The detectors run in `language` over the same signals, after the platform rules, the way
 * evaluatePlatformSignals runs them — evaluatePlatformSignals does not take a language yet,
 * so the run here starts from its platform-rule output and checks each card's contract the
 * way signalRules.ts's Run does. `language` undefined is the call signalRules.ts makes today.
 */
function firedIn(language: AccountLanguage | undefined, s: PlatformSignals) {
  const platform = fired(s);
  const recommendations: PlatformSignalRecommendation[] = platform.recommendations.filter(
    (r) => !r.rule.startsWith('acct_'),
  );
  const abstentions: PlatformSignalAbstention[] = platform.abstentions.filter(
    (a) => !a.rule.startsWith('acct_') && !a.suppressedBy?.startsWith('acct_'),
  );
  const { since, until } = s.window;
  const run: DetectorRun = {
    recommendations,
    abstentions,
    currency: s.currency,
    target: null,
    windowDays: Math.round((Date.parse(until) - Date.parse(since)) / 86_400_000) + 1,
    abstain: (rule, entityId, reason) => {
      abstentions.push({ rule, entityId, reason });
    },
    recommend: (r) => {
      const card = PlatformCardSchema.safeParse(r.platform_card);
      if (!card.success) {
        abstentions.push({ rule: r.rule, entityId: r.entity.id, reason: card.error.message });
        return;
      }
      recommendations.push({ ...r, needsApproval: true });
    },
    ref: (platform, level, nativeLevel, id, name) => ({
      platform,
      level,
      nativeLevel,
      id,
      accountId: s.account_id,
      ...(name ? { name } : {}),
    }),
  };
  evaluateAccountDetectors(run, s.google!, language ? { language } : undefined);
  return {
    recommendations: recommendations.filter((r) => r.rule.startsWith('acct_')),
    abstentions: abstentions.filter((a) => a.rule.startsWith('acct_')),
  };
}

/** What a stored checklist item says on an English account: the team writes it in English. */
function storedInEnglish(s: PlatformSignals): PlatformSignals {
  const profile = s.google?.profile;
  if (!profile) return s;
  const checklist = profile.checklist.map((item) =>
    item.id === 'display' ? { ...item, label: 'Remove Display from the Search network' } : item,
  );
  return { ...s, google: { ...s.google!, profile: { ...profile, checklist } } };
}

/** Everything on a card but its words: the figures both languages must share. */
const figures = (r: Recommendation) => {
  const card = r.platform_card;
  return {
    rule: r.rule,
    entity: r.entity,
    subject: r.subject_key,
    severity: r.severity,
    card:
      card.variant === 'google_account_finding'
        ? {
            recommend_only: card.recommend_only,
            unit: card.unit,
            facts: card.facts.length,
            bars: card.bars?.map((b) => [b.value, b.share, b.target_share, b.flagged]),
            checklist: card.checklist.map((c) => c.status),
            negatives: card.negatives?.map((n) => n.terms),
          }
        : null,
  };
};

const ENGLISH_HEADLINES: Record<string, string> = {
  acct_inflated_primary_conversion: 'Most of what Google counts as a conversion is a visit',
  acct_brand_vs_nonbrand: '60% of the search-term spend goes to brand searches',
  acct_capped_budget_locked:
    'EKATAR: 70% of impressions lost to budget, with a primary conversion that counts visits',
  acct_pmax_rescue_or_pause:
    'PMAX OCT: $4,043 MXN per conversion against a target CPA of $400 MXN',
  acct_quality_score_by_service:
    '2 keywords with QS 3 or less: $800 MXN, 80% of the keyword spend',
  acct_continuity_calendar: '5 days without ads: 2026-10-15 → 2026-10-19',
  acct_paused_beat_active:
    'Easy Fit (old PMax), paused: $20.66 MXN per conversion over 60 days, against $79.76 MXN for the active campaigns',
  acct_conversion_value_map:
    '1 lead action is not primary and all 3 conversion actions carry the same value',
  acct_competitor_terms: 'Competitor searches: $340 MXN and 0 conversions',
  acct_google_recommendations_filtered: '20 Google recommendations, 10 worth doing',
  acct_client_executes_checklist: 'Actions agreed with the client: 1 of 1 applied',
  acct_device_split: 'Mobile: 86% of the spend and 1 conversion; desktop: 14% and 6 conversions',
  acct_intent_negatives: '3 search terms with no purchase intent: $290 MXN and 0 conversions',
  acct_course_line_split:
    'Spend by course line: ITSM 10% against 40% agreed; ISO 90% against 60% agreed',
  acct_lead_to_sale_funnel: '8 leads and 1 sale worth $737 MXN: ROAS 0.10',
};

describe('P8 cards on an English account', () => {
  test('an English headline is pinned for every one of the fifteen ideas', () => {
    expect(Object.keys(ENGLISH_HEADLINES).sort()).toEqual(scenarios.map((s) => s.rule).sort());
  });

  test('no language is the call made today: Spanish, the same cards evaluatePlatformSignals emits', () => {
    for (const scenario of scenarios) {
      const today = fired(scenario.signals).recommendations.filter((r) =>
        r.rule.startsWith('acct_'),
      );
      expect(firedIn(undefined, scenario.signals).recommendations).toEqual(today);
      expect(firedIn('es', scenario.signals).recommendations).toEqual(today);
    }
  });

  for (const scenario of scenarios) {
    const signals = storedInEnglish(scenario.signals);

    test(`${scenario.rule}: the English title states the same figure, and nothing on the card is Spanish`, () => {
      const recs = firedIn('en', signals).recommendations;
      const card = recs.find((r) => r.rule === scenario.rule)?.platform_card;
      expect(card?.variant === 'google_account_finding' && card.headline).toBe(
        ENGLISH_HEADLINES[scenario.rule],
      );
      for (const r of recs) {
        expect(r.reason).toContain('The client runs this account');
        expect({ rule: r.rule, spanish: readable(r).filter((t) => SPANISH_WORD.test(t)) }).toEqual(
          { rule: r.rule, spanish: [] },
        );
      }
    });

    test(`${scenario.rule}: English and Spanish fire the same cards with the same figures`, () => {
      const es = firedIn('es', signals);
      const en = firedIn('en', signals);
      expect(en.recommendations.map(figures)).toEqual(es.recommendations.map(figures));
      expect(en.abstentions).toEqual(es.abstentions);
    });
  }
});
