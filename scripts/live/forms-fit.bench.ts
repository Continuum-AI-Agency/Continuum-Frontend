/**
 * live:forms:fit:bench — every Live module, in every visual form that can draw it, at several cell
 * widths, measured in a real browser for text that collides or is cut.
 *
 *   cd Continuum-Frontend && bun scripts/live/forms-fit.bench.ts --base http://localhost:3121 [--out <dir>] [--w 280,360,460,600,820]
 *
 * It reads the dev-only page /es/dev-preview/live-forms (src/app/[locale]/dev-preview/live-forms),
 * served by a dev server you start yourself. That page draws the anonymized recorded fixture in
 * this repo, or the modules in the JSON file the dev server was started with as
 * LIVE_FORMS_FIXTURE (a local dump of real modules that never enters the repo):
 *
 *   PORT=3121 NEXT_DIST_DIR=.next/live-forms LIVE_FORMS_FIXTURE=<file> bun run dev
 *
 * Per cell (one module, one form, one width) it asserts on the rendered page:
 *   - no two pieces of visible text overlap (HTML text and SVG <text> alike), beyond a sliver;
 *   - no visible text is cut by the card's edge (the card clips; an ellipsis is fine, a spill is not);
 *   - the card body never scrolls sideways.
 * Each failing cell is screenshotted into --out. Text scrolled out of the body's view is not
 * measured (the body scrolls down on purpose).
 *
 * Un-exercised, by name: the frame's own chrome (menu, origin chip, reason chip), the live canvas's
 * grid placement, dark mode, phone widths below 280 px.
 */

import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';
import { createBenchRecorder } from '../../e2e/support/benchRecorder';
import { benchBrowserChannel } from '../../e2e/support/prodEnv';

const here = path.dirname(fileURLToPath(import.meta.url));
const FRONTEND_DIR = path.resolve(here, '../..');

const argValue = (flag: string): string | undefined => {
  const index = process.argv.indexOf(flag);
  return index >= 0 ? process.argv[index + 1] : undefined;
};
const BASE = argValue('--base') ?? 'http://localhost:3121';
const OUT_DIR = path.resolve(
  argValue('--out') ?? path.join(FRONTEND_DIR, 'test-results/live-forms-fit'),
);
const WIDTHS = argValue('--w') ?? '280,360,460,600,820';
const FORM = argValue('--form');
const TYPE = argValue('--type');

export type FitIssue = { kind: 'overlap' | 'cut' | 'sideways' | 'crash'; detail: string };
export type FitCell = { key: string; form: string; type: string; width: number; issues: FitIssue[] };

/** Runs in the page: measures every cell. Kept free of closures over Node values. */
function measureCells(): FitCell[] {
  const MIN_AREA = 6;
  const visible = (el: Element) => {
    const style = getComputedStyle(el);
    return style.visibility !== 'hidden' && style.display !== 'none' && Number(style.opacity) > 0;
  };
  const intersect = (a: DOMRect, b: DOMRect) => {
    const w = Math.min(a.right, b.right) - Math.max(a.left, b.left);
    const h = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
    return w > 0 && h > 0 ? w * h : 0;
  };
  const out: FitCell[] = [];
  for (const cell of document.querySelectorAll<HTMLElement>('[data-fit-case]')) {
    const article = cell.querySelector('article');
    const body = cell.querySelector<HTMLElement>('[data-fit-body]');
    if (!article || !body) continue;
    const view = body.getBoundingClientRect();
    const boxes: { text: string; rect: DOMRect; owner: Element; cut: boolean }[] = [];
    /** The part of a text box its clipping ancestors (up to the card) leave on screen, and
     *  whether one of them cut it sideways with no ellipsis to say so. */
    const clipped = (rect: DOMRect, owner: Element) => {
      let left = rect.left;
      let right = rect.right;
      let top = rect.top;
      let bottom = rect.bottom;
      let cut = false;
      for (let el: Element | null = owner; el && article.contains(el); el = el.parentElement) {
        const style = getComputedStyle(el);
        const clipsX = style.overflowX !== 'visible';
        const clipsY = style.overflowY !== 'visible';
        if (!clipsX && !clipsY) continue;
        const box = el.getBoundingClientRect();
        if (clipsX) {
          const lost = Math.max(0, box.left - left) + Math.max(0, right - box.right);
          // An ellipsis says the text goes on; a hard clip hides it.
          if (lost > 2 && style.textOverflow !== 'ellipsis') cut = true;
          left = Math.max(left, box.left);
          right = Math.min(right, box.right);
        }
        if (clipsY) {
          top = Math.max(top, box.top);
          bottom = Math.min(bottom, box.bottom);
        }
      }
      return { rect: new DOMRect(left, top, Math.max(0, right - left), Math.max(0, bottom - top)), cut };
    };
    const walker = document.createTreeWalker(article, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const text = node.textContent?.trim() ?? '';
      const owner = node.parentElement;
      if (!text || !owner || owner.closest('title, .sr-only')) continue;
      if (!visible(owner)) continue;
      const svgText = owner.closest('text');
      const rects = svgText
        ? [svgText.getBoundingClientRect()]
        : Array.from(
            (() => {
              const range = document.createRange();
              range.selectNodeContents(node);
              return range.getClientRects();
            })(),
          );
      for (const raw of rects) {
        if (raw.width < 1 || raw.height < 1) continue;
        const seen = clipped(raw, svgText ?? owner);
        // Scrolled out of the body's view, or wholly clipped: not on screen.
        if (seen.rect.width < 1 || seen.rect.height < 1) continue;
        if (body.contains(owner) && (seen.rect.bottom <= view.top + 1 || seen.rect.top >= view.bottom - 1))
          continue;
        boxes.push({ text, rect: seen.rect, owner: svgText ?? owner, cut: seen.cut });
      }
    }
    const issues: FitIssue[] = [];
    const crash = cell.querySelector<HTMLElement>('[data-fit-crash]');
    if (crash) issues.push({ kind: 'crash', detail: crash.dataset.fitCrash ?? '' });
    for (let i = 0; i < boxes.length; i += 1) {
      const a = boxes[i];
      if (!a) continue;
      if (a.cut) issues.push({ kind: 'cut', detail: `"${a.text.slice(0, 40)}" is cut with no ellipsis` });
      for (let j = i + 1; j < boxes.length; j += 1) {
        const b = boxes[j];
        if (!b || a.owner === b.owner || a.owner.contains(b.owner) || b.owner.contains(a.owner))
          continue;
        const area = intersect(a.rect, b.rect);
        const smaller = Math.min(a.rect.width * a.rect.height, b.rect.width * b.rect.height);
        if (area > MIN_AREA && area > smaller * 0.12)
          issues.push({
            kind: 'overlap',
            detail: `"${a.text.slice(0, 30)}" × "${b.text.slice(0, 30)}"`,
          });
      }
    }
    if (body.scrollWidth > body.clientWidth + 1)
      issues.push({ kind: 'sideways', detail: `${body.scrollWidth} > ${body.clientWidth}` });
    out.push({
      key: cell.dataset.fitCase ?? '',
      form: cell.dataset.fitForm ?? '',
      type: cell.dataset.fitType ?? '',
      width: Number(cell.dataset.fitWidth),
      issues,
    });
  }
  return out;
}

