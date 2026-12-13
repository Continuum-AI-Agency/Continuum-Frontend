import { expect, test } from '@playwright/test';
import { GALLERY_LOCALES, itemLocator, openGallery, themeOf } from './gallery';

// One baseline per gallery item, per project (light, dark, mobile 390px), in
// ./__screenshots__/<project>/<item id>.png. Soft assertions: one changed item does not hide the
// rest, and the run lists every item whose drawing moved.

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
      await expect.soft(itemLocator(page, id)).toHaveScreenshot(`${id}.png`);
    }
    console.log(
      `[live-visual] ${testInfo.project.name} ${locale}: ${ids.length} items screenshotted, ${errors.length} browser errors`,
    );
    for (const error of errors.slice(0, 10)) console.log(`  ${error}`);
  });
}
