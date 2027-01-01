import type { Locator, Page } from '@playwright/test';
import { expect, type LiveFlow, test } from './fixtures';
import { PROJECT_TABS } from './mock/scenarios';

// The Live tab row and each tab's index (tab-index-build, owner pick A 12-28): pressing a default
// tab opens its panel and its index; a part in the index takes the page to that part; Ejecutar
// keeps its place in the row at 1209 px while project tabs fold into «N más»; on a phone the picker
// opens the sheet with every tab as a chip and the open tab's parts. The index's tools group and the
// left menu are left out on purpose (being rebuilt by another lane).

const STARTERS = ['Canales pagos', 'Orgánico', 'Creativos'] as const;

async function openLive(live: LiveFlow) {
  await live.open('both');
}

const index = (page: Page) => page.getByTestId('live-tab-index');
const starterTab = (page: Page, name: string) =>
  page.getByTestId('live-tab').filter({ hasText: name });

/** The first row of an index whose part sits wholly below the visible page. */
async function rowBelowTheFold(page: Page, rows: Locator) {
  await expect(rows.first()).toBeVisible();
  const height = page.viewportSize()?.height ?? 0;
  for (const row of await rows.all()) {
    const key = (await row.getAttribute('data-row')) ?? '';
    if (!key.startsWith('module:')) continue;
    const box = await cellOf(page, key).boundingBox();
    if (box && box.y > height) return { row, key };
  }
  throw new Error('live-flows: every part of the tab is already on screen');
}

/** The cell a row of the index points at (`module:<id>`). */
function cellOf(page: Page, rowKey: string) {
  const id = rowKey.replace(/^module:/, '');
  return page.locator(`[data-testid="live-cell"][data-module-id="${id}"]`);
}

test.describe('tab row and tab index', () => {
  test('every default tab opens its index', async ({ live, page }) => {
    await openLive(live);

    // Ahora is open: pressing it again opens its index.
    await page.getByTestId('live-tab-now').click();
    await expect(index(page)).toBeVisible();
    await expect(index(page).getByTestId('live-tab-index-header')).toContainText('Ahora');
    await expect(index(page).getByTestId('live-tab-index-row').first()).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(index(page)).toHaveCount(0);

    for (const name of STARTERS) {
      await starterTab(page, name).click();
      await expect(starterTab(page, name)).toHaveAttribute('data-active', 'true');
      await expect(index(page)).toBeVisible();
      await expect(index(page).getByTestId('live-tab-index-header')).toContainText(name);
      await expect(index(page).getByTestId('live-tab-index-row').first()).toBeVisible();
      await page.keyboard.press('Escape');
      await expect(index(page)).toHaveCount(0);
    }

    await page.getByTestId('live-tab-execute').click();
    await expect(page.getByTestId('execute-view')).toBeVisible();
    await expect(index(page)).toBeVisible();
    await expect(index(page).getByTestId('live-tab-index-header')).toContainText('Ejecutar');
    await expect(index(page).getByTestId('live-tab-index-row').first()).toBeVisible();
  });

  test('a part in the index takes the page to it', async ({ live, page }) => {
    // A short window, so the tab's last parts start below it.
    await page.setViewportSize({ width: 1440, height: 600 });
    await openLive(live);
    await starterTab(page, 'Canales pagos').click();
    await expect(index(page)).toBeVisible();
    const { row, key } = await rowBelowTheFold(page, index(page).getByTestId('live-tab-index-row'));
    const target = cellOf(page, key);
    await expect(target).not.toBeInViewport();

    await row.click();
    await expect(index(page)).toHaveCount(0);
    await expect(target).toBeInViewport();
    await expect(target).toBeFocused();
  });

  test('Ejecutar stays in the row at 1209 px; what does not fit folds into «N más»', async ({
    live,
    page,
  }) => {
    await page.setViewportSize({ width: 1209, height: 900 });
    await openLive(live);
    const execute = page.getByTestId('live-tab-execute');
    await expect(execute).toBeVisible();
    await expect(execute).toBeInViewport({ ratio: 1 });
    await expect(page.getByTestId('live-tab-now')).toBeInViewport({ ratio: 1 });
    // Owner pick (a), mockup-parity: Ejecutar always in the row, the rest into «N más».
    const more = page.getByTestId('live-tabs-more');
    await expect(more).toBeVisible();
    await expect(more).toHaveText(/\d+ más/);

    // A project tab opened from «N más» takes a place in the row; Ejecutar keeps its own.
    await more.click();
    await page.getByRole('menuitem', { name: PROJECT_TABS[2] }).click();
    await expect(page.getByTestId('live-tab').filter({ hasText: PROJECT_TABS[2] })).toBeVisible();
    await expect(execute).toBeInViewport({ ratio: 1 });
  });
});

test.describe('tab row and tab index on a phone', () => {
  test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });

  test('the picker opens every tab and its parts; a part takes the page to it', async ({
    live,
    page,
  }) => {
    await openLive(live);
    const picker = page.getByTestId('live-tabs-picker');
    await expect(picker).toBeVisible();
    await expect(picker).toContainText('Ahora');
    await picker.tap();

    const chips = page.getByTestId('live-tabs-picker-item');
    for (const name of ['Ahora', ...STARTERS, 'Ejecutar']) {
      await expect(chips.filter({ hasText: name })).toBeVisible();
    }
    for (const chip of await chips.all()) {
      const box = await chip.boundingBox();
      expect(box?.height ?? 0).toBeGreaterThanOrEqual(44);
    }

    await chips.filter({ hasText: 'Canales pagos' }).click();
    await expect(chips.filter({ hasText: 'Canales pagos' })).toHaveAttribute(
      'aria-current',
      'page',
    );
    const rows = page.getByTestId('live-tab-index-row');
    await expect(rows.first()).toBeVisible();
    const last = rows.last();
    const key = (await last.getAttribute('data-row')) ?? '';
    expect(key).toMatch(/^module:/);
    await last.click();
    await expect(page.getByTestId('live-tabs-picker-menu')).toHaveCount(0);
    await expect(cellOf(page, key)).toBeInViewport();
    await expect(picker).toContainText('Canales pagos');
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth,
    );
    expect(overflow).toBeLessThanOrEqual(0);
  });

  test('a tap on the picker reaches it: the tools wrap to their own row, none covers it', async ({
    live,
    page,
  }) => {
    // At 390 px the tools («Live | Canvas», the ring, the call, "…") used to run over the picker.
    await openLive(live);
    const picker = page.getByTestId('live-tabs-picker');
    await expect(picker).toBeVisible();
    const tools = page.getByTestId('live-header-tools');
    await expect(tools.getByRole('button', { name: 'Canvas' })).toBeVisible();
    await expect(page.getByTestId('live-topbar-tools-row')).toContainText('Canvas');

    const reached = await picker.evaluate((button) => {
      const box = button.getBoundingClientRect();
      const hit = document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2);
      return !!hit && button.contains(hit);
    });
    expect(reached, 'the centre of the picker is the picker').toBe(true);
    const pickerBox = await picker.boundingBox();
    const toolsBox = await tools.boundingBox();
    expect(toolsBox?.y ?? 0, 'the tools sit under the picker').toBeGreaterThanOrEqual(
      (pickerBox?.y ?? 0) + (pickerBox?.height ?? 0),
    );
    for (const button of await tools.getByRole('button').all()) {
      if (!(await button.isVisible())) continue;
      await expect(button).toBeInViewport({ ratio: 1 });
    }

    await picker.tap();
    await expect(page.getByTestId('live-tabs-picker-item').first()).toBeVisible();
  });
});
