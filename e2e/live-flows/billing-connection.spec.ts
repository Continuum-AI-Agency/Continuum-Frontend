import type { Page } from '@playwright/test';
import { expect, test } from './fixtures';
import { BROKEN_REASON } from './mock/scenarios';

// The billing lock (owner 12-29: card failed and the paid period over → paid features wait until it
// pays; nothing is deleted) and a broken connection (owner 12-29: «que no aparezca ninguna cifra y
// que pida reconectarlo»). A paused brand's figures from paid reads never show, on Ahora or on a
// tab, and the owner is told how to pay; a module whose Meta login broke shows no figure, only why
// and «Volver a conectar Meta».

/** Figures the approved morning shows when everything reads: none of them may show here. */
const MORNING_PAID_FIGURES = ['$174,600', '$41,300', '$214', '4.6'];

const grid = (page: Page) => page.getByTestId('live-grid').first();
const paidTab = (page: Page) => page.getByTestId('live-tab').filter({ hasText: 'Canales pagos' });
const cellTitled = (page: Page, title: string) =>
  page.getByTestId('live-cell').filter({ has: page.getByText(title, { exact: true }) });

test.describe('billing lock', () => {
  test('Ahora: the banner with the way to pay, paid places folded, no paid figure', async ({
    live,
    page,
  }) => {
    await live.open('paused');
    const banner = page.getByTestId('live-ahora-pause');
    await expect(banner).toBeVisible();
    await expect(banner).toHaveAttribute('data-payer', 'you');
    await expect(banner).toContainText('26 dic');
    await expect(banner.getByTestId('live-pause-pay')).toBeVisible();

    const paused = page.getByTestId('live-ahora-paused');
    await expect(paused).toBeVisible();
    for (const slot of ['pacing', 'fading', 'planner']) {
      await expect(paused.locator(`[data-ahora-paused="${slot}"]`)).toBeVisible();
    }
    for (const figure of MORNING_PAID_FIGURES) await expect(grid(page)).not.toContainText(figure);
    await expect(page.getByTestId('live-ahora-pacing')).toHaveCount(0);
    await expect(page.getByTestId('live-ahora-fading')).toHaveCount(0);
  });

  test('a tab that is not Ahora: the banner stays, the paid parts show no figure', async ({
    live,
    page,
  }) => {
    await live.open('paused');
    await paidTab(page).click();
    await page.keyboard.press('Escape');
    await expect(page.getByTestId('live-ahora-pause')).toBeVisible();
    const strip = cellTitled(page, 'La cuenta en 30 días');
    await expect(strip).toBeVisible();
    await expect(strip).toContainText('Actualizar pago');
    await expect(strip).not.toContainText('1,200');
    await expect(strip).not.toContainText('$30,000');
    await expect(grid(page)).not.toContainText('$30,000');
  });

  test('the chat waits for the payment: nothing can be asked', async ({ live, page }) => {
    await live.open('paused');
    await page.getByTestId('live-chat-toggle').click();
    await expect(page.getByTestId('live-chat-paused')).toBeVisible();
    await expect(page.getByTestId('live-chat-input')).toBeDisabled();
  });
});

test.describe('broken connection', () => {
  test('Ahora: the broken places fold into lines with only the fix', async ({ live, page }) => {
    await live.open('broken');
    for (const slot of ['pacing', 'fading']) {
      const line = page.locator(`[data-ahora-quiet="${slot}"]`);
      await expect(line).toBeVisible();
      await expect(line.getByTestId('live-ahora-line-lacks')).toBeVisible();
      await expect(line).toContainText('La conexión con Meta venció');
      await expect(line.getByText('Volver a conectar Meta')).toBeVisible();
    }
    await expect(page.getByTestId('live-ahora-pacing')).toHaveCount(0);
    await expect(page.getByTestId('live-ahora-fading')).toHaveCount(0);
    for (const figure of ['$174,600', '$214', '4.6'])
      await expect(grid(page)).not.toContainText(figure);
  });

  test('a tab: the broken part shows no figure, only why and «Volver a conectar Meta»', async ({
    live,
    page,
  }) => {
    await live.open('broken');
    await paidTab(page).click();
    await page.keyboard.press('Escape');
    const strip = cellTitled(page, 'La cuenta en 30 días');
    await expect(strip).toBeVisible();
    await expect(strip).toContainText('No se pudo leer');
    await expect(strip).toContainText(BROKEN_REASON.split(' y ')[0] ?? BROKEN_REASON);
    const reconnect = strip
      .getByRole('link', { name: 'Volver a conectar Meta' })
      .or(strip.getByRole('button', { name: 'Volver a conectar Meta' }));
    await expect(reconnect).toBeVisible();
    for (const figure of ['1,200', '$30,000', '$25.00', '−10%']) {
      await expect(strip).not.toContainText(figure);
    }
    // The parts whose connection works keep their figures.
    await expect(cellTitled(page, 'Campañas principales')).toContainText('$2,000');
  });
});
