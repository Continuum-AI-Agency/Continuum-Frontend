import type { Page } from '@playwright/test';
import { expect, type LiveFlow, test } from './fixtures';
import { ExecuteBackend } from './support/execute';

// Ejecutar (owner decisions 12-16 and 12-30: one approval system, any member approves, the client
// may approve, undo stays): a plan waiting for approval is approved and run from its sheet, the
// client's task shows who owes it and the message to send them, and a done change is undone from
// its card. The views are the Ejecutar fixtures; the Backend keeps their state for the test.

const PLAN = 'Subir el presupuesto de prospección a $500 por día';
const CLIENT_TASK = 'Aprobar el copy y el creativo de enero';
const DONE = 'Mover presupuesto de alcance a prospección';

async function openEjecutar(live: LiveFlow, page: Page) {
  const scenario = await live.signIn('both');
  const backend = new ExecuteBackend(live, scenario.executions);
  await page.goto('/dashboard');
  await expect(page.getByTestId('live-tabs-bar').first()).toBeVisible({ timeout: 90_000 });
  // Navigation v2: Ejecutar opens from the left menu's section, through its «Live» row.
  const rail = page.getByTestId('nav-group-execute');
  if (await rail.isVisible()) await rail.click();
  else await page.getByTestId('nav-accordion-execute').click();
  await page.getByTestId('nav-board-execute').click();
  await expect(page.getByTestId('execute-view')).toBeVisible();
  await page.keyboard.press('Escape');
  return { backend, scenario };
}

const card = (page: Page, title: string) =>
  page.getByTestId('execute-card').filter({ has: page.getByText(title, { exact: true }) });

test.describe('Ejecutar', () => {
  test('a plan to approve, approved and run from its sheet', async ({ live, page }) => {
    const { backend } = await openEjecutar(live, page);
    const plan = card(page, PLAN);
    await expect(plan).toHaveAttribute('data-status', 'pending_approval');
    await expect(plan.getByTestId('execute-card-needs-ok')).toHaveText('Falta aprobación');

    await plan.click();
    const sheet = page.getByTestId('execute-sheet');
    await expect(sheet).toContainText(PLAN);
    await sheet.getByTestId('execute-sheet-approve-run').click();

    await expect.poll(() => backend.approvals.length).toBe(1);
    expect(backend.approvals[0]?.body).toEqual(expect.objectContaining({ execute: true }));
    await expect(card(page, PLAN)).toHaveAttribute('data-status', 'done');
    await expect(card(page, PLAN).getByTestId('execute-card-needs-ok')).toHaveCount(0);
  });

  test('a task for the client: who owes it, and the message to send', async ({ live, page }) => {
    await openEjecutar(live, page);
    const task = page.getByTestId('execute-task').filter({ hasText: CLIENT_TASK });
    await expect(task).toHaveAttribute('data-side', 'client');
    await expect(task).toContainText('Lucía M.');

    const blocker = page.getByTestId('execute-blocker').filter({ hasText: CLIENT_TASK });
    await expect(blocker).toContainText('Lucía M.');
    await blocker.getByTestId('execute-ask-client').click();
    const message = blocker.getByTestId('execute-ask-message');
    await expect(message).toContainText('Para Lucía M.');
    await expect(message.getByTestId('execute-ask-text')).toContainText(
      'ya está listo el reel de enero',
    );
  });

  test('undo: a done change goes back from its card', async ({ live, page }) => {
    const { backend } = await openEjecutar(live, page);
    const done = card(page, DONE);
    await expect(done).toHaveAttribute('data-status', 'done');
    await done.getByTestId('execute-card-undo').click();
    await expect.poll(() => backend.undos.length).toBe(1);
    await expect(card(page, DONE)).toHaveAttribute('data-status', 'undone');
    await expect(card(page, DONE)).toContainText('Deshecho');
    await expect(card(page, DONE).getByTestId('execute-card-undo')).toHaveCount(0);
  });
});
