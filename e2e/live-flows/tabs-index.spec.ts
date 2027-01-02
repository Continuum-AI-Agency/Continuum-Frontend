import type { Locator, Page } from '@playwright/test';
import { expect, type LiveFlow, test } from './fixtures';
import { CLAUDE_BOARD_NAME, e2eCanvasId, PROJECT_TABS } from './mock/scenarios';

// The Live tab row and each tab's index (tab-index-build, owner pick A 12-28; navigation v2,
// 2027-01-01): the row holds Ahora and the tabs people made, and pressing Ahora opens its index.
// The starter boards and Ejecutar open from the left menu's sections, whose «Live» row folds the
// board's parts; a part takes the page to it. Project tabs that do not fit fold into «N más» while
// Ahora stays. On a phone Ahora stays fixed, the other tabs scroll beside it, and «+N» opens the
// sheet with every tab and the open tab's parts.

const SECTIONS = [
  ['paid', 'Canales pagos'],
  ['organic', 'Orgánico'],
  ['creative', 'Creativos'],
] as const;

async function openLive(live: LiveFlow) {
  await live.open('both');
}

const index = (page: Page) => page.getByTestId('live-tab-index');
const selectedTabs = (page: Page) =>
  page.locator('[data-testid="live-tabs"] [role="tab"][aria-selected="true"]');

/**
 * Opens a left-menu section (the rail's menu when the menu is closed, the accordion when open)
 * and returns its «Live» row.
 */
async function sectionBoard(page: Page, section: string) {
  const rail = page.getByTestId(`nav-group-${section}`);
  if (await rail.isVisible()) {
    await rail.click();
  } else {
    const row = page.getByTestId(`nav-accordion-${section}`);
    if ((await row.getAttribute('aria-expanded')) !== 'true') await row.click();
  }
  const board = page.getByTestId(`nav-board-${section}`);
  await expect(board).toBeVisible();
  return board;
}

/** The cell a part points at (`module:<id>`). */
function cellOf(page: Page, partKey: string) {
  const id = partKey.replace(/^module:/, '');
  return page.locator(`[data-testid="live-cell"][data-module-id="${id}"]`);
}

/** The first part whose cell sits wholly below the visible page. */
async function partBelowTheFold(page: Page, parts: Locator) {
  await expect(parts.first()).toBeVisible();
  const height = page.viewportSize()?.height ?? 0;
  for (const part of await parts.all()) {
    const key = (await part.getAttribute('data-part')) ?? '';
    if (!key.startsWith('module:')) continue;
    const box = await cellOf(page, key).boundingBox();
    if (box && box.y > height) return { part, key };
  }
  throw new Error('live-flows: every part of the board is already on screen');
}

test.describe('tab row, tab index and the left menu’s boards', () => {
  test('Ahora opens its index; the starters and Ejecutar open from the left menu', async ({
    live,
    page,
  }) => {
    await openLive(live);

    // Ahora is open: pressing it again opens its index.
    await page.getByTestId('live-tab-now').click();
    await expect(index(page)).toBeVisible();
    await expect(index(page).getByTestId('live-tab-index-header')).toContainText('Ahora');
    await expect(index(page).getByTestId('live-tab-index-row').first()).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(index(page)).toHaveCount(0);

    await expect(page.getByTestId('live-tab-execute')).toHaveCount(0);
    for (const [section, name] of SECTIONS) {
      await expect(page.getByTestId('live-tab').filter({ hasText: name })).toHaveCount(0);
      await (await sectionBoard(page, section)).click();
      await expect(page).toHaveURL(/[?&]canvas=/);
      await expect(selectedTabs(page)).toHaveCount(0);
    }

    await (await sectionBoard(page, 'execute')).click();
    await expect(page.getByTestId('execute-view')).toBeVisible();
    await expect(selectedTabs(page)).toHaveCount(0);
  });

  test('a part in the left menu takes the page to it', async ({ live, page }) => {
    // A short window, so the board's last parts start below it.
    await page.setViewportSize({ width: 1440, height: 600 });
    await openLive(live);
    await (await sectionBoard(page, 'paid')).click();
    await expect(page).toHaveURL(/[?&]canvas=/);

    await sectionBoard(page, 'paid');
    await page.getByTestId('nav-board-fold-paid').click();
    const parts = page.getByTestId('nav-board-parts-paid').getByTestId('nav-board-part');
    const { part, key } = await partBelowTheFold(page, parts);
    const target = cellOf(page, key);
    await expect(target).not.toBeInViewport();

    await part.click();
    await expect(target).toBeInViewport();
    await expect(target).toBeFocused();
  });

  test('at 1209 px Ahora stays in the row; what does not fit folds into «N más»', async ({
    live,
    page,
  }) => {
    await page.setViewportSize({ width: 1209, height: 900 });
    await openLive(live);
    await expect(page.getByTestId('live-tab-now')).toBeInViewport({ ratio: 1 });
    const more = page.getByTestId('live-tabs-more');
    if ((await more.count()) === 0) {
      // Every project tab fits: nothing to fold at this width.
      for (const name of PROJECT_TABS) {
        await expect(page.getByTestId('live-tab').filter({ hasText: name })).toBeVisible();
      }
      return;
    }
    await expect(more).toHaveText(/\d+ más/);
    const folded = await more.textContent();
    const name = PROJECT_TABS.find((tab) => !folded?.includes(tab)) ?? PROJECT_TABS[2];
    await more.click();
    const item = page.getByRole('menuitem', { name: PROJECT_TABS[2] });
    if ((await item.count()) > 0) {
      await item.click();
      await expect(page.getByTestId('live-tab').filter({ hasText: PROJECT_TABS[2] })).toBeVisible();
    } else {
      await page.keyboard.press('Escape');
      await expect(page.getByTestId('live-tab').filter({ hasText: name })).toBeVisible();
    }
    await expect(page.getByTestId('live-tab-now')).toBeInViewport({ ratio: 1 });
  });
});

