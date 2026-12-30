import fs from 'node:fs';
import path from 'node:path';
import { expect, type Page, test } from '@playwright/test';

// The Live top bars (owner-approved mockup, 2026-12-14), drawn by the dev harness
// (/live-topbar, src/app/[locale]/(dev)/live-topbar) from invented data.
//
//   1. The mockup comparison (needs TOPBAR_REFERENCE): each of the mockup's three pictures ("Nuevo",
//      the "…" menu open, the profile menu) is screenshotted from the mockup (its numbered callouts
//      hidden: they are annotations, not interface) and from the harness in the same state, at the
//      mockup's 1100×540 frame. The header region and each menu are diffed pixel by pixel; the
//      mockup is also re-drawn in the app's font (Geist, grayscale antialiasing as the app's body) so font drift can be told from layout drift.
//   2. The audit, at 390, 768, 1024, 1280, 1440 and 1920px, light and dark, Spanish and English,
//      with 1 tab, 12 tabs, and 12 tabs under a 60-character brand name; bars closed and each menu
//      open. In the bars and menus: no two visible siblings intersect; no text is clipped without
//      an ellipsis; an icon and its label share a centre line (±1px); every target is ≥ 28px
//      (≥ 44px on a phone); the page never scrolls sideways.
//
// Screenshots, diffs and `report.json` are written to TOPBAR_SHOTS_DIR.

const SHOTS = process.env.TOPBAR_SHOTS_DIR ?? path.resolve('test-results/live-topbar');
const REFERENCE = process.env.TOPBAR_REFERENCE ?? '';
const FROZEN_NOW = new Date('2026-12-01T13:00:00.000Z');
/** The app's font (next/font's Geist), as a data URL the file:// mockup can load. */
const GEIST = `data:font/woff2;base64,${fs
  .readFileSync(
    path.join(path.dirname(require.resolve('geist/font')), 'fonts/geist-sans/Geist-Variable.woff2'),
  )
  .toString('base64')}`;

type Theme = 'light' | 'dark';
type Lang = 'es' | 'en';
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
  await page.goto(`/live-topbar?${query}`);
  await page.getByTestId('harness-frame').waitFor({ timeout: 180_000 });
  await page.addStyleTag({ content: 'nextjs-portal { display: none !important; }' });
  await page
    .waitForFunction((t) => document.documentElement.getAttribute('data-theme') === t, theme, {
      timeout: 10_000,
    })
    .catch(() => undefined);
  // The meter and the actions count draw once the page is idle.
  await page
    .getByTestId('inbox-counter')
    .waitFor({ timeout: 20_000 })
    .catch(() => undefined);
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
  await page.waitForTimeout(300);
}

// ----------------------------------------------------------------------------------------------
// 1. The mockup comparison

type DiffResult = { mismatch: number; total: number; percent: number; png: string };

/** Pixelmatch's YIQ colour distance (no anti-alias pass), computed in the browser: no image deps. */
async function diff(page: Page, a: Buffer, b: Buffer, ra: Rect, rb: Rect): Promise<DiffResult> {
  return page.evaluate(
    async ({ a, b, ra, rb }) => {
      const load = (src: string) =>
        new Promise<HTMLImageElement>((resolve, reject) => {
          const img = new Image();
          img.onload = () => resolve(img);
          img.onerror = reject;
          img.src = `data:image/png;base64,${src}`;
        });
      const [ia, ib] = await Promise.all([load(a), load(b)]);
      const w = Math.round(ra.width);
      const h = Math.round(ra.height);
      const crop = (img: HTMLImageElement, r: { x: number; y: number }) => {
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) throw new Error('no 2d context');
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, w, h);
        ctx.drawImage(img, Math.round(r.x), Math.round(r.y), w, h, 0, 0, w, h);
        return ctx.getImageData(0, 0, w, h);
      };
      const da = crop(ia, ra);
      const db = crop(ib, rb);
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
    { a: a.toString('base64'), b: b.toString('base64'), ra, rb },
  );
}

/** A frame's screenshot and the boxes inside it, relative to the frame. */
async function shoot(page: Page, frame: string, boxes: Record<string, string>) {
  // Boxes and the shot are taken at one scroll position: in view first, then measured.
  await page.locator(frame).scrollIntoViewIfNeeded();
  const frameBox = await page.locator(frame).boundingBox();
  if (!frameBox) throw new Error(`no ${frame}`);
  const png = await page.locator(frame).screenshot({ animations: 'disabled', caret: 'hide' });
  const rects: Record<string, Rect> = {};
  for (const [key, selector] of Object.entries(boxes)) {
    const target = page.locator(selector).first();
    if ((await target.count()) === 0) continue;
    const box = await target.boundingBox();
    if (box) rects[key] = { ...box, x: box.x - frameBox.x, y: box.y - frameBox.y };
  }
  return { png, rects };
}

const HEADER: Rect = { x: 50, y: 1, width: 1051, height: 85 };
const STATES = [
  { state: 'nuevo', index: 1, regions: ['header'] },
  { state: 'menu', index: 2, regions: ['header', 'menu'] },
  { state: 'perfil', index: 3, regions: ['profile'] },
] as const;

