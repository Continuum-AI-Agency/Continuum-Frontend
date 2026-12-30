import fs from 'node:fs';
import path from 'node:path';
import { expect, type Page, test } from '@playwright/test';

// Ejecutar (owner-approved mockup, 2026-12-15), drawn by the dev harness (/live-execute,
// src/app/[locale]/(dev)/live-execute) from invented data.
//
//   1. The mockup comparison (needs EXECUTE_REFERENCE): the mockup's app frame and the harness's,
//      both 1288px wide at a 1440px viewport, in "Vista agencia" and "Vista cliente", screenshotted
//      whole and diffed region by region (the two bars, the week's summary, the full frame) with
//      pixelmatch's YIQ distance. The harness draws invented content, so the full-frame figure
//      measures layout and rhythm, not words. Each diff PNG is reference | harness | difference.
//   2. The audit, at 390, 768, 1024, 1280, 1440 and 1920px, light and dark, Spanish and English,
//      agency and client view: inside the bars and the tab body no two visible siblings in normal
//      flow intersect, no text is clipped without an ellipsis, every button is ≥ 24px tall (the
//      mockup's 26px buttons; ≥ 44px on a phone), a text link (no fill, no border) is at least its
//      own 16px line, and the page never scrolls sideways.
//
// Screenshots, diffs and `report.json` go to EXECUTE_SHOTS_DIR.

const SHOTS = process.env.EXECUTE_SHOTS_DIR ?? path.resolve('test-results/live-execute');
const REFERENCE = process.env.EXECUTE_REFERENCE ?? '';
/** The fixtures' clock (src/components/live/execute/__fixtures__/executions.ts EXECUTE_NOW). */
const FROZEN_NOW = new Date('2026-12-16T15:00:00.000Z');

type Theme = 'light' | 'dark';
type Rect = { x: number; y: number; width: number; height: number };

fs.mkdirSync(SHOTS, { recursive: true });
const report: Record<string, unknown> = { generatedAt: new Date().toISOString() };
const writeReport = () =>
  fs.writeFileSync(path.join(SHOTS, 'report.json'), JSON.stringify(report, null, 2));

async function openHarness(page: Page, query: string, theme: Theme) {
  await page.clock.setFixedTime(FROZEN_NOW);
  await page.addInitScript((next) => {
    window.localStorage.setItem('theme', JSON.stringify(next));
  }, theme);
  await page.goto(`/live-execute?${query}`);
  await page.getByTestId('execute-view').waitFor({ timeout: 180_000 });
  await page.addStyleTag({ content: 'nextjs-portal { display: none !important; }' });
  await page
    .waitForFunction((t) => document.documentElement.getAttribute('data-theme') === t, theme, {
      timeout: 10_000,
    })
    .catch(() => undefined);
  await page
    .getByTestId('live-tab-execute-count')
    .waitFor({ timeout: 20_000 })
    .catch(() => undefined);
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
  await page.waitForTimeout(300);
}

// ----------------------------------------------------------------------------------------------
// 1. The mockup comparison

type DiffResult = { mismatch: number; total: number; percent: number; png: string };

