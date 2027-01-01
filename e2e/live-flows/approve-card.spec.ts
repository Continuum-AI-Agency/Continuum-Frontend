import type { Page } from '@playwright/test';
import { expect, type LiveFlow, test } from './fixtures';
import { planAnswer } from './support/chat';
import {
  appliedOf,
  budgetPlan,
  ExecuteBackend,
  Gate,
  runningOf,
  unconfirmedOf,
  undoneOf,
  writtenOf,
} from './support/execute';

// The approve card in the Live chat (approve-card, 2026-12-28; owner rule «approve → apply +
// reread»): Jaina proposes a change, the card waits for approval, «Aplicar en Meta» shows the three
// steps while it works, it says «Aplicado» only once the change was read back on Meta, and
// «Deshacer» brings the old value back. The Backend is the mock; the card, the chat and the page
// are the real ones.

const PLAN_ID = '00000000-0000-4000-8000-0000000ea001';
const ASK = '¿Subimos el presupuesto de prospección?';
const ANSWER = 'Sí: la campaña de prospección trae el mejor costo por resultado de la cuenta.';

async function askForPlan(live: LiveFlow, page: Page, phone = false) {
  const scenario = await live.signIn('both');
  const plan = budgetPlan(PLAN_ID, scenario.brand.id);
  const backend = new ExecuteBackend(live, {}, [plan]);
  live.answer({
    method: 'POST',
    path: '/api/jaina/chat/stream',
    answer: () => planAnswer(plan, ANSWER),
  });
  await page.goto('/dashboard');
  await expect(page.getByTestId('live-tabs-bar').first()).toBeVisible({ timeout: 90_000 });
  if (phone) {
    const send = page.getByTestId('live-mobile-peek-send');
    await page.getByTestId('live-mobile-peek-input').fill(ASK);
    await expect(send, 'the chat takes the question').toBeEnabled();
    await send.click();
  } else {
    await page.getByTestId('live-chat-toggle').click();
    const send = page.getByTestId('live-chat-form').locator('button[type="submit"]');
    await page.getByTestId('live-chat-input').fill(ASK);
    await expect(send, 'the chat takes the question').toBeEnabled();
    await send.click();
  }
  const card = page.getByTestId('execution-plan-card');
  await expect(card).toBeVisible();
  return { backend, card, plan };
}

const phases = (page: Page) =>
  page
    .getByTestId('execution-plan-applying')
    .locator('li')
    .evaluateAll((items) => items.map((item) => item.getAttribute('data-phase')));

