#!/usr/bin/env bun
/**
 * settings:design:bench — the grader for the Settings design hillclimb
 * (docs/hillclimb/settings-page.md at the monorepo root). A real Chrome opens every Settings
 * section of a deployed build as two throwaway members of the bench brand: an English admin and
 * a Spanish viewer, at 1440×900 and 390×844. Each case is scored against binary claims read off
 * the rendered DOM; the score file is what `hillclimb/gate.mjs` compares.
 *
 * Run: `bun run settings:design:bench -- --url https://<preview>.vercel.app --out <score.json>
 *       [--details <details.json>] [--shots <dir>] [--sections general,profile]`
 * A second run with the same --out appends a repeat. Both users are deleted when the run ends.
 *
 * Chrome runs with web security off: Vercel previews are outside the Backend's CORS allowlist,
 * and without it every Backend-fed section would grade its own error state.
 */
import { randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { createClient } from '@supabase/supabase-js';
import { chromium, type Page } from 'playwright';
import { mintSessionBundleForEmail } from './support/auth';
import { createBenchRecorder } from './support/benchRecorder';
import { loadProdSupabaseEnv } from './support/prodEnv';

const RUBRIC = 'v2';
const BENCH_BRAND = 'b411bba9-d09c-4892-9b86-5ff340ce64e5';
const SECTIONS = [
  'general',
  'members',
  'brand-intelligence',
  'skills',
  'prompts',
  'integrations',
  'knowledge',
  'billing',
  'profile',
  'connections',
  'activity',
  'brands',
  'notifications',
] as const;
// Split by section, seed 7, drawn once: a patch has to help sections the climb never looked at.
const TEST_SECTIONS = new Set(['members', 'skills', 'billing', 'connections']);
const VIEWPORTS = {
  desktop: { width: 1440, height: 900 },
  phone: { width: 390, height: 844 },
} as const;
const ROLES = { admin: 'en', viewer: 'es' } as const;
// Search tasks (v2): from Settings, type a plain query into the Settings search and press Enter.
// Passes when the target label is on screen within 15 s. A build with no search scores 0. Each
// runs as the admin in English and the viewer in Spanish, at 1440x900.
const SEARCH_TASKS = [
  {
    id: 'search-timezone',
    section: 'general',
    key: 'brandTimezoneLabel',
    en: 'time zone',
    es: 'zona horaria',
  },
  {
    id: 'search-content-language',
    section: 'general',
    key: 'm_9dc8357635',
    en: 'language',
    es: 'idioma',
  },
  { id: 'search-invite', section: 'members', key: 'm_9b69a35ab5', en: 'invite', es: 'invitar' },
  { id: 'search-pulse', section: 'members', key: 'm_b1730daf81', en: 'pulse', es: 'pulse' },
  {
    id: 'search-instagram',
    section: 'integrations',
    text: 'Instagram',
    en: 'instagram',
    es: 'instagram',
  },
  { id: 'search-credits', section: 'billing', key: 'm_1448f8b233', en: 'credits', es: 'créditos' },
  // The hot paths from 90 days of prod changes, searched the way people word them.
  {
    id: 'search-upload',
    section: 'brand-intelligence',
    key: 'm_dec1fccaba',
    en: 'upload',
    es: 'subir',
  },
  { id: 'search-role', section: 'members', key: 'm_1cb449c112', en: 'role', es: 'rol' },
  {
    id: 'search-auto-refill',
    section: 'billing',
    key: 'm_1448f8b233',
    en: 'auto-refill',
    es: 'recarga automática',
  },
  {
    id: 'search-share',
    section: 'integrations',
    key: 'm_ed20ee5ffe',
    en: 'share',
    es: 'compartir',
  },
] as const;

type Claims = Record<string, boolean | null>;
const WEIGHTS: Record<string, number> = {
  C1: 2,
  C2: 2,
  C3: 2,
  C4: 1,
  C5: 1,
  C6: 2,
  C7: 1,
  C8: 1,
  C9: 1,
  C10: 1,
};

function arg(name: string): string | undefined {
  const index = process.argv.indexOf(`--${name}`);
  return index >= 0 ? process.argv[index + 1] : undefined;
}

function flatten(value: unknown, prefix = '', out: Record<string, string> = {}) {
  if (typeof value === 'string') out[prefix] = value;
  else if (value && typeof value === 'object')
    for (const [key, child] of Object.entries(value))
      flatten(child, prefix ? `${prefix}.${key}` : key, out);
  return out;
}

function loadMessages(locale: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const namespace of readdirSync('messages')) {
    const file = path.join('messages', namespace, `${locale}.json`);
    if (existsSync(file)) flatten(JSON.parse(readFileSync(file, 'utf8')), namespace, out);
  }
  return out;
}