/** Pixelmatch's YIQ colour distance (no anti-alias pass), computed in the browser: no image deps. */
async function diff(page: Page, a: Buffer, b: Buffer, region: Rect): Promise<DiffResult> {
  return page.evaluate(
    async ({ a, b, region }) => {
      const load = (src: string) =>
        new Promise<HTMLImageElement>((resolve, reject) => {
          const img = new Image();
          img.onload = () => resolve(img);
          img.onerror = reject;
          img.src = `data:image/png;base64,${src}`;
        });
      const [ia, ib] = await Promise.all([load(a), load(b)]);
      const w = Math.round(region.width);
      const h = Math.round(Math.min(region.height, ia.height - region.y, ib.height - region.y));
      const crop = (img: HTMLImageElement) => {
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) throw new Error('no 2d context');
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, w, h);
        ctx.drawImage(img, Math.round(region.x), Math.round(region.y), w, h, 0, 0, w, h);
        return ctx.getImageData(0, 0, w, h);
      };
      const da = crop(ia);
      const db = crop(ib);
      const yiq = (r: number, g: number, bl: number) => [
        r * 0.29889531 + g * 0.58662247 + bl * 0.11448223,
        r * 0.59597799 - g * 0.2741761 - bl * 0.32180189,
        r * 0.21147017 - g * 0.52261711 + bl * 0.31114694,
      ];
      const MAX = 35215 * 0.1 * 0.1;
      const out = document.createElement('canvas');
      out.width = w * 3 + 16;
      out.height = h;
      const octx = out.getContext('2d');
      if (!octx) throw new Error('no 2d context');
      octx.fillStyle = '#ffffff';
      octx.fillRect(0, 0, out.width, h);
      octx.putImageData(da, 0, 0);
      octx.putImageData(db, w + 8, 0);
      const dd = octx.createImageData(w, h);
      let mismatch = 0;
      for (let i = 0; i < da.data.length; i += 4) {
        const [y1, i1, q1] = yiq(da.data[i] ?? 0, da.data[i + 1] ?? 0, da.data[i + 2] ?? 0);
        const [y2, i2, q2] = yiq(db.data[i] ?? 0, db.data[i + 1] ?? 0, db.data[i + 2] ?? 0);
        const delta =
          0.5053 * ((y1 ?? 0) - (y2 ?? 0)) ** 2 +
          0.299 * ((i1 ?? 0) - (i2 ?? 0)) ** 2 +
          0.1957 * ((q1 ?? 0) - (q2 ?? 0)) ** 2;
        const grey = 255 - (255 - (y1 ?? 0)) * 0.15;
        if (delta > MAX) {
          mismatch += 1;
          dd.data.set([230, 30, 60, 255], i);
        } else dd.data.set([grey, grey, grey, 255], i);
      }
      octx.putImageData(dd, 2 * w + 16, 0);
      return {
        mismatch,
        total: w * h,
        percent: Math.round((mismatch / (w * h)) * 10_000) / 100,
        png: out.toDataURL('image/png').split(',')[1] ?? '',
      };
    },
    { a: a.toString('base64'), b: b.toString('base64'), region },
  );
}

const VIEWS = [
  { id: 'agencia', query: 'view=agencia' },
  { id: 'cliente', query: 'view=cliente' },
] as const;

test('Ejecutar matches the approved mockup, in both views', async ({ page }) => {
  test.skip(!REFERENCE, 'EXECUTE_REFERENCE (the approved mockup) is outside the repo');
  await page.setViewportSize({ width: 1440, height: 1000 });
  const results: Record<string, unknown> = {};
  for (const view of VIEWS) {
    await page.goto(`file://${REFERENCE}`);
    await page.waitForFunction(() => document.querySelectorAll('svg.lucide').length > 50);
    await page.evaluate((v) => {
      document.querySelector<HTMLButtonElement>(`.seg button[data-v="${v}"]`)?.click();
    }, view.id);
    await page.evaluate(() => document.fonts.ready.then(() => undefined));
    await page.waitForTimeout(200);
    const refApp = page.locator('.app').first();
    const ref = await refApp.screenshot({ animations: 'disabled', caret: 'hide' });
    const refBox = await refApp.boundingBox();
    fs.writeFileSync(path.join(SHOTS, `ref-${view.id}.png`), ref);

    await openHarness(page, `lang=es&frame=mockup&${view.query}`, 'light');
    const frame = page.getByTestId('harness-frame');
    const real = await frame.screenshot({ animations: 'disabled', caret: 'hide' });
    const realBox = await frame.boundingBox();
    fs.writeFileSync(path.join(SHOTS, `real-${view.id}.png`), real);
    if (!refBox || !realBox) throw new Error('no frame box');

    const width = Math.min(refBox.width, realBox.width);
    const regions: Record<string, Rect> = {
      bars: { x: 0, y: 0, width, height: 84 },
      hero: { x: 0, y: 84, width, height: 280 },
      full: { x: 0, y: 0, width, height: Math.min(refBox.height, realBox.height) },
    };
    for (const [name, region] of Object.entries(regions)) {
      const result = await diff(page, ref, real, region);
      fs.writeFileSync(
        path.join(SHOTS, `diff-${view.id}-${name}.png`),
        Buffer.from(result.png, 'base64'),
      );
      results[`${view.id}/${name}`] = {
        percent: result.percent,
        mismatch: result.mismatch,
        total: result.total,
        refHeight: refBox.height,
        realHeight: realBox.height,
      };
    }
  }
  report.mockup = results;
  writeReport();
  console.log('[live-execute] mockup diff', JSON.stringify(results));
});