test.describe('approve card in the chat', () => {
  test('to approve: the change, where it lands, and one button to apply it', async ({
    live,
    page,
  }) => {
    const { card } = await askForPlan(live, page);
    await expect(page.getByTestId('live-chat')).toContainText(ANSWER);
    await expect(card).toHaveAttribute('data-card-state', 'to_approve');
    await expect(card.getByTestId('execution-plan-state')).toHaveText('Por aprobar');
    await expect(card.getByTestId('execution-plan-diff-row')).toContainText('$400 MXN');
    await expect(card.getByTestId('execution-plan-diff-row')).toContainText('$500 MXN');
    await expect(card.getByTestId('execution-plan-reversible')).toHaveText('Se puede deshacer');
    await expect(card.getByTestId('execution-plan-credits')).toContainText('1,200');
    await expect(card.getByTestId('execution-plan-approve-run')).toHaveText('Aplicar en Meta');
    await expect(card).not.toContainText('Aplicado');
    await expect(card.getByTestId('execution-plan-confirmed')).toHaveCount(0);
  });

  test('applying shows the three steps, and «Aplicado» lands only after Meta is read back', async ({
    live,
    page,
  }) => {
    const { backend, card } = await askForPlan(live, page);
    backend.approveGate = new Gate();
    backend.onApprove = (current) => runningOf(current);

    await card.getByTestId('execution-plan-approve-run').click();
    // Step 1: the write is on its way (the POST is held).
    await expect(card).toHaveAttribute('data-card-state', 'applying');
    await expect(card.getByTestId('execution-plan-state')).toHaveText('Aplicando…');
    await expect.poll(() => phases(page)).toEqual(['done', 'now', 'next']);
    await expect(card.getByTestId('execution-plan-applying')).toContainText('Meta');
    await expect(card).not.toContainText('Aplicado');
    expect(backend.approvals).toEqual([
      { id: PLAN_ID, body: expect.objectContaining({ execute: true }) },
    ]);

    // Step 2: Meta took the write; the card reads it back (the read the card polls).
    backend.onRead = (current) => writtenOf(current);
    backend.approveGate.open();
    await expect.poll(() => phases(page)).toEqual(['done', 'done', 'now']);
    await expect(card).toHaveAttribute('data-card-state', 'applying');
    await expect(card).not.toContainText('Aplicado');
    await expect(card.getByTestId('execution-plan-confirmed')).toHaveCount(0);

    // Step 3: the read-back confirms the value: only now «Aplicado en Meta».
    backend.onRead = (current) => appliedOf(current);
    await page.clock.fastForward(11_000);
    await expect(card).toHaveAttribute('data-card-state', 'applied', { timeout: 30_000 });
    await expect(card.getByTestId('execution-plan-state')).toHaveText('Aplicado en Meta');
    await expect(card.getByTestId('execution-plan-confirmed')).toContainText(
      'Confirmado al releer Meta',
    );
    await expect(card.getByTestId('execution-plan-applying')).toHaveCount(0);
  });

  test('«Aplicado» never shows without the re-read: the read-back never came', async ({
    live,
    page,
  }) => {
    // Meta took the write but nothing read it back: «sin confirmar», never «Aplicado» (QE-02).
    const { backend, card } = await askForPlan(live, page);
    backend.onApprove = (current) => unconfirmedOf(current, null);
    await card.getByTestId('execution-plan-approve-run').click();
    await expect(card).toHaveAttribute('data-card-state', 'sent_unconfirmed');
    await expect(card.getByTestId('execution-plan-unconfirmed')).toContainText(
      'Meta recibió el cambio, pero al releerlo no se pudo confirmar',
    );
    await expect(card).not.toContainText('Aplicado');
    await expect(card.getByTestId('execution-plan-confirmed')).toHaveCount(0);
  });

  test('«Aplicado» never shows without the re-read: the read-back found another value', async ({
    live,
    page,
  }) => {
    const { backend, card } = await askForPlan(live, page);
    backend.onApprove = (current) => unconfirmedOf(current, false);
    await card.getByTestId('execution-plan-approve-run').click();
    await expect(card).toHaveAttribute('data-card-state', 'not_applied');
    await expect(card.getByTestId('execution-plan-state')).toHaveText('No se aplicó');
    await expect(card).not.toContainText('Aplicado');
    await expect(card.getByTestId('execution-plan-confirmed')).toHaveCount(0);
  });

  test('undone: «Deshacer» brings the old budget back', async ({ live, page }) => {
    const { backend, card } = await askForPlan(live, page);
    await card.getByTestId('execution-plan-approve-run').click();
    await expect(card).toHaveAttribute('data-card-state', 'applied');
    await card.getByTestId('execution-plan-undo').click();
    await expect(card).toHaveAttribute('data-card-state', 'undone');
    await expect(card.getByTestId('execution-plan-state')).toHaveText('Deshecho');
    await expect(card.getByTestId('execution-plan-undone')).toContainText('$400 MXN');
    await expect(card.getByTestId('execution-plan-undo')).toHaveCount(0);
    expect(backend.undos).toEqual([PLAN_ID]);
  });

  test('«Deshecho» needs the re-read too: an undo nothing read back is «sin confirmar»', async ({
    live,
    page,
  }) => {
    const { backend, card } = await askForPlan(live, page);
    backend.onUndo = (current) => undoneOf(current, false);
    await card.getByTestId('execution-plan-approve-run').click();
    await expect(card).toHaveAttribute('data-card-state', 'applied');
    await card.getByTestId('execution-plan-undo').click();
    await expect(card).toHaveAttribute('data-card-state', 'undo_unconfirmed');
    await expect(card.getByTestId('execution-plan-undo-unconfirmed')).toContainText(
      'al releerlo no se pudo confirmar',
    );
    await expect(card.getByTestId('execution-plan-state')).not.toHaveText('Deshecho');
    await expect(card.getByTestId('execution-plan-undone')).toHaveCount(0);
  });
});

test.describe('the chat takes a question', () => {
  // Typed while the page is still revealing its parts. Each reveal used to start a view transition,
  // and React drops every event until the browser runs it: the text showed, React kept "" and
  // «Enviar» stayed off until one more key (NavigationTransition.tsx).
  test('typed as soon as the chat opens, «Enviar» turns on', async ({ live, page }) => {
    await live.open('both');
    await page.getByTestId('live-chat-toggle').click();
    await page.getByTestId('live-chat-input').fill(ASK);
    const send = page.getByTestId('live-chat-form').locator('button[type="submit"]');
    await expect(send).toBeEnabled({ timeout: 3_000 });
  });

  test.describe('on a phone', () => {
    test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });

    test('typed in the bar at the foot as the page opens, «Enviar» turns on', async ({
      live,
      page,
    }) => {
      await live.open('both');
      await page.getByTestId('live-mobile-peek-input').fill(ASK);
      await expect(page.getByTestId('live-mobile-peek-send')).toBeEnabled({ timeout: 3_000 });
    });
  });
});

test.describe('approve card on a phone', () => {
  test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });

  test('to approve, applied after the re-read, then undone', async ({ live, page }) => {
    const { backend, card } = await askForPlan(live, page, true);
    await expect(card).toHaveAttribute('data-card-state', 'to_approve');
    const box = await card.boundingBox();
    expect(box?.width ?? 0).toBeLessThanOrEqual(390);

    backend.approveGate = new Gate();
    await card.getByTestId('execution-plan-approve-run').click();
    await expect.poll(() => phases(page)).toEqual(['done', 'now', 'next']);
    await expect(card).not.toContainText('Aplicado');
    backend.approveGate.open();
    await expect(card).toHaveAttribute('data-card-state', 'applied');
    await expect(card.getByTestId('execution-plan-confirmed')).toContainText(
      'Confirmado al releer Meta',
    );

    await card.getByTestId('execution-plan-undo').click();
    await expect(card).toHaveAttribute('data-card-state', 'undone');
    await expect(card.getByTestId('execution-plan-undone')).toContainText('$400 MXN');
  });
});
