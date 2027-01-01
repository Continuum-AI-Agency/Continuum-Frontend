import type { Page } from '@playwright/test';
import { expect, type LiveFlow, test } from './fixtures';

// Ahora adaptive (ahora-adaptativo.md, built 12-29 without upsell locks; quiet lines 12-30): a brand
// sees the places for the products it has and nothing for the ones it does not, with no lock or
// «Ver Performance+» anywhere; a module with nothing to say folds into a line under «Sin
// novedades»; a line nothing read vouches for wears the grey dot, not the ✓. Each brand is Ahora's
// approved morning (or the quiet board) cut down to what that brand has, as the Backend serves it.

const PLACES = {
  overnight: 'live-ahora-overnight',
  pacing: 'live-ahora-pacing',
  fading: 'live-ahora-fading',
  studio: 'live-ahora-studio',
  best: 'live-ahora-best',
  planner: 'live-ahora-planner',
  organicWeek: 'live-ahora-organic-week',
  competition: 'live-ahora-competition',
} as const;
type Place = keyof typeof PLACES;
const PAID: Place[] = ['overnight', 'pacing', 'fading'];
const ORGANIC: Place[] = ['planner', 'organicWeek'];

const place = (page: Page, key: Place) => page.getByTestId(PLACES[key]);
const line = (page: Page, slot: string) => page.locator(`[data-ahora-quiet="${slot}"]`);

async function openAhora(live: LiveFlow, page: Page, key: string) {
  await live.open(key);
  await expect(page.getByTestId('live-grid').first()).toBeVisible();
}

/** No lock, no product name to buy, no «Ver Performance+» (owner 12-29: «evitemos el candadito»). */
async function expectNoUpsell(page: Page) {
  const grid = page.getByTestId('live-grid').first();
  await expect(
    grid.getByText(/Performance\+|Creative\+|Organic Studio|Activar Performance|Ver Performance/),
  ).toHaveCount(0);
}

/** Phone and desktop run the same flows: Ahora adapts the same way at 390 px. */
for (const phone of [false, true]) {
  test.describe(phone ? 'Ahora adaptive on a phone' : 'Ahora adaptive', () => {
    if (phone) test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });

    test.afterEach(async ({ page }) => {
      if (!phone) return;
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - window.innerWidth,
      );
      expect(overflow, 'no sideways scroll at 390 px').toBeLessThanOrEqual(0);
    });

    test('paid and organic: both products have their places', async ({ live, page }) => {
      await openAhora(live, page, 'both');
      await expect(page.getByTestId('live-brief-headline')).toBeVisible();
      await expect(page.getByTestId('live-ahora-waiting')).toBeVisible();
      for (const key of [...PAID, ...ORGANIC, 'studio', 'best'] as Place[]) {
        await expect(place(page, key)).toBeVisible();
      }
      // Nothing new from the competition: folded into a line, with the ✓.
      await expect(place(page, 'competition')).toHaveCount(0);
      await expect(line(page, 'competition')).toBeVisible();
      await expect(line(page, 'competition').getByTestId('live-ahora-line-quiet')).toBeVisible();
      await expectNoUpsell(page);
    });

    test('paid only: the ad places, nothing of organic', async ({ live, page }) => {
      await openAhora(live, page, 'paid-only');
      for (const key of PAID) await expect(place(page, key)).toBeVisible();
      for (const key of ORGANIC) {
        await expect(place(page, key)).toHaveCount(0);
        await expect(line(page, key)).toHaveCount(0);
      }
      await expectNoUpsell(page);
    });

    test('organic only: the planner and the organic week, nothing of ads', async ({
      live,
      page,
    }) => {
      await openAhora(live, page, 'organic-only');
      for (const key of ORGANIC) await expect(place(page, key)).toBeVisible();
      for (const key of PAID) {
        await expect(place(page, key)).toHaveCount(0);
        await expect(line(page, key)).toHaveCount(0);
      }
      await expect(page.getByText('MXN del plan')).toHaveCount(0);
      await expectNoUpsell(page);
    });

    test('neither: no places, only what to connect', async ({ live, page }) => {
      await openAhora(live, page, 'neither');
      for (const key of Object.keys(PLACES) as Place[])
        await expect(place(page, key)).toHaveCount(0);
      const quiet = page.getByTestId('live-ahora-quiet');
      await expect(quiet).toBeVisible();
      // Setup: what is left to connect, with the plug and its one way to connect.
      const setup = quiet.locator('[data-ahora-quiet^="module:"]');
      await expect(setup).toContainText('Falta conectar Google Ads, Meta Ads y Instagram');
      await expect(setup.getByTestId('live-ahora-line-lacks')).toBeVisible();
      await expect(
        setup
          .getByRole('link', { name: 'Conectar' })
          .or(setup.getByRole('button', { name: 'Conectar' })),
      ).toBeVisible();
      // No summary yet: nothing read vouches for it, so the grey dot.
      await expect(line(page, 'summary')).toContainText('Sin resumen todavía');
      await expect(line(page, 'summary').getByTestId('live-ahora-line-nodata')).toBeVisible();
      await expectNoUpsell(page);
    });

    test('empty modules fold into lines; a line with no data wears the grey dot', async ({
      live,
      page,
    }) => {
      await openAhora(live, page, 'quiet');
      await expect(place(page, 'best')).toBeVisible();
      // Read and empty: a line with the ✓ instead of a card.
      for (const slot of ['waiting', 'overnight', 'fading', 'studio']) {
        await expect(line(page, slot)).toBeVisible();
        await expect(line(page, slot).getByTestId('live-ahora-line-quiet')).toBeVisible();
        await expect(line(page, slot).getByTestId('live-ahora-line-nodata')).toHaveCount(0);
      }
      for (const key of ['overnight', 'fading', 'studio', 'planner', 'organicWeek'] as Place[]) {
        await expect(place(page, key)).toHaveCount(0);
      }
      // Nothing read vouches for these: the grey dot, never the ✓.
      for (const slot of ['planner', 'organicWeek', 'competition']) {
        await expect(line(page, slot).getByTestId('live-ahora-line-nodata')).toBeVisible();
        await expect(line(page, slot).getByTestId('live-ahora-line-quiet')).toHaveCount(0);
      }
      await expect(line(page, 'planner')).toContainText('No hay nada planeado esta semana');
      await expect(line(page, 'competition').getByText('Agregar competidores')).toBeVisible();
      await expectNoUpsell(page);
    });
  });
}
