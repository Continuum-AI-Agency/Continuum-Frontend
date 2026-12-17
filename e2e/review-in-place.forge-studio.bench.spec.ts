import { expect, type Page, test } from '@playwright/test';
import { createClient } from '@supabase/supabase-js';
import { type MintedSession, mintSessionBundleForEmail } from './support/auth';
import {
  FORGE_FIXTURE,
  installForgeFixtures,
  STARCRAFT_BRAND_ID,
} from './support/forge-studio-fixtures';
import { loadForgeHostedEnv, PROD_SUPABASE_URL } from './support/forgeHosted';

// Screenshots of "Review in place": the Library's asset detail opened from a Forge job and from an
// approval card. Fixture backend; the Library side is a REAL StarCraft asset read from prod (read only).
const { publishableKey, serviceRoleKey } = loadForgeHostedEnv();
const OWNER_EMAIL = 'duane@continuumai.agency';
const ASSET = '63db8d43-a823-463f-ad60-249afbd6485e'; // StarCraft image, 1 comment, in_review, 1 version
const SHOTS = process.env.REVIEW_SHOTS_DIR ?? '/tmp/review-shots';
let session: MintedSession | null = null;

test.beforeAll(async () => {
  test.setTimeout(120_000);
  session = await mintSessionBundleForEmail(OWNER_EMAIL);
  const claims = JSON.parse(
    Buffer.from(session.accessToken.split('.')[1] ?? '', 'base64url').toString(),
  );
  const member = createClient(PROD_SUPABASE_URL, publishableKey, {
    global: { headers: { Authorization: `Bearer ${session.accessToken}` } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { error } = await member.schema('brand_profiles').from('user_session_brands').upsert(
    {
      user_id: claims.sub,
      session_id: claims.session_id,
      active_brand_id: STARCRAFT_BRAND_ID,
      updated_at: new Date().toISOString(),
    },
    { onConflict: 'user_id,session_id' },
  );
  if (error) throw new Error(error.message);
});

test.afterAll(async () => {
  if (!session) return;
  const admin = createClient(PROD_SUPABASE_URL, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  await admin.auth.admin.signOut(session.accessToken, 'local').catch(() => undefined);
});

const shot = (page: Page, name: string) => page.screenshot({ path: `${SHOTS}/${name}.png` });

test('review in place', async ({ browser }) => {
  test.setTimeout(600_000);
  if (!session) throw new Error('no session');
  const context = await browser.newContext({
    storageState: session.state,
    viewport: { width: 1440, height: 900 },
  });
  const fixtures = await installForgeFixtures(context);
  const delivered = fixtures.state.jobs.find(
    (job) => job.label === FORGE_FIXTURE.jobs.deliveredLabel,
  );
  if (!delivered) throw new Error('no delivered job');
  delivered.outputs = delivered.outputs.map((output) => ({ ...output, assetId: ASSET }));
  const json = (path: string, body: (url: URL) => unknown) =>
    context.route(
      (url) => url.pathname === path,
      async (route) => {
        const origin = (await route.request().headerValue('origin')) ?? '*';
        const headers = {
          'access-control-allow-origin': origin,
          'access-control-allow-credentials': 'true',
          'access-control-allow-headers': 'Content-Type, Authorization, Accept',
          'access-control-allow-methods': 'GET, OPTIONS',
        };
        if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers });
        await route.fulfill({
          status: 200,
          headers: { ...headers, 'content-type': 'application/json' },
          body: JSON.stringify(body(new URL(route.request().url()))),
        });
      },
    );
  await json('/api/ai-studio/renders/library-state', () => ({
    items: [
      {
        assetId: ASSET,
        reviewStatus: 'in_review',
        versionNumber: 1,
        versionCount: 1,
        commentCount: 1,
      },
    ],
  }));
  const now = new Date().toISOString();
  await json('/api/ai-studio/renders/approvals', () => ({
    approvals: [
      {
        id: '0b5c1d2e-3f40-4a51-8b62-7c83d94ea5f6',
        brandId: STARCRAFT_BRAND_ID,
        picinst: 'starcraft',
        environmentKey: null,
        taskUid: delivered.taskUid,
        batchId: 'batch-1',
        groupKey: null,
        action: 'replace',
        campaignId: null,
        adsetId: null,
        adId: null,
        files: [
          {
            url: delivered.outputs[0]?.url ?? 'https://example.com/a.png',
            adCopy: 'Build your army',
            adStatus: 'PAUSED',
            landingUrl: null,
          },
        ],
        status: 'pending',
        decidedBy: null,
        decidedByName: null,
        decidedAt: null,
        decisionReason: null,
        deliveryReceipts: [],
        createdAt: now,
        updatedAt: now,
        packageId: null,
        expiresAt: null,
        decidedByDisplayName: null,
        decidedVia: null,
      },
    ],
  }));

  const page = await context.newPage();
  await page.goto('/forge', { waitUntil: 'domcontentloaded' });
  await expect(page.getByRole('heading', { level: 1, name: 'Forge' })).toBeVisible({
    timeout: 240_000,
  });
  const tab = page.getByRole('tab', { name: /^Render ledger/ });
  await expect(async () => {
    await tab.click();
    await expect(tab).toHaveAttribute('aria-selected', 'true', { timeout: 1_000 });
  }).toPass({ timeout: 60_000 });

  // 1. The approvals queue: each card carries Review beside Open in Library.
  const approvals = page.getByRole('button', { name: /^Pending approvals/ });
  if ((await approvals.getAttribute('aria-expanded')) === 'false') await approvals.click();
  const row = page.getByRole('row').filter({ hasText: '0/1 approved' }).first();
  await expect(row).toBeVisible({ timeout: 60_000 });
  await shot(page, '1-approvals-and-ledger');

  // 2. The ledger's review pill opens the review, not the row; closing leaves the ledger as it was.
  await row.getByTestId('forge-review-in-place').click();
  const dialog = page.getByRole('dialog').last();
  await expect(dialog.getByText('wheel')).toBeVisible({ timeout: 60_000 });
  await dialog.getByText('wheel').click();
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden({ timeout: 30_000 });
  await expect(row).toBeVisible();

  // 3. The job detail: the Library state first in the facts, Review as a button.
  await row.getByText('StarCraft Promo').click();
  const inLibrary = page.getByRole('list', { name: 'In the Library' });
  await page.waitForTimeout(3000);
  if (!(await inLibrary.isVisible())) {
    await page.getByText(FORGE_FIXTURE.jobs.deliveredLabel, { exact: true }).first().click();
  }
  await expect(inLibrary).toBeVisible({ timeout: 60_000 });
  await page.waitForTimeout(1500); // the view transition paints the old view first
  await shot(page, '2-job-detail');

  // 4. Review opens the Library's own detail over the Forge.
  await inLibrary.getByTestId('forge-review-in-place').click();
  await expect(dialog.getByText('wheel')).toBeVisible({ timeout: 60_000 });
  await page.waitForTimeout(1500);
  await shot(page, '3-review-open');
  await context.close();
});
