import { expect, test } from '@playwright/test';
import { GALLERY_LOCALES, itemLocator, openGallery, themeOf } from './gallery';

// One baseline per gallery item, per project (light, dark, mobile 390px), in
// ./__screenshots__/<project>/<item id>.png. Soft assertions: one changed item does not hide the
// rest, and the run lists every item whose drawing moved.
//
// Each item is captured ONCE and compared as a buffer (toMatchSnapshot), not with toHaveScreenshot:
// that one re-captures until two shots agree, up to the expect timeout, so every changed item cost
// 15 s and a run with a moved token took longer than anyone waits before a push (live:gate). The
// page is already still (reduced motion, frozen clock, fonts loaded), so one capture is the drawing.

const CAPTURE = { animations: 'disabled', caret: 'hide', scale: 'css' } as const;
/** Per-pixel colour distance (0..1, YIQ) and how many pixels may pass it. An absolute count, not a
 *  share: the whole canvas item is thousands of pixels tall, and a ratio there let a moved violet
 *  through. Same-machine reruns differ by zero pixels; any real change moves hundreds. */
const COMPARE = { threshold: 0.03, maxDiffPixels: 20 } as const;

for (const locale of GALLERY_LOCALES) {
  test(`live gallery (${locale}) matches its baselines`, async ({ page }, testInfo) => {
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(`pageerror: ${error.message}`));
    page.on('console', (message) => {
      if (message.type() === 'error') errors.push(`console: ${message.text().slice(0, 300)}`);
    });
    const ids = await openGallery(page, locale, themeOf(testInfo));
    expect(ids.length, 'the gallery drew no items').toBeGreaterThan(0);
    const uncovered = await page.locator('[data-gallery-uncovered]').count();
    expect.soft(uncovered, 'a visual form has no fixture that fits it').toBe(0);
    for (const id of ids) {
      const shot = await itemLocator(page, id).screenshot(CAPTURE);
      expect.soft(shot, `${testInfo.project.name}/${id}.png`).toMatchSnapshot(`${id}.png`, COMPARE);
    }
    console.log(
      `[live-visual] ${testInfo.project.name} ${locale}: ${ids.length} items screenshotted, ${errors.length} browser errors`,
    );
    for (const error of errors.slice(0, 10)) console.log(`  ${error}`);
  });
}

// A module whose connection broke lives on its own page (?state=reconnect), for the same reason
// as the chat answers below: on the default page it would move the canvas.
for (const locale of GALLERY_LOCALES) {
  test(`live reconnect state (${locale}) matches its baselines`, async ({ page }, testInfo) => {
    const ids = await openGallery(page, locale, themeOf(testInfo), '&state=reconnect');
    expect(ids.length, 'the gallery drew no reconnect item').toBeGreaterThan(0);
    for (const id of ids) {
      const shot = await itemLocator(page, id).screenshot(CAPTURE);
      expect.soft(shot, `${testInfo.project.name}/${id}.png`).toMatchSnapshot(`${id}.png`, COMPARE);
    }
  });
}

// The chat answers live on their own page (?kind=chat): on the default one they would move the
// canvas, which draws the sections near the viewport.
for (const locale of GALLERY_LOCALES) {
  test(`live chat answers (${locale}) match their baselines`, async ({ page }, testInfo) => {
    const ids = await openGallery(page, locale, themeOf(testInfo), '&kind=chat');
    expect(ids.length, 'the gallery drew no chat answers').toBeGreaterThan(0);
    // The markdown renderer is a chunk of its own: wait until every lead and every action row
    // holds its words, or a capture lands on the rows with their text still loading.
    await page.waitForFunction(
      () =>
        [
          ...document.querySelectorAll(
            '[data-chat-lead], [data-chat-body], [data-chat-action-text]',
          ),
        ].every((node) => (node.textContent ?? '').trim().length > 0),
      undefined,
      { timeout: 60_000 },
    );
    for (const id of ids) {
      const shot = await itemLocator(page, id).screenshot(CAPTURE);
      expect.soft(shot, `${testInfo.project.name}/${id}.png`).toMatchSnapshot(`${id}.png`, COMPARE);
    }
  });
}