async function main() {
  const notes: string[] = [];
  const rec = createBenchRecorder('live:forms:fit:bench', notes);
  mkdirSync(OUT_DIR, { recursive: true });
  const browser = await chromium.launch(benchBrowserChannel());
  try {
    const context = await browser.newContext({ viewport: { width: 1600, height: 1000 } });
    // Spanish, the beta brands' language and the longer one: the copy a card must fit.
    await context.addCookies([{ name: 'NEXT_LOCALE', value: 'es', url: BASE }]);
    const page = await context.newPage();
    const query = new URLSearchParams({ w: WIDTHS });
    if (FORM) query.set('form', FORM);
    if (TYPE) query.set('type', TYPE);
    await page.goto(`${BASE}/dev-preview/live-forms?${query}`, {
      waitUntil: 'networkidle',
      timeout: 300_000,
    });
    await page.waitForSelector('[data-testid="live-forms-preview"]', { timeout: 300_000 });
    await page.evaluate(() => document.fonts.ready);
    const cells = await page.evaluate(measureCells);
    rec.record('preview drew cells', cells.length > 0 ? 'PASS' : 'FAIL', `${cells.length} cells`);
    const byForm = new Map<string, FitCell[]>();
    for (const cell of cells) byForm.set(cell.form, [...(byForm.get(cell.form) ?? []), cell]);
    for (const [form, list] of [...byForm].sort(([a], [b]) => a.localeCompare(b))) {
      const bad = list.filter((cell) => cell.issues.length > 0);
      const sample = bad
        .slice(0, 3)
        .map((cell) => `${cell.type}@${cell.width}: ${cell.issues[0]?.kind} ${cell.issues[0]?.detail}`)
        .join(' | ');
      rec.record(
        `form ${form}: text fits at every width`,
        bad.length ? 'FAIL' : 'PASS',
        `${list.length - bad.length}/${list.length} cells clean${sample ? `; ${sample}` : ''}`,
      );
      for (const cell of bad.slice(0, 6)) {
        const locator = page.locator(
          `[data-fit-case="${cell.key}"][data-fit-width="${cell.width}"]`,
        );
        await locator
          .screenshot({ path: path.join(OUT_DIR, `${form}--${cell.type}--${cell.width}.png`) })
          .catch(() => undefined);
      }
    }
    writeFileSync(path.join(OUT_DIR, 'cells.json'), JSON.stringify(cells, null, 2));
    notes.push(`cells and screenshots in ${OUT_DIR}`);
  } finally {
    await browser.close();
  }
  rec.print();
  process.exit(rec.failed() ? 1 : 0);
}

if (import.meta.main) await main();
