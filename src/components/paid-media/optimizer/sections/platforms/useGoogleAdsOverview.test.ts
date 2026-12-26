import { describe, expect, it, mock } from 'bun:test';
import { FunctionsHttpError } from '@supabase/supabase-js';
import recorded from './__fixtures__/google-agenciademo-paid-media-metrics.json';
import {
  ambiguousAccountOverview,
  ambiguousTopCampaigns,
} from './__fixtures__/googleAmbiguousResultBasis';

// The edge is the boundary under test: what the page sends to paid-media-metrics and what it
// does with the answer. The client is replaced; the parsing and the fold are the real ones.
type Invoke = (
  name: string,
  options: { body: Record<string, unknown> },
) => Promise<{ data: unknown; error: unknown }>;
let invoke: Invoke = async () => ({ data: null, error: null });
const calls: { name: string; body: Record<string, unknown> }[] = [];
mock.module('@/lib/supabase/client', () => ({
  createSupabaseBrowserClient: () => ({
    functions: {
      invoke: (name: string, options: { body: Record<string, unknown> }) => {
        calls.push({ name, body: options.body });
        return invoke(name, options);
      },
    },
  }),
}));

const { fetchGoogleAdsOverview, googleReadFailure, portfolioGoalOf } = await import(
  './useGoogleAdsOverview'
);

const WINDOW = { since: '2026-09-30', until: '2026-10-06' };

describe('fetchGoogleAdsOverview', () => {
  it('reads google-ads account_overview and top_campaigns for the granted customer', async () => {
    calls.length = 0;
    invoke = async (_name, { body }) => ({
      data: body.scope === 'account_overview' ? recorded.account_overview : recorded.top_campaigns,
      error: null,
    });
    const overview = await fetchGoogleAdsOverview('brand-1', '7000001002', {
      since: '2026-09-30',
      until: '2026-10-06',
    });
    // The platform rides in the URL too: the client time limit chooses by URL.
    expect(calls.map((call) => [call.name, call.body.platform, call.body.scope])).toEqual([
      ['paid-media-metrics?platform=google-ads', 'google-ads', 'account_overview'],
      ['paid-media-metrics?platform=google-ads', 'google-ads', 'top_campaigns'],
    ]);
    expect(calls[0]?.body).toMatchObject({ brandId: 'brand-1', accountId: '7000001002' });
    expect(calls[1]?.body).toMatchObject({ kpi: 'spend', limit: 50 });
    // The window the producer reads — 7 complete days ending yesterday — not the edge's
    // `last_7d`, which runs to today and covers 8 days.
    for (const call of calls) {
      expect(call.body.range).toEqual({
        preset: 'custom',
        since: '2026-09-30',
        until: '2026-10-06',
      });
    }
    // Major units straight from the handler: 55,205.26 MXN, not 552.05.
    expect(overview.spend).toBe(55205.2636);
    expect(overview.groups.map((group) => group.label)).toEqual(['Search', 'Display']);
  });

  it("surfaces the edge's own error message, not a generic one", async () => {
    invoke = async () => ({
      data: null,
      error: new Error('Google Ads account not configured or access token missing'),
    });
    await expect(fetchGoogleAdsOverview('brand-1', '7000001002', WINDOW)).rejects.toThrow(
      'Google Ads account not configured or access token missing',
    );
  });

  it('keeps the edge’s error code, so a refused login can offer to reconnect', async () => {
    invoke = async () => ({
      data: null,
      error: new FunctionsHttpError(
        new Response(
          JSON.stringify({
            error:
              'Google refused this connection’s login (revoked or expired). Reconnect Google in Settings → Integrations.',
            errorCode: 'TOKEN_EXPIRED',
            platform: 'google',
          }),
          { status: 409 },
        ),
      ),
    });
    const failure = await fetchGoogleAdsOverview('brand-1', '7000001002', WINDOW).catch(
      (error: unknown) => error,
    );
    expect(failure).toBeInstanceOf(Error);
    expect((failure as Error).message).toContain('Reconnect Google');
    expect((failure as { code?: unknown }).code).toBe('TOKEN_EXPIRED');
  });

  it('reads an account with no single result instead of calling its shape unknown', async () => {
    invoke = async (_name, { body }) => ({
      data: body.scope === 'account_overview' ? ambiguousAccountOverview : ambiguousTopCampaigns,
      error: null,
    });
    const overview = await fetchGoogleAdsOverview('brand-1', '7000001002', WINDOW);
    expect(overview.resultsDefined).toBe(false);
    expect(overview.conversions).toBeNull();
    expect(overview.groups.map((group) => group.label)).toEqual(['Search', 'Display']);
  });

  it('refuses a payload it does not know rather than print zeros', async () => {
    invoke = async () => ({ data: { rows: 'nope' }, error: null });
    await expect(fetchGoogleAdsOverview('brand-1', '7000001002', WINDOW)).rejects.toThrow(
      'shape this page does not know',
    );
  });
});

