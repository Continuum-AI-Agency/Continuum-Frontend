#!/usr/bin/env bun
/**
 * settings:skills:e2e:bench — Settings → Skills on a deployed build, as a throwaway admin of the
 * bench brand in a real Chrome. It browses (the library starts folded, a search opens it, a
 * picked row shows in the pane, arrow keys walk the list), copies a library skill into a brand
 * skill, edits it in the pane, archives it through the confirm dialog, then creates and
 * archives a prompt. Each write is checked against its database row. The rows it made and the
 * user are deleted when the run ends.
 *
 * Run: `bun run settings:skills:e2e:bench -- --url https://<preview>.vercel.app [--shots <dir>]`
 *
 * Chrome runs with web security off: Vercel previews are outside the Backend's CORS allowlist.
 */
import { randomUUID } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { createClient } from '@supabase/supabase-js';
import { chromium, type Locator, type Page } from 'playwright';
import { mintSessionBundleForEmail } from './support/auth';
import { createBenchRecorder } from './support/benchRecorder';
import { loadProdSupabaseEnv } from './support/prodEnv';

const BENCH_BRAND = 'b411bba9-d09c-4892-9b86-5ff340ce64e5';
const LIBRARY_SKILL = 'Hook Patterns';

const arg = (name: string) => {
  const index = process.argv.indexOf(`--${name}`);
  return index > -1 ? process.argv[index + 1] : undefined;
};
const base = arg('url')?.replace(/\/$/, '');
if (!base) {
  console.error('usage: settings:skills:e2e:bench -- --url <deployment> [--shots <dir>]');
  process.exit(2);
}
const shots = arg('shots');
if (shots) mkdirSync(shots, { recursive: true });

const env = loadProdSupabaseEnv({
  frontend: process.env.SETTINGS_BENCH_FE_ENV,
  backend: process.env.SETTINGS_BENCH_BE_ENV,
});
process.env.NEXT_PUBLIC_SUPABASE_URL = env.url;
process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_DEFAULT_KEY = env.publishableKey;
process.env.SUPABASE_SERVICE_ROLE_KEY = env.serviceRoleKey;
process.env.PLAYWRIGHT_BASE_URL = base;
const admin = createClient(env.url, env.serviceRoleKey, {
  auth: { autoRefreshToken: false, persistSession: false },
});

const notes: string[] = [];
const recorder = createBenchRecorder('settings:skills:e2e:bench', notes);
const tag = randomUUID().slice(0, 8);
const skillName = `bench-skills-browser-${tag}`;
const promptName = `bench-prompt-browser-${tag}`;
let userId: string | null = null;
// The live Backend has had no prompts route since the prompt library shipped: the card must then
// step aside, and the create step says it was skipped instead of failing on it.
let promptRouteMissing = false;

async function createAdmin() {
  const email = `bench+settings-skills-${tag}@trycontinuum.ai`;
  const created = await admin.auth.admin.createUser({
    email,
    email_confirm: true,
    user_metadata: { full_name: 'Bench skills', ui_locale: 'en' },
  });
  if (created.error) throw created.error;
  userId = created.data.user.id;
  const granted = await admin
    .schema('brand_profiles')
    .from('permissions')
    .insert({ brand_profile_id: BENCH_BRAND, user_id: userId, role: 'admin', email });
  if (granted.error) throw granted.error;
  return email;
}

const skillRow = async () => {
  const { data, error } = await admin
    .schema('skills')
    .from('skills')
    .select('id, status, description, directives')
    .eq('brand_id', BENCH_BRAND)
    .eq('name', skillName)
    .maybeSingle();
  if (error) throw error;
  return data;
};