const base = arg('url')?.replace(/\/$/, '');
const outFile = arg('out');
if (!base || !outFile) {
  console.error('usage: settings:design:bench -- --url <deployment> --out <score.json>');
  process.exit(2);
}
const sections = arg('sections')?.split(',') ?? [...SECTIONS];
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

const en = loadMessages('en');
const es = loadMessages('es');
const settingsEn = flatten(JSON.parse(readFileSync('messages/settings/en.json', 'utf8')));
const settingsEs = flatten(JSON.parse(readFileSync('messages/settings/es.json', 'utf8')));
// English strings a Spanish page must not show: long enough not to be a shared word or a name.
const englishOnly = Object.entries(en)
  .filter(
    ([key, value]) => value.length >= 12 && es[key] && es[key] !== value && !/[{<]/.test(value),
  )
  .map(([, value]) => value);

const notes: string[] = [];
const recorder = createBenchRecorder('settings:design:bench', notes);
const users: string[] = [];

async function createMember(role: keyof typeof ROLES | 'owner') {
  const email = `bench+settings-design-${role}-${randomUUID().slice(0, 8)}@trycontinuum.ai`;
  const created = await admin.auth.admin.createUser({
    email,
    email_confirm: true,
    user_metadata: { full_name: `Bench ${role}`, ui_locale: role === 'owner' ? 'en' : ROLES[role] },
  });
  if (created.error) throw created.error;
  users.push(created.data.user.id);
  const granted = await admin
    .schema('brand_profiles')
    .from('permissions')
    .insert({ brand_profile_id: BENCH_BRAND, user_id: created.data.user.id, role, email });
  if (granted.error) throw granted.error;
  return email;
}

async function teardown() {
  for (const userId of users) {
    await admin
      .schema('brand_profiles')
      .from('permissions')
      .delete()
      .eq('brand_profile_id', BENCH_BRAND)
      .eq('user_id', userId);
    const deleted = await admin.auth.admin.deleteUser(userId);
    recorder.record(`teardown ${userId}`, deleted.error ? 'FAIL' : 'PASS', deleted.error?.message);
  }
}

/** Runs in the page. Every claim reads the rendered section; null means "not applicable". */
function measure(input: {
  viewport: 'desktop' | 'phone';
  role: 'admin' | 'viewer';
  loadedHeight: number;
  englishOnly: string[];
  readOnlyNotice: string[];
}): { claims: Claims; evidence: Record<string, unknown> } | { infra: string } {
  const root = document.querySelector<HTMLElement>('[role="tabpanel"]');
  if (!root) return { infra: 'no tab panel' };
  if (/something went wrong|algo salió mal/i.test(root.innerText.slice(0, 400)))
    return { infra: 'error boundary' };

  const visible = (el: Element) => {
    const rect = el.getBoundingClientRect();
    const style = getComputedStyle(el);
    return (
      // Screen-reader-only text (1px boxes) is not on screen.
      rect.width > 1 &&
      rect.height > 1 &&
      style.visibility !== 'hidden' &&
      style.display !== 'none' &&
      style.opacity !== '0' &&
      !el.closest('[aria-hidden="true"]')
    );
  };
  const all = [...root.querySelectorAll<HTMLElement>('*')].filter(visible);
  const CONTROL =
    'button, input:not([type="hidden"]), select, textarea, a[href], [role="switch"], [role="combobox"], [role="checkbox"], [role="radio"], [role="tab"], [role="slider"]';
  const isControlish = (el: Element) =>
    el.matches(`${CONTROL}, label, svg, img, [data-slot="badge"], [data-slot^="avatar"]`);
  const alpha = (color: string) => {
    const match = color.match(/rgba?\(([^)]+)\)/);
    if (!match) return color === 'transparent' ? 0 : 1;
    const parts = match[1].split(/[ ,/]+/).filter(Boolean);
    return parts.length > 3 ? Number(parts[3]) : 1;
  };
  const bordered = (el: HTMLElement) => {
    const style = getComputedStyle(el);
    const sides = ['Top', 'Right', 'Bottom', 'Left'].filter(
      (side) =>
        Number.parseFloat(style.getPropertyValue(`border-${side.toLowerCase()}-width`)) > 0 &&
        alpha(style.getPropertyValue(`border-${side.toLowerCase()}-color`)) > 0.05,
    );
    return sides.length >= 3;
  };
  const filled = (el: HTMLElement) => alpha(getComputedStyle(el).backgroundColor) > 0.04;
  const boxSized = (el: HTMLElement) => el.offsetWidth >= 64 && el.offsetHeight >= 32;
  // A surface: a box-sized bordered or filled block that is not itself a control.
  const surfaces = all.filter(
    (el) =>
      boxSized(el) && !isControlish(el) && !el.closest(CONTROL) && (bordered(el) || filled(el)),
  );
  const handRolled = surfaces.filter((el) => !el.hasAttribute('data-slot'));
  const boxes = surfaces.filter(bordered);
  const nested = boxes.filter((el) => {
    let parent = el.parentElement;
    while (parent && parent !== root) {
      if (boxes.includes(parent) && parent.getAttribute('data-slot') !== 'card') return true;
      if (parent.getAttribute('data-slot') === 'card') return false;
      parent = parent.parentElement;
    }
    return false;
  });

  const controls = all.filter((el) => el.matches(CONTROL));
  const height = input.loadedHeight;

  const saveWords = /^(save|guardar|salvar)\b/i;
  const enabledSaves = controls.filter(
    (el) =>
      el.tagName === 'BUTTON' &&
      !(el as HTMLButtonElement).disabled &&
      el.getAttribute('aria-disabled') !== 'true' &&
      saveWords.test((el.textContent ?? '').trim()),
  );

  const prose = all.filter(
    (el) =>
      el.matches('p, [data-slot$="description"]') &&
      (el.textContent ?? '').trim().length > 0 &&
      !el.closest('table, [role="dialog"]'),
  );
  // Measured on the text, not the block: a short line in a full-width paragraph is fine.
  const longProse = prose.filter((el) => {
    const range = document.createRange();
    range.selectNodeContents(el);
    const rects = [...range.getClientRects()].filter((rect) => rect.width > 0);
    const lines = new Set(rects.map((rect) => Math.round(rect.top))).size;
    return lines > 2 || Math.max(0, ...rects.map((rect) => rect.width)) > 720;
  });

  const scroller = (el: HTMLElement | null) => {
    for (
      let node = el?.parentElement ?? null;
      node && node !== document.body;
      node = node.parentElement
    ) {
      if (/(auto|scroll|hidden|clip)/.test(getComputedStyle(node).overflowX)) return true;
    }
    return false;
  };
  const overflowing = all.filter(
    (el) => el.getBoundingClientRect().right > innerWidth + 1 && !scroller(el),
  );

  const texts: string[] = [];
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const text = (node.textContent ?? '').trim();
    if (text && node.parentElement && visible(node.parentElement)) texts.push(text);
  }
  const rawEnums = texts.filter((text) =>
    /^(owner|admin|operator|viewer|editor|pending|accepted|expired|revoked)$/.test(text),
  );
  const english =
    input.role === 'viewer' ? texts.filter((text) => input.englishOnly.includes(text)) : [];

  const eyebrows = all.filter((el) => {
    const style = getComputedStyle(el);
    return (
      style.textTransform === 'uppercase' &&
      !el.closest('th, [role="columnheader"]') &&
      Number.parseFloat(style.letterSpacing) > 0.3 &&
      (el.textContent ?? '').trim().length > 2 &&
      [...el.childNodes].some((child) => child.nodeType === Node.TEXT_NODE)
    );
  });
  // A bare dash standing for "no value" is a placeholder, not prose.
  const emDashes = texts.filter((text) => text !== '—' && text.includes('—'));

  const unnamed = controls.filter((el) => {
    const labelledBy = (el.getAttribute('aria-labelledby') ?? '')
      .split(/\s+/)
      .map((id) => document.getElementById(id)?.textContent ?? '')
      .join(' ');
    const id = el.getAttribute('id');
    const name =
      el.getAttribute('aria-label') ||
      labelledBy ||
      (id && document.querySelector(`label[for="${CSS.escape(id)}"]`)?.textContent) ||
      el.closest('label')?.textContent ||
      el.getAttribute('title') ||
      el.getAttribute('placeholder') ||
      (el.matches('a, button, [role="tab"], [role="combobox"], [role="switch"]')
        ? el.textContent
        : '');
    return !(name ?? '').trim();
  });

  const disabledControls = controls.filter(
    (el) => (el as HTMLButtonElement).disabled || el.getAttribute('aria-disabled') === 'true',
  );
  const explained =
    root.querySelector('[data-slot="alert"], [role="alert"]') !== null ||
    texts.some((text) => input.readOnlyNotice.some((notice) => text.includes(notice)));

  const desktop = input.viewport === 'desktop';
  const sample = (els: Element[]) =>
    els.slice(0, 6).map((el) => `${el.tagName.toLowerCase()}.${String(el.className).slice(0, 60)}`);
  return {
    claims: {
      C1: handRolled.length === 0,
      C2: nested.length === 0,
      // Compressed: the whole section fits in about a screen and a quarter at 1440x900.
      C3: desktop ? height <= 1100 : null,
      C4: input.role === 'admin' ? enabledSaves.length === 0 : null,
      C5: desktop ? longProse.length === 0 : null,
      C6: desktop ? null : overflowing.length === 0,
      C7:
        input.role === 'viewer'
          ? rawEnums.length === 0 && english.length === 0
          : rawEnums.length === 0,
      C8: eyebrows.length === 0 && emDashes.length === 0,
      C9: unnamed.length === 0,
      C10: input.role === 'viewer' ? disabledControls.length <= 1 || explained : null,
    },
    evidence: {
      height,
      controls: controls.length,
      handRolled: [handRolled.length, sample(handRolled)],
      nested: [nested.length, sample(nested)],
      enabledSaves: enabledSaves.length,
      longProse: [
        longProse.length,
        longProse.slice(0, 4).map((el) => (el.textContent ?? '').slice(0, 60)),
      ],
      overflowing: [overflowing.length, sample(overflowing)],
      rawEnums: rawEnums.slice(0, 6),
      english: english.slice(0, 6),
      eyebrows: [
        eyebrows.length,
        eyebrows.slice(0, 4).map((el) => (el.textContent ?? '').slice(0, 30)),
      ],
      emDashes: emDashes.slice(0, 4).map((text) => text.slice(0, 60)),
      unnamed: [unnamed.length, sample(unnamed)],
      disabled: disabledControls.length,
    },
  };
}