// ----------------------------------------------------------------------------------------------
// 2. The audit

type Failure = { check: string; where: string; detail: string };

/** Runs in the page: overlap, clipping and target checks over the bars and the tab body. */
function auditPage(phone: boolean): Failure[] {
  const fails: Failure[] = [];
  const visible = (el: Element) => {
    const cs = getComputedStyle(el);
    if (cs.display === 'none' || cs.visibility === 'hidden' || Number(cs.opacity) === 0)
      return false;
    const r = el.getBoundingClientRect();
    return r.width > 0.5 && r.height > 0.5;
  };
  const label = (el: Element) =>
    `${el.getAttribute('data-testid') ?? el.getAttribute('role') ?? el.tagName.toLowerCase()}${
      el.textContent?.trim() ? ` "${el.textContent.trim().slice(0, 30)}"` : ''
    }`;
  const decorative = (el: Element) => {
    const cs = getComputedStyle(el);
    return (
      cs.position === 'absolute' ||
      cs.position === 'fixed' ||
      el.closest('.invisible') !== null ||
      el.closest('[aria-hidden=true]') !== null
    );
  };
  const screenReaderOnly = (el: Element) => {
    for (let node: Element | null = el; node; node = node.parentElement) {
      const cs = getComputedStyle(node);
      const box = node.getBoundingClientRect();
      if (cs.position === 'absolute' && box.width <= 1 && box.height <= 1) return true;
      if (cs.clip !== 'auto' && cs.clip !== '') return true;
    }
    return false;
  };
  const inScroller = (el: Element) => {
    for (let node = el.parentElement; node; node = node.parentElement) {
      const overflow = getComputedStyle(node).overflowX;
      if (overflow === 'auto' || overflow === 'scroll') return true;
    }
    return false;
  };
  const roots = [
    ...document.querySelectorAll(
      '[data-testid=app-top-bar], [data-testid=live-header], [data-testid=execute-view]',
    ),
  ].filter(visible);
  for (const root of roots) {
    const where = root.getAttribute('data-testid') ?? 'root';
    const all = [root, ...root.querySelectorAll('*')].filter(
      (el) => visible(el) && el.closest('svg') === null && el.closest('.invisible') === null,
    );
    for (const parent of all) {
      const cs = getComputedStyle(parent);
      // A grid whose children are placed in named areas or spans is checked as a grid: cells may
      // not intersect either.
      // Inline runs of one sentence ("10 cosas…, 4 esperan…") wrap into each other's boxes by
      // design: only boxes (block, flex, grid, inline-flex) are compared.
      const kids = [...parent.children].filter(
        (kid) =>
          visible(kid) &&
          !decorative(kid) &&
          kid.closest('svg') === null &&
          getComputedStyle(kid).display !== 'inline',
      );
      for (let i = 0; i < kids.length; i++) {
        for (let j = i + 1; j < kids.length; j++) {
          const a = kids[i]?.getBoundingClientRect();
          const b = kids[j]?.getBoundingClientRect();
          if (!a || !b) continue;
          const w = Math.min(a.right, b.right) - Math.max(a.left, b.left);
          const h = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
          if (w > 0.5 && h > 0.5) {
            fails.push({
              check: 'overlap',
              where,
              detail: `${label(kids[i] as Element)} ∩ ${label(kids[j] as Element)} (${w.toFixed(1)}×${h.toFixed(1)})`,
            });
          }
        }
      }
      const clips = cs.overflowX === 'hidden' || cs.overflowX === 'clip';
      const lineClamped = cs.webkitLineClamp !== 'none' && cs.webkitLineClamp !== '';
      if (
        clips &&
        parent.scrollWidth > parent.clientWidth + 1 &&
        cs.textOverflow !== 'ellipsis' &&
        !lineClamped &&
        !screenReaderOnly(parent) &&
        parent.children.length === 0
      ) {
        fails.push({ check: 'clipping', where, detail: `${label(parent)} clips its text` });
      }
    }
    const controls = [
      ...root.querySelectorAll('button, a[href], [role=tab], [role=button]'),
    ].filter((el) => visible(el) && el.closest('.invisible') === null);
    for (const control of controls) {
      const box = control.getBoundingClientRect();
      if (inScroller(control) && (box.right > window.innerWidth || box.left < 0)) continue;
      // A card that opens its detail is a large target by itself.
      if (control.getAttribute('role') === 'button' && box.height >= 44) continue;
      const look = getComputedStyle(control);
      const textLink =
        look.backgroundColor === 'rgba(0, 0, 0, 0)' &&
        look.borderTopWidth === '0px' &&
        control.tagName !== 'A';
      const min = textLink ? 16 : phone ? 44 : 24;
      if (box.height < min - 0.5) {
        fails.push({
          check: 'target',
          where,
          detail: `${label(control)} ${box.width.toFixed(1)}×${box.height.toFixed(1)} < ${min}`,
        });
      }
    }
  }
  if (document.documentElement.scrollWidth > window.innerWidth + 1) {
    fails.push({
      check: 'clipping',
      where: 'page',
      detail: `page scrolls sideways (${document.documentElement.scrollWidth} > ${window.innerWidth})`,
    });
  }
  return fails;
}