test.describe('tab row and tab index on a phone', () => {
  test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });

  test('Ahora stays fixed, the project tabs scroll beside it, «+N» opens the sheet', async ({
    live,
    page,
  }) => {
    await openLive(live);
    const now = page.getByTestId('live-tab-now');
    await expect(now).toBeVisible();
    await expect(now).toHaveAttribute('aria-selected', 'true');
    const strip = page.getByTestId('live-tabs-strip');
    await expect(strip).toBeVisible();
    const more = page.getByTestId('live-tabs-picker');
    await expect(more).toHaveText(/^\+\d+$/);
    await more.click();

    const chips = page.getByTestId('live-tabs-picker-item');
    for (const name of ['Ahora', ...PROJECT_TABS]) {
      await expect(chips.filter({ hasText: name })).toBeVisible();
    }
    for (const chip of await chips.all()) {
      const box = await chip.boundingBox();
      expect(box?.height ?? 0).toBeGreaterThanOrEqual(44);
    }

    const rows = page.getByTestId('live-tab-index-row');
    await expect(rows.first()).toBeVisible();
    const last = rows.last();
    const key = (await last.getAttribute('data-row')) ?? '';
    await last.click();
    await expect(page.getByTestId('live-tabs-picker-menu')).toHaveCount(0);
    if (key.startsWith('module:')) await expect(cellOf(page, key)).toBeInViewport();
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth,
    );
    expect(overflow).toBeLessThanOrEqual(0);
  });

  test('a tap on «+N» reaches it: the header tools do not cover it', async ({ live, page }) => {
    await openLive(live);
    const more = page.getByTestId('live-tabs-picker');
    await expect(more).toBeVisible();
    const reached = await more.evaluate((button) => {
      const box = button.getBoundingClientRect();
      const hit = document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2);
      return !!hit && button.contains(hit);
    });
    expect(reached).toBe(true);
    const tools = page.getByTestId('live-header-tools');
    const moreBox = await more.boundingBox();
    const toolsBox = await tools.boundingBox();
    expect((toolsBox?.x ?? 0) >= (moreBox?.x ?? 0) + (moreBox?.width ?? 0)).toBe(true);
  });

  // Mockups 04/09/11: ☰ opens the drawer; the bell leaves the bar and «…» carries it.
  test('the bar holds ☰ and no bell; «…» › Notificaciones opens the bell’s panel', async ({
    live,
    page,
  }) => {
    await openLive(live);
    const trigger = page.locator('[data-sidebar="trigger"]');
    await expect(trigger).toBeVisible();
    await expect(trigger.locator('.icon-menu')).toHaveCount(1);
    await expect(page.getByTestId('notifications-trigger')).toBeHidden();
    await page.getByTestId('live-header-menu').click();
    await page.getByTestId('live-menu-notifications').click();
    const panel = page
      .locator('[data-slot="popover-content"]')
      .filter({ hasText: 'Notificaciones' });
    await expect(panel).toBeVisible();
    const box = await panel.boundingBox();
    expect(box?.y ?? 0).toBeGreaterThan(40);
    expect((box?.x ?? 0) + (box?.width ?? 0)).toBeLessThanOrEqual(390);
  });
});

test.describe('a board Claude opened', () => {
  test('shows as new in the row, and the notice’s «Abrir» opens it', async ({ live, page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await live.open('claude-board');
    const fresh = page.locator('[data-testid="live-tab"][data-fresh="true"]');
    await expect(fresh).toHaveText(CLAUDE_BOARD_NAME);
    await expect(fresh.getByTestId('live-tab-fresh')).toBeVisible();
    await expect(page.getByText(`Claude abrió un tablero: «${CLAUDE_BOARD_NAME}»`)).toBeVisible();
    await page.getByRole('button', { name: 'Abrir', exact: true }).click();
    await expect(page).toHaveURL(new RegExp(`canvas=${e2eCanvasId(8, 7)}`));
    await expect(page.getByTestId('live-tab-fresh')).toHaveCount(0);
  });
});

test.describe('the bell on a wide screen', () => {
  test('stays in the bar, and «…» has no Notificaciones row', async ({ live, page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await openLive(live);
    await expect(page.getByTestId('notifications-trigger')).toBeVisible();
    await page.getByTestId('live-header-menu').click();
    await expect(page.getByTestId('live-header-menu-panel')).toBeVisible();
    await expect(page.getByTestId('live-menu-notifications')).toHaveCount(0);
  });
});
