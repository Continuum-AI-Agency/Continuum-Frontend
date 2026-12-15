import type { Page, TestInfo } from '@playwright/test';

// Shared by the Live gallery specs: open one language of the gallery in one theme, with the clock
// frozen (relative times like "2 hours ago" must not drift between runs), and list its items.

export const GALLERY_LOCALES = ['en', 'es'] as const;
export type GalleryLocale = (typeof GALLERY_LOCALES)[number];

/** Just after the fixtures' read time (src/components/live/__gallery__/fixtures.ts GALLERY_NOW). */
const FROZEN_NOW = new Date('2026-12-01T13:00:00.000Z');

export function themeOf(testInfo: TestInfo): 'light' | 'dark' {
  return testInfo.project.name === 'dark' ? 'dark' : 'light';
}

export async function openGallery(
  page: Page,
  locale: GalleryLocale,
  theme: 'light' | 'dark',
  query = '',
): Promise<string[]> {
  await page.clock.setFixedTime(FROZEN_NOW);
  // The app's theme provider reads this key (e2e/support/contrast.ts seeds it the same way).
  await page.addInitScript((next) => {
    window.localStorage.setItem('theme', JSON.stringify(next));
  }, theme);
  await page.goto(`/en/live-gallery?lang=${locale}${query}`);
  await page.locator('[data-gallery-item]').first().waitFor({ state: 'visible', timeout: 120_000 });
  await page
    .waitForFunction(
      (expected) => document.documentElement.getAttribute('data-theme') === expected,
      theme,
      { timeout: 15_000 },
    )
    .catch(() => undefined);
  // The Next.js dev overlay badge floats over the items and is not the page.
  await page.addStyleTag({ content: 'nextjs-portal { display: none !important; }' });
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
  await settleImages(page);
  return page
    .locator('[data-gallery-item]')
    .evaluateAll((nodes) => nodes.map((node) => node.getAttribute('data-gallery-item') ?? ''));
}

/** Lazy thumbnails below the phone fold only start loading once scrolled to, so a capture could
 *  land on the placeholder (a flaky diff on the creative wall). Load every image up front, wait
 *  until each one has decoded, then give the thumbnail's onLoad state a frame to paint. */
async function settleImages(page: Page): Promise<void> {
  await page.evaluate(async () => {
    const images = Array.from(document.images);
    for (const image of images) image.loading = 'eager';
    const loaded = Promise.all(
      images.map((image) =>
        image.complete
          ? Promise.resolve()
          : new Promise<void>((resolve) => {
              image.addEventListener('load', () => resolve(), { once: true });
              image.addEventListener('error', () => resolve(), { once: true });
            }),
      ),
    );
    await Promise.race([loaded, new Promise((resolve) => setTimeout(resolve, 15_000))]);
    await Promise.all(images.map((image) => image.decode().catch(() => undefined)));
    await new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
  });
}

export function itemLocator(page: Page, id: string) {
  return page.locator(`[data-gallery-item="${id}"]`);
}