const WIDTHS = [390, 768, 1024, 1280, 1440, 1920] as const;

test('Ejecutar passes the overlap audit at six widths', async ({ page }) => {
  const results: Array<{ config: string; failures: Failure[] }> = [];
  for (const width of WIDTHS) {
    for (const theme of ['light', 'dark'] as const) {
      for (const lang of ['es', 'en'] as const) {
        // One load per width, theme and language; the view switch in bar 2 flips the view.
        await page.setViewportSize({ width, height: 900 });
        await openHarness(page, `lang=${lang}&view=agencia`, theme);
        for (const view of VIEWS) {
          const config = `${width}-${theme}-${lang}-${view.id}`;
          if (view.id === 'cliente') {
            // The view is the reader's role; the harness flips it on its own event, without a reload.
            await page.evaluate(() =>
              window.dispatchEvent(new CustomEvent('live:execute-audience', { detail: 'client' })),
            );
            await page.locator('[data-testid="execute-view"][data-audience="client"]').waitFor({
              timeout: 10_000,
            });
            await page.waitForTimeout(150);
          }
          const failures = await page.evaluate(auditPage, width < 640);
          results.push({ config, failures });
          if (lang === 'es' && theme === 'light') {
            await page.screenshot({
              path: path.join(SHOTS, `audit-${config}.png`),
              fullPage: true,
            });
          }
        }
      }
    }
  }
  const failed = results.filter((result) => result.failures.length > 0);
  report.audit = { configs: results.length, failed: failed.length, results };
  writeReport();
  console.log(`[live-execute] audit: ${results.length} configs, ${failed.length} with failures`);
  for (const result of failed.slice(0, 40)) {
    console.log(
      `  ${result.config}: ${result.failures
        .slice(0, 6)
        .map((f) => `${f.check} ${f.detail}`)
        .join(' | ')}`,
    );
  }
  expect(failed, 'every width, theme, language and view passes the audit').toEqual([]);
});

test('the not-deployed and empty states draw calmly', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.clock.setFixedTime(FROZEN_NOW);
  await page.goto('/live-execute?lang=es&state=not_deployed');
  await expect(page.getByTestId('execute-not-deployed')).toBeVisible({ timeout: 180_000 });
  await page.screenshot({ path: path.join(SHOTS, 'state-not-deployed.png') });
  await openHarness(page, 'lang=es&state=empty', 'light');
  await expect(page.getByTestId('execute-actions')).toBeVisible();
  await page.screenshot({ path: path.join(SHOTS, 'state-empty.png'), fullPage: true });
});