describe("the portfolios' goal result (Ramiro, 2026-10-28)", () => {
  it('names it on both reads, so the header and the campaign types count the same result', async () => {
    calls.length = 0;
    invoke = async (_name, { body }) => ({
      data: body.scope === 'account_overview' ? recorded.account_overview : recorded.top_campaigns,
      error: null,
    });
    await fetchGoogleAdsOverview('brand-1', '7000001002', WINDOW, 'leads');
    expect(calls.map((call) => call.body.resultBucket)).toEqual(['leads', 'leads']);
    calls.length = 0;
    await fetchGoogleAdsOverview('brand-1', '7000001002', WINDOW, null);
    expect(calls.every((call) => !('resultBucket' in call.body))).toBe(true);
  });

  it("is the one result the brand's live Google portfolios are held to", () => {
    const portfolio = (objective: string, status = 'active') => ({ objective, status });
    expect(portfolioGoalOf([portfolio('lead'), portfolio('lead')])).toBe('leads');
    expect(portfolioGoalOf([portfolio('lead'), portfolio('purchase', 'archived')])).toBe('leads');
    expect(portfolioGoalOf([portfolio('lead'), portfolio('purchase')])).toBeNull();
    expect(portfolioGoalOf([portfolio('traffic')])).toBeNull();
    expect(portfolioGoalOf([])).toBeNull();
  });
});

// PP-DT-B-google-error-states-conflated, residual (deep test 2026-10-31, lane K): the edge answers
// one 404 "Google Ads account not configured or access token missing" both when the caller's role
// cannot read Google (the token RPC admits owner, admin and operator) and when no live Google
// grant reaches the brand's account. The two have different fixes — ask an owner, or grant the
// account — so the tab tells them apart from the caller's own role on the brand.
describe('a Google read the edge refused for no access', () => {
  const noAccess = () =>
    new FunctionsHttpError(
      new Response(
        JSON.stringify({ error: 'Google Ads account not configured or access token missing' }),
        { status: 404 },
      ),
    );
  const ACCOUNT = {
    platform: 'google_ads',
    account_id: '7000001005',
    name: 'Marca Rosa',
    status: null,
    currency: 'MXN',
  } as const;

  it('keeps the HTTP status of the refusal', async () => {
    invoke = async () => ({ data: null, error: noAccess() });
    const failure = await fetchGoogleAdsOverview('brand-1', '7000001005', WINDOW).catch(
      (error: unknown) => error,
    );
    expect((failure as { status?: unknown }).status).toBe(404);
  });

  it('is a role a viewer lacks: ask an owner', async () => {
    invoke = async () => ({ data: null, error: noAccess() });
    const failure = await fetchGoogleAdsOverview('brand-1', '7000001005', WINDOW).catch(
      (error: unknown) => error,
    );
    expect(googleReadFailure(failure, ACCOUNT, 'viewer')).toEqual({
      status: 'no-role',
      account: ACCOUNT,
    });
  });

  it('is a grant missing when the role can read Google: grant the account', async () => {
    invoke = async () => ({ data: null, error: noAccess() });
    const failure = await fetchGoogleAdsOverview('brand-1', '7000001005', WINDOW).catch(
      (error: unknown) => error,
    );
    for (const role of ['owner', 'admin', 'operator'] as const) {
      expect(googleReadFailure(failure, ACCOUNT, role)).toEqual({
        status: 'no-access',
        account: ACCOUNT,
      });
    }
  });

  it('waits for the role, and keeps the edge’s words when the role cannot be read', async () => {
    invoke = async () => ({ data: null, error: noAccess() });
    const failure = await fetchGoogleAdsOverview('brand-1', '7000001005', WINDOW).catch(
      (error: unknown) => error,
    );
    expect(googleReadFailure(failure, ACCOUNT, undefined)).toEqual({ status: 'loading' });
    expect(googleReadFailure(failure, ACCOUNT, null)).toMatchObject({
      status: 'error',
      message: 'Google Ads account not configured or access token missing',
    });
  });

  it('still offers to reconnect a login Google refused, whatever the role', () => {
    const refused = Object.assign(new Error('Google refused this connection’s login.'), {
      code: 'TOKEN_EXPIRED',
      status: 409,
    });
    expect(googleReadFailure(refused, ACCOUNT, 'viewer')).toMatchObject({
      status: 'error',
      reconnect: true,
    });
  });
});
