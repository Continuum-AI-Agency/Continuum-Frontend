/** The Render ledger on a DEPLOYED Frontend reads the deployed Backend's jobs.
 * Run from Frontend: bun run forge:ledger:live:bench [appUrl] [brandId]
 * appUrl defaults to beta, brandId to the bench brand. Read-only: signs in as the brand's owner,
 * opens Forge → Render ledger, renders nothing, and revokes its own session at the end.
 * Guards the 2026-12-02 break: the Backend named each job's `bindingId`, the strict job schema
 * refused it, and the ledger read "No renders yet" over a 200 that held every job.
 */
import assert from 'node:assert/strict';
import { createClient } from '@supabase/supabase-js';
import { chromium } from 'playwright';
import { Recorder } from '../../Continuum-Backend/scripts/_bench/recorder';
import { mintSessionBundleForEmail, pinSessionBrand, revokeBenchSession } from './support/auth';
import { loadProdSupabaseEnv } from './support/prodEnv';

const BENCH_BRAND = 'b411bba9-d09c-4892-9b86-5ff340ce64e5';
const [app = 'https://app.beta.trycontinuum.ai', brandId = BENCH_BRAND] = process.argv.slice(2);
const rec = new Recorder('forge:ledger:live');
const { url, serviceRoleKey } = loadProdSupabaseEnv();
// The session cookie is written for this host.
process.env.PLAYWRIGHT_BASE_URL = app;
const admin = createClient(url, serviceRoleKey, { auth: { persistSession: false } });

let browser: Awaited<ReturnType<typeof chromium.launch>> | undefined;
let context: import('playwright').BrowserContext | undefined;
let session: Awaited<ReturnType<typeof mintSessionBundleForEmail>> | undefined;
try {
  const brand = await admin
    .schema('brand_profiles')
    .from('brand_profiles')
    .select('created_by')
    .eq('id', brandId)
    .single();
  assert.ifError(brand.error);
  const jobs = await admin
    .schema('media')
    .from('ad_render_jobs')
    .select('id', { count: 'exact', head: true })
    .eq('brand_id', brandId);
  assert.ifError(jobs.error);
  assert((jobs.count ?? 0) > 0, `brand ${brandId} has no render jobs to list`);
  const owner = await admin.auth.admin.getUserById(brand.data!.created_by);
  assert.ifError(owner.error);
  session = await mintSessionBundleForEmail(owner.data.user!.email!);
  await pinSessionBrand(session.accessToken, brandId);

  browser = await chromium.launch({ headless: true });
  context = await browser.newContext({
    storageState: session.state,
    viewport: { width: 1440, height: 1000 },
  });
  const page = await context.newPage();
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text());
  });
  const listed = page.waitForResponse(
    (response) => response.url().includes('/api/ai-studio/renders/jobs?') && response.request().method() === 'GET',
    { timeout: 120_000 },
  );
  await page.goto(`${app}/forge`, { waitUntil: 'domcontentloaded', timeout: 120_000 });
  await page.getByRole('heading', { name: 'Forge', exact: true }).waitFor({ timeout: 120_000 });
  const tab = page.getByRole('tab', { name: /Render ledger/ });
  for (const deadline = Date.now() + 60_000; ; ) {
    await tab.click();
    if ((await tab.getAttribute('aria-selected')) === 'true') break;
    assert(Date.now() < deadline, 'Render ledger tab did not hydrate');
    await Bun.sleep(500);
  }
  const response = await listed;
  const body = (await response.json()) as { items?: unknown[] };
  rec.check(
    'The jobs API answers the ledger with this brand\'s jobs',
    response.status() === 200 && (body.items?.length ?? 0) > 0,
    `HTTP ${response.status()}, ${body.items?.length ?? 0} items`,
  );
  // "No renders yet" also paints while the first (cached) read is still pending, so the
  // outcome is the loaded count arriving, not the first text the grid shows.
  await page
    .waitForFunction(() => /\d+ renders? loaded/.test(document.body.textContent ?? ''), undefined, {
      timeout: 30_000,
    })
    .catch(() => undefined);
  const text = (await page.locator('body').textContent()) ?? '';
  // The count, not the absence of "No renders yet": hidden tab panels carry that string too, and
  // a refused response is swallowed by the grid, so the console never says why it is empty.
  const loaded = Number(/(\d+) renders? loaded/.exec(text)?.[1] ?? 0);
  rec.check(
    'The ledger shows every job the API answered',
    loaded > 0 && loaded === (body.items?.length ?? 0),
    loaded ? `${loaded} renders loaded` : `no loaded count; ${errors.length} console errors`,
  );
  rec.note(`${app}, brand ${brandId}, ${jobs.count} jobs in the database`);
  rec.note('Not exercised: a batch confirm (it would render). Its response wraps the same job schema.');
} catch (error) {
  rec.record('Bench ran to the end', 'FAIL', error instanceof Error ? error.message : String(error));
} finally {
  if (session) {
    const revoked = await revokeBenchSession(
      context ? await context.storageState() : session.state,
      session.accessToken,
    );
    rec.check('Bench session revoked', revoked.revoked && revoked.pinsLeft === 0, revoked.detail);
  }
  await browser?.close();
}
rec.finish({ json: true });
