import { expect, test } from './fixtures';

// Numbers on a Spanish brand read in es-MX (owner 12-29): a comma for thousands, a point for
// decimals, the currency's code after the amount, and the true minus sign: 1,200 · $30,000 ·
// −10%. Never the es-ES 1.200 or 30.000, never a hyphen for a negative change.

test('a Spanish brand reads 1,200 · $30,000 · −10%', async ({ live, page }) => {
  await live.open('both');
  await page.getByTestId('live-tab').filter({ hasText: 'Canales pagos' }).click();
  await page.keyboard.press('Escape');
  const strip = page
    .getByTestId('live-cell')
    .filter({ has: page.getByText('La cuenta en 30 días', { exact: true }) });
  await expect(strip).toBeVisible();
  await expect(strip).toContainText('1,200');
  // A narrow cell writes money short, the Mexican way («$30 mil MXN», numeros.md); never «30.000».
  await expect(strip).toContainText(/\$30(,000|\smil) MXN/);
  await expect(strip).toContainText('$25.00 MXN');
  await expect(strip).toContainText('−10%');
  const channels = page
    .getByTestId('live-cell')
    .filter({ has: page.getByText('Canales', { exact: true }) });
  await expect(channels).toContainText('$30,000 MXN');
  await expect(channels).toContainText('$90.00 MXN');

  const text = await page.getByTestId('live-grid').first().innerText();
  expect(text).not.toMatch(/\b1\.200\b/);
  expect(text).not.toMatch(/\b30\.000\b/);
  expect(text).not.toMatch(/(^|\s)-10\s?%/);
  expect(text).not.toMatch(/\$\s?\d{1,3}(\.\d{3})+\b/);
});
