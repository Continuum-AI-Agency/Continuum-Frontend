import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { expect, type Page, test } from '@playwright/test';
import { createClient } from '@supabase/supabase-js';
import { mintAccessTokenForEmail, mintSessionForEmail } from './support/auth';
import { createBenchRecorder } from './support/benchRecorder';
import { loadProdSupabaseEnv, PROD_SUPABASE_URL } from './support/prodEnv';

// ---------------------------------------------------------------------------
// optimizer:ad-replay:e2e:bench — the ad replay, played end to end on real data.
//
// Drives the real optimizer UI against prod: the owner opens a portfolio, charts an ad set's
// creatives, opens Replay and lets it play to the end. The page's OWN payloads are captured
// off the wire (the ad_daily_trends RPC and the optimizer-status action feed), and the
// screen is graded against them, node by node:
//   - the replayed creative is the ad set's top spender;
//   - every KPI figure's raw value equals the sum/ratio re-derived here from the payload
//     (ratios from sums, never an average of daily ratios);
//   - each KPI row draws one bar per delivered day;
//   - the footer's action count equals the actions on the ad or its ad set inside the
//     series window, and when there is one the replay visibly stopped on it.
//
// The target is a real Easy Fit ad set the optimizer moved budget on in the last 30 days.
// Read-only apart from the bench user's active-brand preference row, restored in afterAll.
// ---------------------------------------------------------------------------

loadProdSupabaseEnv();

const BENCH = 'optimizer:ad-replay:e2e:bench';
const OWNER_EMAIL = 'mercadotecniavivo@gmail.com';
const BRAND_ID = '148583e0-5538-462b-8d3a-acd25b80344e';
const ACCOUNT_ID = '521903353286118';
const PORTFOLIO_NAME = 'Conversaciones Whatsapp';
const ADSET_ID = process.env.AD_REPLAY_ADSET_ID ?? '120252387195420236';
const SHOTS_DIR = resolve(process.cwd(), 'e2e/.artifacts/ad-replay');

type Point = {
  date: string;
  spend: number;
  impressions: number;
  clicks: number;
  purchases: number;
  purchase_value: number;
};
type Trend = { ad_id: string; ad_name: string | null; series: Point[] };
type ActionRow = { id: string; ts: string; op: string; entity_id?: string | null };

const recorder = createBenchRecorder(BENCH, [
  'Meta only: ad_daily_trends has no Google per-ad series, so the Google hop is not exercised.',
]);
const admin = createClient(PROD_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY as string, {
  auth: { persistSession: false },
});
const residue = { userId: '', previousBrand: null as string | null };

async function selectBrand(brandId: string | null): Promise<void> {
  if (!brandId) return;
  const { error } = await admin
    .schema('brand_profiles')
    .from('user_brand_preferences')
    .upsert(
      { user_id: residue.userId, active_brand_id: brandId, updated_at: new Date().toISOString() },
      { onConflict: 'user_id' },
    );
  if (error) throw new Error(`[ad-replay-bench] brand switch failed: ${error.message}`);
}

/** Every action row the page fetched, across however many feed pages it read. */
function collectActions(page: Page): Map<string, ActionRow> {
  const rows = new Map<string, ActionRow>();
  page.on('response', async (response) => {
    if (!response.url().includes('/functions/v1/optimizer-status')) return;
    if (!response.request().postData()?.includes('"view":"actions"')) return;
    const body = (await response.json().catch(() => null)) as { actions?: ActionRow[] } | null;
    for (const row of body?.actions ?? []) rows.set(row.id, row);
  });
  return rows;
}

function expectedAggregates(series: Point[]) {
  const sum = (pick: (p: Point) => number) => series.reduce((total, p) => total + pick(p), 0);
  const spend = sum((p) => p.spend);
  const impressions = sum((p) => p.impressions);
  const clicks = sum((p) => p.clicks);
  const purchases = sum((p) => p.purchases);
  return {
    spend,
    impressions,
    purchases,
    ctr: impressions > 0 ? (clicks / impressions) * 100 : null,
    cpc: clicks > 0 ? spend / clicks : null,
    cpa: purchases > 0 ? spend / purchases : null,
  };
}

test.describe.configure({ mode: 'serial' });