async function settle(page: Page) {
  await page.waitForSelector('[role="tabpanel"]', { timeout: 45_000 });
  const deadline = Date.now() + 25_000;
  while (Date.now() < deadline) {
    const loading = await page.evaluate(
      () =>
        document.querySelectorAll(
          '[role="tabpanel"] [data-slot="skeleton"], [role="tabpanel"] .animate-pulse',
        ).length,
    );
    if (loading === 0) break;
    await page.waitForTimeout(500);
  }
  await page.waitForTimeout(800);
}

/** Billing is owner-only, so the scored roles never see its panel; an owner shot shows it. */
/**
 * The bench brand is billed by contract, so its owner sees the managed state. The self-serve
 * view (plans, credits, auto-refill) is captured as `subscriber`: the same owner's real overview
 * response with the brand marked a Stripe subscriber on Organic Plus. Only that one read is a
 * fixture; it is never scored.
 */
function asSubscriber(overview: Record<string, unknown>) {
  const entitlements = overview.entitlements as Record<string, unknown>;
  const products = new Set([
    ...((entitlements.products as string[]) ?? []),
    'studio',
    'organic_agent',
  ]);
  const now = Date.now();
  return {
    ...overview,
    entitlements: {
      ...entitlements,
      billingModel: 'stripe',
      status: 'active',
      planCode: 'organic_studio',
      plans: ['organic_studio'],
      products: [...products],
    },
    hasPaymentMethod: true,
    overageCapUsd: 100,
    subscription: {
      id: 'sub_bench_fixture',
      status: 'active',
      plans: ['organic_studio'],
      cancelAtPeriodEnd: false,
      currentPeriodStart: new Date(now - 10 * 86_400_000).toISOString(),
      currentPeriodEnd: new Date(now + 20 * 86_400_000).toISOString(),
    },
  };
}

