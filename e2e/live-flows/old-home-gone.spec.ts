import type { Page } from '@playwright/test';
import { LIVE_CANVAS_HINT_COOKIE } from '../../src/lib/live/canvasHint';
import { expect, type LiveFlow, test } from './fixtures';

// The old Inicio is gone and Live is every brand's home (owner, 2027-01-01). Every address that
// used to reach the old Inicio now ends on /dashboard, which draws Live for a brand that has it and
// Live's not-yet state («Live todavía no está activo…») for a brand that does not: never a blank
// page, a 404 or a redirect loop. Checked for the brand's owner, a client (viewer) and Continuum
// staff. The left menu is left out on purpose (being rebuilt by another lane).

const NOT_YET = 'Live todavía no está activo para esta marca';

const notOpen = (page: Page) => page.getByTestId('live-not-open');
const liveTabs = (page: Page) => page.getByTestId('live-tabs-bar').first();

/** How many times the browser asked the app for a page (a redirect loop asks without end). */
function countDocuments(page: Page) {
  const urls: string[] = [];
  page.on('request', (request) => {
    if (request.isNavigationRequest() && request.frame() === page.mainFrame())
      urls.push(new URL(request.url()).pathname);
  });
  return urls;
}

async function landsOnNotYet(page: Page) {
  await expect(notOpen(page)).toBeVisible({ timeout: 90_000 });
  await expect(notOpen(page)).toContainText(NOT_YET);
  expect(new URL(page.url()).pathname).toBe('/dashboard');
  await expect(page.getByText('404')).toHaveCount(0);
}

async function visit(live: LiveFlow, scenario: string, path: string) {
  await live.signIn(scenario);
  const documents = countDocuments(live.page);
  await live.page.goto(path);
  return documents;
}

// The old Inicio's own address, its view and draft parameters, the locale-prefixed forms a
// bookmark or an old email may hold, and the Live addresses a brand without Live may open.
const ENTRY_POINTS = [
  '/dashboard',
  '/dashboard/classic',
  '/dashboard/classic?view=all&homeDraft=abc',
  '/dashboard?view=paid',
  '/dashboard?homeDraft=abc',
  '/es/dashboard',
  '/es/dashboard/classic',
  '/en/dashboard/classic?view=organic',
  '/pt-BR/dashboard/classic',
  '/dashboard/modules',
  '/dashboard?tab=execute',
  '/dashboard?tab=sessions&session=abc',
  '/dashboard?canvas=00000000-0000-4000-8000-c00008000001',
  '/dashboard?invite=accepted',
] as const;

test.describe('a brand without Live lands on the not-yet state from every address', () => {
  for (const path of ENTRY_POINTS) {
    test(`${path}`, async ({ live, page }) => {
      const documents = await visit(live, 'no-live', path);
      await landsOnNotYet(page);
      // A redirect or two (locale prefix, the old address), never a loop.
      expect(documents.length).toBeLessThanOrEqual(4);
    });
  }

  test('a client (viewer) sees the not-yet state', async ({ live, page }) => {
    await visit(live, 'no-live-client', '/dashboard/classic');
    await landsOnNotYet(page);
  });

  test('Continuum staff sees the not-yet state on a brand with no row', async ({ live, page }) => {
    await visit(live, 'no-live-staff', '/dashboard/classic');
    await landsOnNotYet(page);
  });

  test('the not-yet state offers the Chat and connecting accounts', async ({ live, page }) => {
    await visit(live, 'no-live', '/dashboard');
    await landsOnNotYet(page);
    await expect(notOpen(page).getByRole('link', { name: 'Conectar cuentas' })).toHaveAttribute(
      'href',
      '/settings/integrations',
    );
    const chat = notOpen(page).getByRole('link', { name: 'Abrir el Chat' });
    await expect(chat).toHaveAttribute('href', '/chat');
    await chat.click();
    await expect(page).toHaveURL(/\/chat(\?|$)/, { timeout: 90_000 });
    await expect(page.getByText('404')).toHaveCount(0);
  });

  test('a browser that kept a canvas for the brand ends on the not-yet state, not in a loop', async ({
    live,
    page,
  }) => {
    const scenario = await live.signIn('no-live');
    // The hint a visit left while the brand had Live (a rollback, or a row removed by hand).
    await page.context().addCookies([
      {
        name: LIVE_CANVAS_HINT_COOKIE,
        value: scenario.brand.id,
        domain: new URL(page.url() === 'about:blank' ? 'http://localhost' : page.url()).hostname,
        path: '/',
      },
    ]);
    const documents = countDocuments(page);
    await page.goto('/dashboard');
    await landsOnNotYet(page);
    expect(documents.length).toBeLessThanOrEqual(3);
    const cookies = await page.context().cookies();
    const hint = cookies.find((cookie) => cookie.name === LIVE_CANVAS_HINT_COOKIE)?.value ?? '';
    expect(hint).not.toContain(scenario.brand.id);
  });
});

test.describe('a brand with Live lands on Live from the old addresses', () => {
  for (const path of [
    '/dashboard/classic',
    '/dashboard/classic?view=all&homeDraft=abc',
    '/es/dashboard/classic',
    '/dashboard?view=paid',
  ]) {
    test(`${path}`, async ({ live, page }) => {
      const documents = await visit(live, 'both', path);
      await expect(liveTabs(page)).toBeVisible({ timeout: 90_000 });
      expect(new URL(page.url()).pathname).toBe('/dashboard');
      await expect(notOpen(page)).toHaveCount(0);
      expect(documents.length).toBeLessThanOrEqual(4);
    });
  }

  test('a client (viewer) of a Live brand sees Live', async ({ live, page }) => {
    await visit(live, 'live-client', '/dashboard/classic');
    await expect(liveTabs(page)).toBeVisible({ timeout: 90_000 });
    await expect(notOpen(page)).toHaveCount(0);
  });
});

test.describe('the ⌘K palette', () => {
  for (const scenario of ['both', 'no-live']) {
    test(`has no «Inicio anterior» entry (${scenario})`, async ({ live, page }) => {
      await visit(live, scenario, '/dashboard');
      await expect(scenario === 'both' ? liveTabs(page) : notOpen(page)).toBeVisible({
        timeout: 90_000,
      });
      await page.keyboard.press('ControlOrMeta+k');
      const palette = page.locator('[cmdk-root]');
      await expect(palette).toBeVisible();
      await expect(palette.getByText('Live', { exact: true }).first()).toBeVisible();
      await expect(palette.getByText(/Inicio anterior/i)).toHaveCount(0);
      await expect(palette.getByText(/Previous Home/i)).toHaveCount(0);
    });
  }
});
