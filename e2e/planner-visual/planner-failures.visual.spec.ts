import { expect, test } from '@playwright/test';

// One baseline per screen and language: the planner's failure screens as the owner approved them
// (o1 week, o2 unconfirmed send, o3 one action per failure, o4 reschedule, o5 video-only post,
// o6 image proportion), and o7: the o3 cards with the reasons the publish worker names since
// 31 Dec (a refusal the platform does not explain, a temporary failure that outlasted its retries,
// files outside a platform's limits). Captured once and compared as a buffer, like the Live gallery.

const SHOTS = ['o1', 'o2', 'o3', 'o4', 'o5', 'o6', 'o7'] as const;
const LANGS = ['es', 'en'] as const;
/** Wednesday 30 Dec, 12:00 in Mexico City: the TikTok post of the 29th reschedules to the 31st. */
const FROZEN_NOW = new Date('2026-12-30T18:00:00.000Z');
const CAPTURE = { animations: 'disabled', caret: 'hide', scale: 'css' } as const;
const COMPARE = { threshold: 0.03, maxDiffPixels: 20 } as const;

for (const lang of LANGS) {
  test(`planner failure screens (${lang}) match their baselines`, async ({ page }, testInfo) => {
    await page.clock.setFixedTime(FROZEN_NOW);
    await page.addInitScript(() => {
      window.localStorage.setItem('theme', JSON.stringify('light'));
    });
    for (const shot of SHOTS) {
      await page.goto(`/${lang}/planner-failures?shot=${shot}&lang=${lang}`);
      const main = page.locator(`[data-planner-shot="${shot}"]`);
      await main.waitFor({ state: 'visible', timeout: 120_000 });
      await page.addStyleTag({ content: 'nextjs-portal { display: none !important; }' });
      if (shot === 'o4') {
        await page.locator('[data-card-failure] [data-failure-action="reschedule"]').click();
        await page.locator('[data-reschedule-failed]').waitFor({ state: 'visible' });
      }
      await page.evaluate(() => document.fonts.ready.then(() => undefined));
      const shotBuffer = await page.screenshot({ ...CAPTURE, fullPage: true });
      expect
        .soft(shotBuffer, `${testInfo.project.name}/${lang}-${shot}.png`)
        .toMatchSnapshot(`${lang}-${shot}.png`, COMPARE);
    }
  });
}