async function captureOwnerBilling() {
  const email = await recorder.step('create owner', () => createMember('owner'));
  const session = await mintSessionBundleForEmail(email);
  for (const variant of ['owner', 'subscriber'] as const) {
    for (const viewport of Object.keys(VIEWPORTS) as (keyof typeof VIEWPORTS)[]) {
      const context = await browser.newContext({
        viewport: VIEWPORTS[viewport],
        storageState: session.state,
        locale: 'en',
      });
      const page = await context.newPage();
      if (variant === 'subscriber') {
        await page.route('**/overview*', async (route) => {
          const response = await route.fetch();
          await route.fulfill({ response, json: asSubscriber(await response.json()) });
        });
      }
      const overview = page
        .waitForResponse((response) => response.url().includes('/overview'), { timeout: 60_000 })
        .then((response) => String(response.status()))
        .catch(() => 'no response in 60 s');
      await page.goto(`${base}/settings?section=billing`, { waitUntil: 'domcontentloaded' });
      const status = await overview;
      await settle(page);
      const loading = await page.locator('[role="tabpanel"] [data-slot="skeleton"]').count();
      if (variant === 'owner') {
        recorder.record(
          `owner billing renders (${viewport})`,
          loading === 0 ? 'PASS' : 'FAIL',
          `overview ${status}, ${loading} skeleton bars left`,
        );
      } else {
        const toggle = page.locator('[data-testid="auto-billing"] [role="switch"]').first();
        const box = (await toggle.count()) ? await toggle.boundingBox() : null;
        const height = VIEWPORTS[viewport].height;
        recorder.record(
          `subscriber billing: auto-refill above the fold (${viewport}, fixture overview)`,
          box && box.y + box.height <= height ? 'PASS' : 'FAIL',
          box ? `switch at y=${Math.round(box.y)} of ${height}` : 'no auto-refill switch',
        );
      }
      await page.screenshot({
        path: path.join(shots as string, `billing@${viewport}@${variant}.png`),
      });
      await context.close();
    }
  }
}