test('the bars and menus match the approved mockup', async ({ page }) => {
  test.skip(!REFERENCE, 'TOPBAR_REFERENCE (the approved mockup) is outside the repo');
  await page.setViewportSize({ width: 1280, height: 900 });
  const results: Record<string, unknown> = {};
  for (const font of ['mockup', 'geist'] as const) {
    for (const { state, index, regions } of STATES) {
      // The mockup, as approved, with its callouts hidden.
      await page.goto(`file://${REFERENCE}`);
      await page.waitForFunction(() => document.querySelectorAll('svg.lucide').length > 50);
      await page.addStyleTag({
        content:
          font === 'geist'
            ? `.callout{display:none!important} @font-face{font-family:GeistRef;src:url(${GEIST}) format('woff2');font-weight:100 900} .app,.app *{font-family:GeistRef!important;-webkit-font-smoothing:antialiased}`
            : '.callout{display:none!important}',
      });
      // The picture is pinned at the page's origin: in the flowing page it sits at a fractional
      // y, which would draw every glyph half a pixel off and count as a difference.
      await page.evaluate((i) => {
        document.querySelectorAll('.app')[i]?.classList.add('topbar-shot');
      }, index);
      await page.addStyleTag({
        content: '.app.topbar-shot{position:fixed!important;top:0;left:0;z-index:10}',
      });
      await page.evaluate(() => document.fonts.ready.then(() => undefined));
      const app = '.app.topbar-shot';
      const ref = await shoot(page, app, {
        menu: '.app.topbar-shot .menu',
        profile: '.app.topbar-shot .pmenu',
      });
      fs.writeFileSync(path.join(SHOTS, `ref-${font}-${state}.png`), ref.png);

      // The app, in the same state.
      await openHarness(page, `lang=es&state=${state}&frame=mockup`, 'light');
      if (state === 'menu') {
        await page.getByTestId('live-header-menu').click();
        await page.getByTestId('live-header-menu-panel').waitFor();
        await page.mouse.move(1, 1);
        await page.waitForTimeout(250);
      }
      const real = await shoot(page, '[data-testid=harness-frame]', {
        menu: '[data-testid=live-header-menu-panel]',
        profile: '[data-testid=profile-menu]',
      });
      if (font === 'mockup') fs.writeFileSync(path.join(SHOTS, `real-${state}.png`), real.png);

      for (const region of regions) {
        let ra: Rect = HEADER;
        let rb: Rect = HEADER;
        if (region !== 'header') {
          const a = ref.rects[region];
          const b = real.rects[region];
          if (!a || !b) throw new Error(`no ${region} box in ${state}`);
          // The mockup's frame cuts its menu at 540px: compare what both show.
          const height = Math.min(a.height, b.height, 541 - a.y, 541 - b.y);
          ra = { ...a, height };
          rb = { ...b, width: a.width, height };
        }
        const result = await diff(page, ref.png, real.png, ra, rb);
        fs.writeFileSync(
          path.join(SHOTS, `diff-${font}-${state}-${region}.png`),
          Buffer.from(result.png, 'base64'),
        );
        results[`${font}/${state}/${region}`] = {
          percent: result.percent,
          mismatch: result.mismatch,
          total: result.total,
          refBox: ra,
          realBox: rb,
        };
      }
    }
  }
  report.mockup = results;
  writeReport();
  console.log('[live-topbar] mockup diff', JSON.stringify(results));
});

// ----------------------------------------------------------------------------------------------
// 2. The audit

type Failure = { check: string; where: string; detail: string };