async function teardown() {
  const skill = await admin
    .schema('skills')
    .from('skills')
    .delete()
    .eq('brand_id', BENCH_BRAND)
    .eq('name', skillName);
  recorder.record('teardown skill row', skill.error ? 'FAIL' : 'PASS', skill.error?.message);
  const prompt = await admin
    .schema('brand_profiles')
    .from('prompt_templates')
    .delete()
    .eq('brand_profile_id', BENCH_BRAND)
    .eq('name', promptName);
  recorder.record('teardown prompt row', prompt.error ? 'FAIL' : 'PASS', prompt.error?.message);
  if (!userId) return;
  await admin
    .schema('brand_profiles')
    .from('permissions')
    .delete()
    .eq('brand_profile_id', BENCH_BRAND)
    .eq('user_id', userId);
  const deleted = await admin.auth.admin.deleteUser(userId);
  recorder.record('teardown user', deleted.error ? 'FAIL' : 'PASS', deleted.error?.message);
}

const shot = async (page: Page, name: string) => {
  if (shots) await page.screenshot({ path: path.join(shots, `${name}.png`), fullPage: true });
};
const row = (scope: Locator, name: string) =>
  scope.locator('[data-browser-entry]', { hasText: name }).first();
async function waitFor(check: () => Promise<boolean>, what: string, ms = 20_000) {
  const until = Date.now() + ms;
  while (Date.now() < until) {
    if (await check()) return;
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  throw new Error(`timed out waiting for ${what}`);
}
async function confirmArchive(page: Page) {
  const dialog = page.getByRole('alertdialog');
  await dialog.waitFor();
  await dialog.getByRole('button', { name: 'Archive', exact: true }).click();
  await dialog.waitFor({ state: 'hidden' });
}

const browser = await chromium.launch({ channel: 'chrome', args: ['--disable-web-security'] });
let page: Page | null = null;
try {
  const email = await recorder.step('create admin', createAdmin);
  const session = await mintSessionBundleForEmail(email);
  const context = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    storageState: session.state,
    locale: 'en',
  });
  await context.addCookies([{ name: 'NEXT_LOCALE', value: 'en', url: base }]);
  page = await context.newPage();
  // A failed write says why: keep the Backend's answer to each skill or prompt write.
  page.on('response', async (response) => {
    const request = response.request();
    if (request.method() === 'GET' && /\/api\/organic\/prompts/.test(request.url())) {
      if (response.status() === 404) promptRouteMissing = true;
      return;
    }
    if (/\/api\/organic\/(skills|prompts)/.test(request.url())) {
      const body = response.ok() ? '' : ` ${(await response.text().catch(() => '')).slice(0, 300)}`;
      notes.push(
        `${request.method()} ${new URL(request.url()).pathname} ${response.status()}${body}`,
      );
      if (response.status() === 404 && /Route .*prompts not found/.test(body)) {
        promptRouteMissing = true;
      }
    }
  });
  const panel = page.locator('[role="tabpanel"]');
  const search = panel.getByRole('searchbox', { name: 'Search skills' });

  await recorder.step('page loads with the library folded', async () => {
    await page.goto(`${base}/settings?section=skills`, { waitUntil: 'domcontentloaded' });
    await search.waitFor({ timeout: 60_000 });
    const library = panel.locator('[data-slot="collapsible-trigger"]', { hasText: /^Library/ });
    if ((await library.getAttribute('aria-expanded')) !== 'false') throw new Error('library open');
    if (await row(panel, LIBRARY_SKILL).isVisible()) throw new Error('library rows visible');
    await shot(page, 'skills-desktop');
  });

  await recorder.step('a search opens the library on its hits', async () => {
    await search.fill('hook');
    await row(panel, LIBRARY_SKILL).waitFor();
    await shot(page, 'skills-search');
  });

  await recorder.step('picking a row shows its directives in the pane', async () => {
    await row(panel, LIBRARY_SKILL).click();
    await panel
      .locator('article', { hasText: LIBRARY_SKILL })
      .locator('[data-directives] p, [data-directives] li')
      .first()
      .waitFor();
    await shot(page, 'skills-row-open');
  });

  await recorder.step('arrow keys walk the list', async () => {
    const first = panel.locator('[data-browser-entry]').first();
    await first.focus();
    const before = await first.getAttribute('data-browser-entry');
    await page.keyboard.press('ArrowDown');
    const current = panel.locator('[data-browser-entry][aria-current="true"]').first();
    await waitFor(
      async () => (await current.getAttribute('data-browser-entry')) !== before,
      'walk',
    );
  });

  await recorder.step('a library skill copies into a brand skill row', async () => {
    await panel.getByRole('button', { name: 'Copy to your skills' }).click();
    const name = panel.getByLabel('Skill name');
    if ((await name.inputValue()) !== LIBRARY_SKILL) throw new Error('form not prefilled');
    await shot(page, 'skills-copy-form');
    await name.fill(skillName);
    await panel.getByRole('button', { name: 'Create skill' }).click();
    await search.fill('');
    await row(panel, skillName).waitFor();
    const stored = await skillRow();
    if (!stored || stored.status !== 'active') throw new Error('no active skills.skills row');
    if (!stored.directives) throw new Error('directives did not copy');
  });

  await recorder.step('a brand skill edits in the pane', async () => {
    await row(panel, skillName).click();
    await panel.getByRole('button', { name: 'Edit', exact: true }).click();
    await panel.getByLabel('Skill description').fill(`edited ${tag}`);
    await shot(page, 'skills-edit-inline');
    await panel.getByRole('button', { name: 'Save changes' }).click();
    await waitFor(async () => (await skillRow())?.description === `edited ${tag}`, 'edit row');
  });

  await recorder.step('archive asks first, then archives', async () => {
    if ((await row(panel, skillName).getAttribute('aria-current')) !== 'true') {
      await row(panel, skillName).click();
    }
    await panel.getByRole('button', { name: `Archive ${skillName}`, exact: true }).click();
    if ((await skillRow())?.status !== 'active') throw new Error('archived before confirm');
    await shot(page, 'skills-archive-confirm');
    await confirmArchive(page);
    await row(panel, skillName).waitFor({ state: 'detached' });
    await waitFor(async () => (await skillRow())?.status === 'archived', 'archived row');
  });

  const promptStep = 'a prompt creates and archives in the same browser';
  const newPrompt = panel.getByRole('button', { name: 'New prompt' });
  await waitFor(
    async () =>
      promptRouteMissing ||
      (await panel.getByRole('button', { name: 'Prompt library' }).isVisible()),
    'the prompt library or its 404',
  ).catch(() => {});
  if (promptRouteMissing) {
    await recorder.step('a missing prompt library shows no card', async () => {
      await panel.getByRole('heading', { name: 'Prompt library' }).waitFor({ state: 'detached' });
    });
    recorder.record(promptStep, 'SKIP', 'live Backend has no /api/organic/prompts route');
  } else {
    await recorder.step(promptStep, async () => {
      // Rarely used, so the card starts folded.
      await panel.getByRole('button', { name: 'Prompt library' }).click();
      await newPrompt.click();
      await panel.getByLabel('Prompt name').fill(promptName);
      await panel.getByLabel('Prompt text').fill('Write three hooks for this week.');
      await panel.getByRole('button', { name: 'Create prompt' }).click();
      await row(panel, promptName).click();
      await panel.getByRole('button', { name: `Archive ${promptName}`, exact: true }).click();
      await confirmArchive(page as Page);
      await row(panel, promptName).waitFor({ state: 'detached' });
    });
  }

  await recorder.step('phone layout', async () => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(`${base}/settings?section=skills`, { waitUntil: 'domcontentloaded' });
    await search.waitFor({ timeout: 60_000 });
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    await shot(page, 'skills-phone');
    if (overflow > 0) throw new Error(`page scrolls sideways by ${overflow}px`);
  });
  await context.close();
} catch {
  // The failing step already recorded itself; keep what the page showed, then tear down.
  if (page) await shot(page, 'failure').catch(() => {});
} finally {
  await browser.close();
  await teardown();
}

notes.push(`url ${base} · skill ${skillName} · prompt ${promptName}`);
recorder.print();
process.exit(recorder.failed() ? 1 : 0);