/** The nav walks by arrow keys and Enter opens a section; Enter opens a folded card. */
async function checkKeyboard(page: Page) {
  await page.goto(`${base}/settings?section=members`, { waitUntil: 'domcontentloaded' });
  await settle(page);
  const tabs = page.locator('[role="tablist"]:visible [role="tab"]');
  await tabs.first().focus();
  await page.keyboard.press('ArrowDown');
  const second = (await tabs.nth(1).textContent())?.trim() ?? '';
  const focused = await page.evaluate(() => document.activeElement?.textContent?.trim() ?? '');
  await page.keyboard.press('Enter');
  const opened = await page
    .waitForFunction(
      (label) =>
        document.querySelector('[role="tab"][aria-selected="true"]')?.textContent?.trim() === label,
      second,
      { timeout: 15_000 },
    )
    .then(() => true)
    .catch(() => false);
  recorder.record(
    'keyboard: arrow keys walk the nav, Enter opens a section',
    focused === second && opened ? 'PASS' : 'FAIL',
    `focused "${focused}", wanted "${second}", opened ${opened}`,
  );

  await page.goto(`${base}/settings?section=members`, { waitUntil: 'domcontentloaded' });
  await settle(page);
  const fold = page.locator('[role="tabpanel"] [data-slot="collapsible-trigger"]').first();
  await fold.focus();
  const focusedFold = await fold.evaluate((element) => element === document.activeElement);
  await page.keyboard.press('Enter');
  const expanded = await fold
    .evaluate(
      (element) =>
        new Promise<string | null>((resolve) => {
          const deadline = Date.now() + 5_000;
          const poll = () => {
            const value = element.getAttribute('aria-expanded');
            if (value === 'true' || Date.now() > deadline) resolve(value);
            else setTimeout(poll, 100);
          };
          poll();
        }),
    )
    .catch(() => null);
  recorder.record(
    'keyboard: Enter opens a folded card',
    expanded === 'true' ? 'PASS' : 'FAIL',
    `focused ${focusedFold}, aria-expanded ${expanded}`,
  );
}