/** Runs in the page: the four checks over the bars and every open menu. */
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
    const position = getComputedStyle(el).position;
    return position === 'absolute' || position === 'fixed' || el.closest('.invisible') !== null;
  };
  /** Screen-reader-only text (sr-only: a 1px clipped box) is meant to be clipped. */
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
      '[data-testid=app-top-bar], [data-testid=live-header], [role=menu]',
    ),
  ].filter(visible);
  for (const root of roots) {
    const where = label(root).split(' ')[0] ?? 'root';
    const rootBox = root.getBoundingClientRect();
    const all = [root, ...root.querySelectorAll('*')].filter(
      (el) => visible(el) && el.closest('svg') === null && el.closest('.invisible') === null,
    );
    for (const parent of all) {
      // Overlap: visible siblings in normal flow never intersect.
      const kids = [...parent.children].filter(
        (kid) => visible(kid) && !decorative(kid) && kid.closest('.invisible') === null,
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
      // Clipping: overflowing text without an ellipsis (a scroller scrolls, it does not clip).
      const cs = getComputedStyle(parent);
      const clips = cs.overflowX === 'hidden' || cs.overflowX === 'clip';
      if (
        clips &&
        parent.scrollWidth > parent.clientWidth + 1 &&
        cs.textOverflow !== 'ellipsis' &&
        !screenReaderOnly(parent)
      ) {
        const textBearing = [...parent.childNodes].some(
          (node) => node.nodeType === Node.TEXT_NODE && node.textContent?.trim(),
        );
        if (textBearing || parent.querySelector('span, b')) {
          fails.push({
            check: 'clipping',
            where,
            detail: `${label(parent)} scrollWidth ${parent.scrollWidth} > ${parent.clientWidth}`,
          });
        }
      }
      // A control that leaves its bar is cut off by the page (scrolled tabs are fine).
      if (
        !root.matches('[role=menu]') &&
        parent !== root &&
        !inScroller(parent) &&
        !decorative(parent) &&
        !screenReaderOnly(parent)
      ) {
        const r = parent.getBoundingClientRect();
        if (r.right > rootBox.right + 0.5 || r.left < rootBox.left - 0.5) {
          fails.push({ check: 'clipping', where, detail: `${label(parent)} leaves the bar` });
        }
      }
    }
    // Baselines and targets, on every control.
    const controls = [
      ...root.querySelectorAll(
        'button, a[href], [role=menuitem], [role=menuitemradio], [role=tab]',
      ),
    ].filter((el) => visible(el) && el.closest('.invisible') === null);
    for (const control of controls) {
      const box = control.getBoundingClientRect();
      if (inScroller(control) && (box.right > window.innerWidth || box.left < 0)) continue;
      const min = phone ? 44 : 28;
      if (box.height < min - 0.5 || box.width < min - 0.5) {
        fails.push({
          check: 'target',
          where,
          detail: `${label(control)} ${box.width.toFixed(1)}×${box.height.toFixed(1)} < ${min}`,
        });
      }
      const icon = [...control.querySelectorAll('svg')].find(
        (svg) => visible(svg) && !decorative(svg.parentElement as Element),
      );
      const walker = document.createTreeWalker(control, NodeFilter.SHOW_TEXT);
      const texts: Text[] = [];
      for (let node = walker.nextNode(); node; node = walker.nextNode()) {
        const parent = node.parentElement;
        if (!node.textContent?.trim() || !parent || decorative(parent) || !visible(parent))
          continue;
        if (parent.closest('svg')) continue;
        texts.push(node as Text);
      }
      if (!icon || texts.length === 0) continue;
      const first = texts[0] as Text;
      const range = document.createRange();
      range.selectNodeContents(first);
      const textBox = range.getBoundingClientRect();
      const iconBox = icon.getBoundingClientRect();
      const delta = Math.abs(textBox.top + textBox.height / 2 - (iconBox.top + iconBox.height / 2));
      if (delta > 1.01) {
        fails.push({
          check: 'baseline',
          where,
          detail: `${label(control)} icon/label centres ${delta.toFixed(2)}px apart`,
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
const VARIANTS = [
  { id: 'one-tab', query: 'tabs=one' },
  { id: 'twelve-tabs', query: 'tabs=twelve' },
  { id: 'long-brand', query: 'tabs=twelve&brand=long' },
] as const;

test('the bars and menus pass the overlap audit everywhere', async ({ page }) => {
  const results: Array<{ config: string; menu: string; failures: Failure[] }> = [];
  for (const width of WIDTHS) {
    for (const theme of ['light', 'dark'] as const) {
      for (const lang of ['es', 'en'] as const satisfies readonly Lang[]) {
        for (const variant of VARIANTS) {
          const config = `${width}-${theme}-${lang}-${variant.id}`;
          const phone = width < 640;
          await page.setViewportSize({ width, height: 800 });
          await openHarness(page, `lang=${lang}&state=nuevo&${variant.query}`, theme);
          const run = async (menu: string) => {
            const failures = await page.evaluate(auditPage, phone);
            results.push({ config, menu, failures });
          };
          await run('bars');
          const menus: Array<[string, string]> = [
            ['more', 'live-header-menu'],
            ['tabs-more', 'live-tabs-more'],
            ['new', 'live-tab-new'],
            // Compartir lives in "…" since owner pick 3A (2026-12-28): 'more' audits it.
            ['profile', 'profile-menu-trigger'],
          ];
          for (const [menu, trigger] of menus) {
            const control = page.getByTestId(trigger);
            if (!(await control.isVisible().catch(() => false))) continue;
            await control.click();
            await page.locator('[role=menu]').first().waitFor({ timeout: 5_000 });
            await page.waitForTimeout(150);
            if (menu === 'more') {
              await page.screenshot({
                path: path.join(SHOTS, `audit-${config}.png`),
                clip: { x: 0, y: 0, width, height: 640 },
              });
            }
            await run(menu);
            await page.keyboard.press('Escape');
            await page.waitForTimeout(100);
          }
        }
      }
    }
  }
  const failed = results.filter((result) => result.failures.length > 0);
  report.audit = {
    configs: new Set(results.map((result) => result.config)).size,
    checks: results.length,
    failed: failed.length,
    results,
  };
  writeReport();
  console.log(
    `[live-topbar] audit: ${results.length} checks over ${new Set(results.map((r) => r.config)).size} configs, ${failed.length} with failures`,
  );
  for (const result of failed.slice(0, 40)) {
    console.log(
      `  ${result.config} ${result.menu}: ${result.failures.map((f) => `${f.check} ${f.detail}`).join(' | ')}`,
    );
  }
  expect(failed, 'every bar and menu passes the audit').toEqual([]);
});