test.beforeAll(async () => {
  const token = await mintAccessTokenForEmail(OWNER_EMAIL);
  residue.userId = JSON.parse(Buffer.from(token.split('.')[1], 'base64').toString()).sub;
  const { data } = await admin
    .schema('brand_profiles')
    .from('user_brand_preferences')
    .select('active_brand_id')
    .eq('user_id', residue.userId)
    .maybeSingle();
  residue.previousBrand = (data as { active_brand_id: string } | null)?.active_brand_id ?? null;
  await selectBrand(BRAND_ID);
  mkdirSync(SHOTS_DIR, { recursive: true });
});

test.afterAll(async () => {
  await selectBrand(residue.previousBrand);
  recorder.print();
});

test('the replay plays an ad set’s top creative and every figure matches its payload', async ({
  browser,
}) => {
  const context = await browser.newContext({
    storageState: await mintSessionForEmail(OWNER_EMAIL),
  });
  const page = await context.newPage();
  const actions = collectActions(page);

  try {
    await recorder.step('owner opens the portfolio on the Easy Fit account', async () => {
      await page.goto('/scale?tab=performance', { waitUntil: 'domcontentloaded' });
      const accountPicker = page.getByRole('combobox').first();
      await expect(accountPicker).toBeEnabled({ timeout: 180_000 });
      await accountPicker.click();
      await page.getByPlaceholder('Search ad accounts...').fill(ACCOUNT_ID);
      await page.getByRole('option').filter({ hasText: ACCOUNT_ID }).first().click();
      await expect(page.getByRole('status').filter({ hasText: 'Loading optimizer' })).toHaveCount(
        0,
        { timeout: 120_000 },
      );
      await page.getByRole('tab', { name: /^Portfolios/ }).click();
      await page.getByText(PORTFOLIO_NAME).first().click();
      await expect(page.getByRole('tab', { name: 'Performance' })).toBeVisible({
        timeout: 120_000,
      });
    });

    const trends = await recorder.step(
      'charting the ad set reads its per-ad daily series',
      async () => {
        const trendsResponse = page.waitForResponse(
          (response) =>
            response.url().includes('/rpc/paid_media_get_ad_daily_trends') &&
            (response.request().postData() ?? '').includes(ADSET_ID),
          { timeout: 120_000 },
        );
        await page.getByPlaceholder('Search ad sets by name or ID…').fill(ADSET_ID);
        await page
          .getByRole('button', { name: /^Chart the creatives in/ })
          .first()
          .click();
        const body = (await (await trendsResponse).json()) as { ads: Trend[] };
        const playable = body.ads.filter((trend) => trend.series.length >= 2);
        expect(
          playable.length,
          'the ad set has no creative with two delivered days',
        ).toBeGreaterThan(0);
        return playable;
      },
    );

    const top = [...trends].sort(
      (a, b) => expectedAggregates(b.series).spend - expectedAggregates(a.series).spend,
    )[0];
    const replay = page.locator('[data-slot="ad-replay"]');

    await recorder.step('the Replay view opens inline on the top-spend creative', async () => {
      // Inline in the Creatives panel: the Replay view swaps the compare chart in place.
      await page
        .getByRole('radio', { name: 'Replay a creative' })
        .or(page.getByRole('button', { name: 'Replay a creative' }))
        .first()
        .click();
      await expect(replay).toBeVisible();
      if (trends.length > 1) {
        await expect(replay.locator('button[aria-pressed="true"]').first()).toBeVisible();
      }
      await expect(replay.getByText(new RegExp(`Day \\d+ of ${top.series.length}`))).toBeVisible({
        timeout: 60_000,
      });
    });

    const first = top.series[0].date;
    const last = top.series.at(-1)?.date ?? first;
    const expectedActions = () =>
      [...actions.values()].filter(
        (row) =>
          row.op !== 'setting' &&
          (row.entity_id === top.ad_id || row.entity_id === ADSET_ID) &&
          row.ts.slice(0, 10) >= first &&
          row.ts.slice(0, 10) <= last,
      );

    await recorder.step('the replay plays to the end, stopping on optimizer actions', async () => {
      let sawHold = false;
      const deadline = Date.now() + 120_000;
      while (Date.now() < deadline) {
        if (
          await replay
            .getByText('Optimizer acted')
            .isVisible()
            .catch(() => false)
        ) {
          if (!sawHold) await page.screenshot({ path: resolve(SHOTS_DIR, 'hold.png') });
          sawHold = true;
        }
        if (
          await replay
            .getByText('Replay complete')
            .isVisible()
            .catch(() => false)
        )
          break;
        await page.waitForTimeout(150);
      }
      await expect(replay.getByText('Replay complete')).toBeVisible();
      await replay.screenshot({ path: resolve(SHOTS_DIR, 'complete.png') });
      // Both themes ship: capture the same state in dark, then put the page back.
      const setTheme = (theme: 'light' | 'dark') =>
        page.evaluate((value) => {
          const root = document.documentElement;
          root.dataset.theme = value;
          root.classList.remove('light', 'dark');
          root.classList.add(value);
        }, theme);
      await setTheme('dark');
      await replay.screenshot({ path: resolve(SHOTS_DIR, 'complete-dark.png') });
      await setTheme('light');
      const count = expectedActions().length;
      await expect(
        replay.getByText(`${count} optimizer ${count === 1 ? 'action' : 'actions'}`),
      ).toBeVisible();
      if (count > 0)
        expect(sawHold, 'an action was in range but the replay never stopped on it').toBe(true);
      // Independent of the page's feed: every money write in the ledger on this ad set (or the
      // replayed ad) inside the window must be among the ones the replay counted. Read through
      // the RPC — the optimizer schema is not exposed to PostgREST, so a direct table read
      // would come back empty and make this check incapable of failing.
      const { data: ledgerRows, error } = await admin.rpc('optimizer_list_actions', {
        p_brand_id: BRAND_ID,
        p_limit: 500,
        p_since: `${first}T00:00:00Z`,
      });
      if (error) throw new Error(`[ad-replay-bench] optimizer_list_actions: ${error.message}`);
      const ledger = ((ledgerRows ?? []) as (ActionRow & { family: string })[]).filter(
        (row) =>
          row.family === 'money' &&
          (row.entity_id === top.ad_id || row.entity_id === ADSET_ID) &&
          row.ts.slice(0, 10) <= last,
      );
      const counted = new Set(expectedActions().map((row) => row.id));
      const missing = ledger.filter((row) => !counted.has(row.id));
      expect(missing, 'ledger writes the replay did not count').toEqual([]);
      recorder.record(
        'actions in window',
        'PASS',
        `${count} action(s), ${ledger.length} ledger money write(s), hold seen: ${sawHold}`,
      );
    });

    await recorder.step('every KPI figure equals the payload, re-derived from sums', async () => {
      const expected = expectedAggregates(top.series);
      for (const [key, value] of Object.entries(expected)) {
        const node = replay.locator(`[data-figure="replay.${key}"]`);
        await expect(node, `replay.${key} is missing`).toHaveCount(1);
        const raw = await node.getAttribute('data-figure-raw');
        if (value == null) {
          expect(raw, `replay.${key} should be empty`).toBe('');
        } else {
          expect(Number(raw), `replay.${key}`).toBeCloseTo(value, 4);
        }
      }
      const headerSpend = replay.locator('[data-figure="replay.spend-so-far"]');
      expect(Number(await headerSpend.getAttribute('data-figure-raw'))).toBeCloseTo(
        expected.spend,
        4,
      );
      expect(await headerSpend.getAttribute('data-figure-currency')).toBe('MXN');
    });

    await recorder.step('the chart scrubs by keyboard', async () => {
      const slider = replay.getByRole('slider', { name: 'Replay day' });
      const days = top.series.length;
      await expect(slider).toHaveAttribute('aria-valuenow', String(days));
      await slider.focus();
      await page.keyboard.press('ArrowLeft');
      await expect(slider).toHaveAttribute('aria-valuenow', String(days - 1));
      await expect(replay.getByText('Replay paused')).toBeVisible();
      await page.keyboard.press('Home');
      await expect(slider).toHaveAttribute('aria-valuenow', '0');
      await page.keyboard.press('End');
      await expect(slider).toHaveAttribute('aria-valuenow', String(days));
    });

    await recorder.step('each KPI row draws one bar per delivered day', async () => {
      const bars = replay.locator('[data-slot="replay-bars"]');
      await expect(bars).toHaveCount(7);
      for (let row = 0; row < 7; row++) {
        await expect(bars.nth(row).locator('> span')).toHaveCount(top.series.length);
      }
    });
  } finally {
    await context.close();
  }
});