function score(claims: Claims) {
  let earned = 0;
  let total = 0;
  for (const [claim, passed] of Object.entries(claims)) {
    if (passed === null) continue;
    total += WEIGHTS[claim];
    if (passed) earned += WEIGHTS[claim];
  }
  return total ? Number((earned / total).toFixed(4)) : 0;
}

const results: Record<string, number> = {};
const details: Record<string, unknown> = {};
const browser = await chromium.launch({ channel: 'chrome', args: ['--disable-web-security'] });
try {
  for (const role of Object.keys(ROLES) as (keyof typeof ROLES)[]) {
    const email = await recorder.step(`create ${role}`, () => createMember(role));
    const session = await mintSessionBundleForEmail(email);
    const readOnlyNotice = [settingsEn.m_953ebfa711, settingsEs.m_953ebfa711].filter(Boolean);
    for (const viewport of Object.keys(VIEWPORTS) as (keyof typeof VIEWPORTS)[]) {
      const context = await browser.newContext({
        viewport: VIEWPORTS[viewport],
        storageState: session.state,
        locale: ROLES[role],
      });
      await context.addCookies([{ name: 'NEXT_LOCALE', value: ROLES[role], url: base }]);
      const page = await context.newPage();
      for (const section of sections) {
        const caseId = `${section}@${viewport}@${role}`;
        try {
          await page.goto(`${base}/settings?section=${section}`, { waitUntil: 'domcontentloaded' });
          await settle(page);
          const loadedHeight = await page.evaluate(
            () => document.querySelector('[role="tabpanel"]')?.scrollHeight ?? 0,
          );
          const closed = page.locator(
            '[role="tabpanel"] [data-slot="collapsible-trigger"][aria-expanded="false"], [role="tabpanel"] [data-slot="accordion-trigger"][aria-expanded="false"]',
          );
          for (let opened = 0; opened < 40 && (await closed.count()) > 0; opened += 1) {
            await closed
              .first()
              .click({ timeout: 2_000 })
              .catch(() => undefined);
          }
          await page.waitForTimeout(400);
          const measured = await page.evaluate(measure, {
            loadedHeight,
            viewport,
            role,
            englishOnly,
            readOnlyNotice,
          });
          if ('infra' in measured) {
            notes.push(`${caseId}: infra (${measured.infra}), excluded`);
            continue;
          }
          results[caseId] = score(measured.claims);
          details[caseId] = measured;
          if (shots) {
            // Opening folds scrolls the page; the shot shows the section as it first appears.
            await page.evaluate(() => {
              window.scrollTo(0, 0);
              for (const element of document.querySelectorAll<HTMLElement>('*')) {
                if (element.scrollTop > 0) element.scrollTop = 0;
              }
            });
            // Let the scroll and any fold animation finish: a frame mid-scroll blends two
            // positions, which no person sees at rest.
            await page.waitForTimeout(500);
            await page.screenshot({ path: path.join(shots, `${caseId}.png`), fullPage: false });
          }
        } catch (error) {
          notes.push(
            `${caseId}: infra (${error instanceof Error ? error.message.split('\n')[0] : error}), excluded`,
          );
        }
      }
      if (viewport === 'desktop') {
        for (const task of SEARCH_TASKS) {
          const caseId = `${task.id}@${role}`;
          const messages = role === 'admin' ? settingsEn : settingsEs;
          const label = 'key' in task ? messages[task.key] : task.text;
          try {
            await page.goto(`${base}/settings`, { waitUntil: 'domcontentloaded' });
            await settle(page);
            const input = page.locator('[data-settings-search] input:visible').first();
            if ((await input.count()) === 0) {
              results[caseId] = 0;
              details[caseId] = { label, found: false, reason: 'no settings search' };
              continue;
            }
            await input.fill(task[ROLES[role]]);
            // A person presses Enter on the result they can see highlighted; pressing it while
            // the list is still filtering picks whatever was first a moment earlier.
            const highlighted = page
              .locator('[data-settings-search] [cmdk-item][data-selected="true"]:visible')
              .first();
            await highlighted.waitFor({ timeout: 5_000 }).catch(() => {});
            await page.waitForTimeout(150);
            const picked = (await highlighted.textContent().catch(() => null))?.trim() ?? null;
            await input.press('Enter');
            const found = await page
              .waitForFunction(
                (text) => {
                  const panel = document.querySelector('[role="tabpanel"]');
                  if (!panel) return false;
                  const walker = document.createTreeWalker(panel, NodeFilter.SHOW_TEXT);
                  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
                    if (
                      !(node.textContent ?? '').trim().toLowerCase().startsWith(text.toLowerCase())
                    )
                      continue;
                    const rect = node.parentElement?.getBoundingClientRect();
                    if (rect && rect.height > 0 && rect.top >= 0 && rect.bottom <= innerHeight)
                      return true;
                  }
                  return false;
                },
                label,
                { timeout: 15_000 },
              )
              .then(() => true)
              .catch(() => false);
            results[caseId] = found ? 1 : 0;
            details[caseId] = { label, query: task[ROLES[role]], picked, found };
          } catch (error) {
            notes.push(
              `${caseId}: infra (${error instanceof Error ? error.message.split('\n')[0] : error}), excluded`,
            );
          }
        }
      }
      if (viewport === 'desktop' && role === 'admin') await checkKeyboard(page);
      await context.close();
    }
  }
  if (shots) await captureOwnerBilling();
} finally {
  await browser.close();
  await teardown();
}

const sectionOf = (caseId: string) =>
  SEARCH_TASKS.find((task) => caseId.startsWith(`${task.id}@`))?.section ?? caseId.split('@')[0];
const previous = existsSync(outFile) ? JSON.parse(readFileSync(outFile, 'utf8')) : null;
const scoreFile = previous?.rubric === RUBRIC ? previous : { rubric: RUBRIC, train: {}, test: {} };
for (const [caseId, value] of Object.entries(results)) {
  const split = TEST_SECTIONS.has(sectionOf(caseId)) ? 'test' : 'train';
  scoreFile[split][caseId] = [...(scoreFile[split][caseId] ?? []), value];
}
writeFileSync(outFile, `${JSON.stringify(scoreFile, null, 2)}\n`);
const detailsFile = arg('details');
if (detailsFile) writeFileSync(detailsFile, `${JSON.stringify(details, null, 2)}\n`);

const mean = (split: 'train' | 'test') => {
  const values = Object.entries(results)
    .filter(([caseId]) => (split === 'test') === TEST_SECTIONS.has(sectionOf(caseId)))
    .map(([, value]) => value);
  return values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : 0;
};
recorder.record(
  'cases scored',
  Object.keys(results).length > 0 ? 'PASS' : 'FAIL',
  String(Object.keys(results).length),
);
notes.push(
  `train mean ${mean('train').toFixed(3)} · test mean ${mean('test').toFixed(3)} · url ${base}`,
);
recorder.print();
process.exit(recorder.failed() ? 1 : 0);
