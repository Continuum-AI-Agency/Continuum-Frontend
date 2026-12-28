// organic:v2:workspace:e2e:bench — the Organic V2 workspace journey, in Spanish, in Google Chrome,
// against the local stack, this checkout's Frontend and the bench's own fenced Backend.
//
// One synthetic owner and brand per run (plan.ts), logged in through the real form; every move
// after the login page is made through the UI. The proposal is filed through the real
// proposeCreative as that user (the agent's tool call; the model hop is not exercised), generation
// pixels come from the run queue's injected generator, and nothing leaves this machine: the
// browser and the Backend both refuse every non-loopback host and the run fails if anything tried.
// State is graded from the tables the app reads. Runbook, fences and the SKIP list:
// docs/organic-v2-browser-validation.md.

import { createServer, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import path from 'node:path';
import {
  type Browser,
  type BrowserContext,
  expect,
  type Locator,
  type Page,
  test,
} from '@playwright/test';
import type { SupabaseClient } from '@supabase/supabase-js';
import { createBenchRecorder } from './support/benchRecorder';
import { Diagnostics } from './support/organicV2/diagnostics';
import { localStackStatus } from './support/organicV2/env';
import {
  countPublishAttempts,
  countRunRequests,
  type DraftRow,
  placedDrafts,
  readDrafts,
  readProposal,
  type Seeded,
  seedRun,
  serviceClient,
} from './support/organicV2/fixture';
import {
  BASE_NODE_COUNT,
  BE_URL,
  BENCH,
  BRAND_TIME_ZONE,
  bogotaDayId,
  loadCatalog,
  nextBogotaWeek,
  type PlannedSlot,
  ROOM_NODE_COUNT,
  type RunIdentity,
  requireRunDir,
  runIdentity,
  slotPlan,
  TAP_URL,
} from './support/organicV2/plan';
import { accessTokenOf } from './support/publishTargetsBench';

const RUN_DIR = requireRunDir(process.env);
const RUN_ID = process.env.OV2_RUN_ID ?? '';
const WORKSPACE_ROUTE = '/api/organic/agent/workspace';
const WORKSPACE_URL = new RegExp(`${WORKSPACE_ROUTE.replaceAll('/', '\\/')}(?:[?]comparison=1)?$`);
const catalog = loadCatalog(path.join(__dirname, '../messages'));
const es = catalog.es;

const notes: string[] = [];
const rec = createBenchRecorder(BENCH, notes);
const diag = new Diagnostics(RUN_DIR);
const STEPS = [
  'login: Spanish, light theme, real form',
  'entry: Organic through the sidebar, three panes, bench room',
  'proposal: filed as the user, reviewed in Spanish after recovery',
  'resize and stage switch keep the split, camera and nodes',
  'pop-out and return keep the lease and the graph',
  'generation: one approval, 21 generations, no drafts yet',
  'canvas: 50 nodes, selection, zoom and fit',
  'placement: dropped acknowledgement, retry, exactly 21 drafts',
  'approval isolation: stale and foreign decisions refused, nothing delivered',
  'calendar: Bogotá week, accounts, existing draft, hover',
  'video editor opens in Spanish with local media',
  'session recovery after reload',
  'chat: the message shows before the canvas saves, waits, answers, and a failed save gives it back',
];
const CHAT_URL = /\/api\/organic\/agent\/chat(?:\?|$)/;

let db: SupabaseClient;
let identity: RunIdentity;
let seeded: Seeded;
let week: { start: string; days: string[] };
let slots: PlannedSlot[];
let context: BrowserContext;
let page: Page;
let roomId = '';
let sessionId = '';
let proposalId = '';
let placedRevision = 0;
let droppedPlaceBody = '';
const decideBodies: { action: string; revision: number }[] = [];

type TapCalls = {
  generated: { nodeId: string }[];
  refused: { host: string }[];
  proposals: { ok: boolean }[];
};

async function tap<T>(pathname: string, body?: unknown): Promise<T> {
  const response = await fetch(`${TAP_URL}${pathname}`, {
    method: body === undefined ? 'GET' : 'POST',
    headers: { 'content-type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const json = (await response.json()) as T & { error?: string };
  if (!response.ok) throw new Error(`tap ${pathname} ${response.status}: ${json.error ?? ''}`);
  return json;
}

async function bearer(): Promise<string> {
  return accessTokenOf(await context.cookies());
}

/** The Backend workspace route as the user (server side, so the browser log stays the app's own). */
async function workspaceCall(body: unknown): Promise<{ status: number; json: unknown }> {
  const response = await fetch(`${BE_URL}${WORKSPACE_ROUTE}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${await bearer()}` },
    body: JSON.stringify(body),
  });
  return { status: response.status, json: await response.json().catch(() => null) };
}

const panes = (p: Page) =>
  p.locator(`fieldset[aria-label="${es('organic.studioShell.panesLabel')}"]`);
const paneToggle = (p: Page, key: 'paneChat' | 'paneCanvas' | 'panePlanner') =>
  panes(p).getByRole('button', { name: es(`organic.studioShell.${key}`), exact: true });
const canvasPane = (p: Page) => p.locator('section[data-studio-pane="canvas"]');
const plannerPane = (p: Page) => p.locator('section[data-studio-pane="planner"]');
const chatPane = (p: Page) => p.locator('section[data-studio-pane="chat"]');
const nodes = (scope: Locator) => scope.locator('.react-flow__node');
const node = (scope: Locator, id: string) => scope.locator(`.react-flow__node[data-id="${id}"]`);
const proposalCard = (p: Page) => p.locator('[data-slot="creative-proposal"]');

async function expectChatControlsToFit(page: Page) {
  const form = chatPane(page).locator('form:has([data-slot="input-group-control"])');
  const toolbar = form.locator('[data-slot="input-group-addon"]');
  await expect(toolbar.locator('button[type="submit"]')).toBeInViewport({ ratio: 1 });
  await expect
    .poll(() =>
      toolbar.evaluate((composer) => {
        const pane = composer.closest('[data-studio-pane="chat"]')!.getBoundingClientRect();
        return Array.from(composer.querySelectorAll('button'))
          .filter((button) => {
            const box = button.getBoundingClientRect();
            return (
              !box.width ||
              button.scrollWidth > button.clientWidth + 1 ||
              box.left < pane.left - 1 ||
              box.right > pane.right + 1 ||
              box.bottom > pane.bottom + 1 ||
              box.top < pane.top - 1
            );
          })
          .map((button) => button.getAttribute('aria-label') ?? button.textContent);
      }),
    )
    .toEqual([]);
}

async function viewportScale(scope: Locator): Promise<number> {
  return scope
    .locator('.react-flow__viewport')
    .first()
    .evaluate((el) => new DOMMatrixReadOnly(getComputedStyle(el).transform).a);
}

async function viewportTransform(scope: Locator): Promise<string> {
  return scope
    .locator('.react-flow__viewport')
    .first()
    .evaluate((el) => getComputedStyle(el).transform);
}

/** The readiness every step waits on: Spanish document, no route skeleton, the canvas written. */
async function ready(p: Page, expectedNodes?: number): Promise<void> {
  await expect(p.locator('html')).toHaveAttribute('lang', 'es');
  await expect(p.locator('[data-testid="organic-content-skeleton"]')).toHaveCount(0);
  await p.evaluate(() => document.fonts.ready.then(() => undefined));
  if (expectedNodes !== undefined) {
    await expect(canvasPane(p).locator('[data-canvas-lease="writer"]')).toBeVisible();
    await expect(nodes(canvasPane(p))).toHaveCount(expectedNodes, { timeout: 90_000 });
  }
}

function studioParams(p: Page): { roomId: string | null; sessionId: string | null } {
  const url = new URL(p.url());
  return { roomId: url.searchParams.get('roomId'), sessionId: url.searchParams.get('sessionId') };
}

/** Runs a graded step; a failure also fails the Playwright test so later serial steps skip. */
async function step(name: string, body: () => Promise<void>): Promise<void> {
  // Assert diagnostics once after the journey so a warning doesn't mask later workflow failures.
  await rec.step(name, body);
}

test.describe
  .serial(BENCH, () => {
    test.beforeAll(async ({ browser }: { browser: Browser }) => {
      if (!RUN_ID) throw new Error(`[${BENCH}] OV2_RUN_ID is missing; run through the config.`);
      const status = localStackStatus();
      db = serviceClient({
        apiUrl: status.API_URL,
        anonKey: status.ANON_KEY,
        serviceRoleKey: status.SERVICE_ROLE_KEY,
      });
      identity = runIdentity(RUN_ID);
      week = nextBogotaWeek(new Date());
      slots = slotPlan(identity, week);
      seeded = await rec.step('setup: synthetic owner, brand, accounts, existing draft', () =>
        seedRun(db, identity, week),
      );
      notes.push(
        `run ${RUN_ID}; brand time zone ${BRAND_TIME_ZONE}; target week ${week.start}..${week.days[6]}`,
      );
      context = await browser.newContext({
        baseURL: 'http://localhost:3047',
        locale: 'es-CO',
        timezoneId: BRAND_TIME_ZONE,
        colorScheme: 'light',
        viewport: { width: 1440, height: 900 },
        serviceWorkers: 'block',
      });
      await diag.attach(context);
      page = await context.newPage();
      page.on('request', (request) => {
        if (request.method() !== 'POST' || !WORKSPACE_URL.test(request.url())) return;
        try {
          const body = JSON.parse(request.postData() ?? '{}') as {
            operation?: string;
            decision?: { action: string; revision: number };
          };
          if (body.operation === 'decide' && body.decision) decideBodies.push(body.decision);
        } catch {
          // not JSON: the app never sends that, and the diagnostics will show the response
        }
      });
    });

    test.afterAll(async () => {
      let calls: TapCalls | null = null;
      try {
        calls = await tap<TapCalls>('/calls');
      } catch (error) {
        rec.record('backend tap readable', 'FAIL', String(error));
      }
      if (calls) {
        rec.record(
          'no off-box egress from the Backend',
          calls.refused.length === 0 ? 'PASS' : 'FAIL',
          `${calls.refused.length} refused (${[...new Set(calls.refused.map((r) => r.host))].join(', ')})`,
        );
      }
      rec.record(
        'no off-box egress from the browser',
        diag.blockedHosts.length === 0 ? 'PASS' : 'FAIL',
        [...new Set(diag.blockedHosts)].join(', '),
      );
      const failures = diag.failures();
      rec.record(
        'browser diagnostics clean (console errors and warnings, page errors, failed requests, >=400)',
        failures.length === 0 ? 'PASS' : 'FAIL',
        `${failures.length} issue(s)`,
      );
      for (const skipped of [
        'chat model → proposeCreative (model hop; the tool call is driven through the tap)',
        'interrupted streaming and tool-error rendering (need a model turn)',
        'real image generation pixels (generator injected at the run queue seam)',
        'schedule and publish delivery, provider receipts (never clicked; fenced)',
        'video export and render (owned by prove-video)',
        'invalid-wire drag feedback (no deterministic selector; covered by connection unit tests)',
        'production build (default run is next dev; see the runbook)',
        'updating 21 existing drafts by ID (covered by the local room bench)',
      ]) {
        rec.record(skipped, 'SKIP', 'not exercised by this bench');
      }
      diag.writeReport({
        bench: BENCH,
        runId: RUN_ID,
        week,
        roomId,
        proposalId,
        decideRequests: decideBodies,
        backend: calls
          ? {
              generated: calls.generated.length,
              refusedHosts: [...new Set(calls.refused.map((r) => r.host))],
              proposals: calls.proposals.length,
            }
          : null,
      });
      await context?.close();
      rec.print();
      expect(failures, 'unexpected browser errors, warnings or network failures').toEqual([]);
      expect(diag.blockedHosts).toEqual([]);
      expect(calls?.refused).toEqual([]);
    });

    test(STEPS[0] ?? '', async () => {
      await step(STEPS[0] ?? '', async () => {
        await page.goto('/organic');
        await expect(page.locator('html')).toHaveAttribute('lang', 'es');
        await expect(page.locator('html')).not.toHaveClass(/(^|\s)dark(\s|$)/);
        // A press before the cold dev page hydrates is lost, so press until the field opens.
        await expect(async () => {
          if ((await page.locator('#password').count()) === 0)
            await page
              .getByRole('button', { name: es('auth.m_b04e3410b5'), exact: true })
              .click({ timeout: 5_000 });
          await expect(page.locator('#password')).toBeVisible({ timeout: 5_000 });
        }).toPass({ timeout: 180_000 });
        await page.locator('#email').fill(identity.email);
        await page.locator('#password').fill(seeded.password);
        await page.getByRole('button', { name: es('auth.m_ada2e9e96f'), exact: true }).click();
        // Keep the dev server's first compilation outside the interaction timings.
        await page.waitForURL((url) => url.pathname === '/organic', { waitUntil: 'commit' });
        await expect(page.locator('html')).toHaveAttribute('lang', 'es');
        await expect(page.locator('html')).not.toHaveClass(/(^|\s)dark(\s|$)/);
      });
    });

    test(STEPS[1] ?? '', async () => {
      await step(STEPS[1] ?? '', async () => {
        const room = await tap<{ roomId: string; nodeIds: string[] }>('/seed', {
          token: await bearer(),
          brandId: identity.brandId,
          roomName: identity.roomName,
        });
        roomId = room.roomId;
        expect(room.nodeIds).toHaveLength(BASE_NODE_COUNT);

        // The room was created after sign-in. Reopen Organic to read the new room list.
        await page.goto('/organic', { waitUntil: 'domcontentloaded' });
        await expect(panes(page)).toBeVisible({ timeout: 120_000 });
        await diag.capture(page.locator('body'), 'workspace-entry');
        if ((await paneToggle(page, 'paneChat').getAttribute('aria-pressed')) !== 'true') {
          await paneToggle(page, 'paneChat').click();
        }
        if ((await paneToggle(page, 'paneCanvas').getAttribute('aria-pressed')) !== 'true') {
          await paneToggle(page, 'paneCanvas').click();
        }
        // Bring the bench room forward through its tab when the canvas opened another one.
        const tabs = canvasPane(page).locator('[data-testid="canvas-rooms-tabs"]');
        await expect(tabs).toBeVisible({ timeout: 120_000 });
        await tabs.getByText(identity.roomName, { exact: true }).click();
        await expect.poll(() => studioParams(page).roomId, { timeout: 60_000 }).toBe(roomId);
        await ready(page, BASE_NODE_COUNT);

        for (const key of ['paneChat', 'paneCanvas', 'panePlanner'] as const) {
          await expect(paneToggle(page, key)).toBeVisible();
          const english = catalog.en(`organic.studioShell.${key}`);
          if (english !== es(`organic.studioShell.${key}`)) {
            await expect(panes(page).getByText(english, { exact: true })).toHaveCount(0);
          }
        }
        await expect.poll(() => studioParams(page).sessionId, { timeout: 60_000 }).not.toBeNull();
        sessionId = studioParams(page).sessionId ?? '';
        await page.hover(`.react-flow__node[data-id="img_producto"]`);
        await diag.capture(node(canvasPane(page), 'img_producto'), 'canvas-node-hover');
        await diag.capture(panes(page), 'pane-toggles-es');
      });
    });

    // Runs early, while the session is empty. The turn's frames are scripted (no model hop); the
    // canvas save, the composer and everything that paints the turn are the app's own.
    test(STEPS[12] ?? '', async () => {
      await step(STEPS[12] ?? '', async () => {
        const chat = chatPane(page);
        const editor = chat.locator('form [data-slot="input-group-control"]').first();
        const send = chat.locator('form button[type="submit"]');
        const saved = Promise.withResolvers<void>();
        const started = Promise.withResolvers<void>();
        const answered = Promise.withResolvers<void>();
        let binding: 'hold' | 'fail' | 'pass' = 'hold';
        let bindSeen = false;
        let chatPosts = 0;

        const line = (res: ServerResponse, frame: unknown) =>
          res.write(`${JSON.stringify(frame)}\n`);
        const agent = createServer(async (_req, res) => {
          const runId = `run_${RUN_ID}`;
          res.writeHead(200, { 'content-type': 'application/x-ndjson' });
          line(res, { type: 'agent.run_queued', data: { runId, sessionId, aheadOf: 1 } });
          await started.promise;
          line(res, { type: 'agent.chat_started', seq: 0, data: { runId, sessionId } });
          const call = { toolCallId: 'c1', toolName: 'getBrandIntegrationSummary' };
          line(res, { type: 'tool.call', seq: 1, data: { ...call, args: {} } });
          await answered.promise;
          line(res, {
            type: 'tool.result',
            seq: 2,
            data: { ...call, ok: true, result: { status: 'success' } },
          });
          line(res, {
            type: 'response.output_text.delta',
            seq: 3,
            data: { delta: 'Respuesta del bench.' },
          });
          line(res, { type: 'response.done', seq: 4, data: {} });
          res.end();
        });
        await new Promise<void>((resolve) => agent.listen(0, '127.0.0.1', resolve));
        const port = (agent.address() as AddressInfo).port;

        await page.route(CHAT_URL, async (route) => {
          chatPosts += 1;
          await route.continue({ url: `http://127.0.0.1:${port}/chat` });
        });
        await page.route(WORKSPACE_URL, async (route) => {
          if (
            !(route.request().postData() ?? '').includes('"operation":"bind"') ||
            binding === 'pass'
          )
            return route.fallback();
          bindSeen = true;
          if (binding === 'fail') return route.fulfill({ status: 503, json: { error: 'bench' } });
          await saved.promise;
          return route.fallback();
        });

        try {
          // A new selection makes the next turn save the canvas context first.
          await node(canvasPane(page), 'img_producto').click();
          await editor.click();
          await page.keyboard.type('¿Qué cuentas tengo conectadas?');
          await send.click();
          const mine = chat.getByText('¿Qué cuentas tengo conectadas?', { exact: true });
          await expect.poll(() => bindSeen).toBe(true);
          await expect(mine).toBeVisible({ timeout: 2_000 });
          expect(chatPosts, 'the save is still open, so nothing was sent').toBe(0);
          await diag.capture(chat, 'chat-shown-before-save');

          saved.resolve();
          await expect(chat.getByText('En espera: 1 mensaje por delante…')).toBeVisible();
          started.resolve();
          await expect(
            chat.getByText(es('organic.tool_getBrandIntegrationSummary')).first(),
          ).toBeVisible();
          await expect(chat.getByText('En espera: 1 mensaje por delante…')).toHaveCount(0);
          await diag.capture(chat, 'chat-tool-named');
          answered.resolve();
          await expect(chat.getByText('Respuesta del bench.')).toBeVisible();
          expect(chatPosts).toBe(1);

          binding = 'fail';
          diag.expect(WORKSPACE_URL, 503, 'canvas save refused before a turn');
          const mark = diag.mark();
          bindSeen = false;
          // A different selection, or the canvas context is already saved and nothing can fail.
          await canvasPane(page).locator('.react-flow__controls-fitview').click();
          const pickOther = () =>
            nodes(canvasPane(page)).evaluateAll((all) => {
              for (const el of all) {
                const box = el.getBoundingClientRect();
                const at = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
                const top = document.elementFromPoint(at.x, at.y)?.closest('.react-flow__node');
                if (top === el && el.getAttribute('data-id') !== 'img_producto') return at;
              }
              return null;
            });
          await expect(async () => {
            const at = await pickOther();
            if (!at) throw new Error('no second canvas node is on screen to select');
            await page.mouse.click(at.x, at.y);
            await expect(node(canvasPane(page), 'img_producto')).not.toHaveClass(/selected/, {
              timeout: 2_000,
            });
          }).toPass({ timeout: 30_000 });
          await editor.click();
          await page.keyboard.type('Este texto debe volver');
          await send.click();
          await expect.poll(() => bindSeen).toBe(true);
          await expect(editor).toContainText('Este texto debe volver');
          await expect(chat.getByText('Este texto debe volver', { exact: true })).toHaveCount(1);
          expect(chatPosts, 'a refused save sends nothing').toBe(1);
          await diag.capture(chat, 'chat-text-returned');
          diag.waiveSince(
            mark,
            (issue) => issue.kind === 'console-error' && /503|sync/i.test(issue.detail),
            'canvas save refused before a turn',
          );
        } finally {
          binding = 'pass';
          saved.resolve();
          started.resolve();
          answered.resolve();
          await page.unroute(CHAT_URL);
          await page.unroute(WORKSPACE_URL);
          agent.close();
        }
      });
    });

    test(STEPS[2] ?? '', async () => {
      await step(STEPS[2] ?? '', async () => {
        const filed = await tap<{ id: string; revision: number; status: string }>('/propose', {
          token: await bearer(),
          brandId: identity.brandId,
          sessionId,
          roomId,
          input: {
            title: 'Semana bench: cercanía cotidiana',
            nodes: slots.map((slot) => ({
              ref: slot.ref,
              type: 'nanoGen',
              data: { positivePrompt: slot.prompt, aspectRatio: '4:5' },
            })),
            connections: slots.map((slot) => ({
              from_ref: 'img_producto',
              to_ref: slot.ref,
              role: 'ref-images',
            })),
            placements: slots.map((slot) => ({
              ref: slot.ref,
              caption: slot.caption,
              platform: slot.platform,
              accountId: slot.accountId,
              scheduledAt: slot.scheduledAt,
            })),
          },
        });
        proposalId = filed.id;
        expect(filed.status).toBe('proposed');

        // The agent's turn would refresh the card; here a reload does, which is also recovery #1.
        await page.reload();
        await ready(page, BASE_NODE_COUNT);
        expect(studioParams(page)).toEqual({ roomId, sessionId });
        const card = proposalCard(page);
        await expect(card).toBeVisible({ timeout: 90_000 });
        await expect(card).toHaveAttribute('data-status', 'proposed');
        await expect(card).toContainText(es('studio.proposalEyebrow'));
        await expect(card).toContainText(`${es('studio.proposalSlotsHeading')} (21)`);
        await expect(card.locator('[data-field="slot-time"]')).toHaveCount(21);
        await card.locator('[data-action="run"]').hover();
        await diag.capture(card, 'proposal-review-es');

        const drafts = await readDrafts(db, identity.brandId);
        expect(drafts.map((d) => d.id)).toEqual([seeded.existingDraft.id]);
        const calls = await tap<TapCalls>('/calls');
        expect(calls.generated).toHaveLength(0);
        expect(await countRunRequests(db, identity.brandId, roomId)).toHaveLength(0);
      });
    });

    test(STEPS[3] ?? '', async () => {
      await step(STEPS[3] ?? '', async () => {
        if ((await paneToggle(page, 'panePlanner').getAttribute('aria-pressed')) !== 'true') {
          await paneToggle(page, 'panePlanner').click();
        }
        await paneToggle(page, 'paneCanvas').click();
        await ready(page, BASE_NODE_COUNT);
        const handle = page.getByRole('separator', { name: es('organic.studioShell.resizePanes') });
        const box = await handle.first().boundingBox();
        if (!box) throw new Error('resize handle not visible');
        await expectChatControlsToFit(page);
        const work = chatPane(page)
          .locator('summary')
          .filter({ hasText: es('organic.workTitle') });
        await work.click();
        const creative = chatPane(page).getByLabel(es('organic.workcreative'), { exact: true });
        await creative.check();
        await expect(
          chatPane(page).getByLabel(es('organic.workreview'), { exact: true }),
        ).toBeChecked();
        await expect(chatPane(page).getByPlaceholder('0.00')).toHaveValue('');
        await creative.uncheck();
        await work.click();
        await expectChatControlsToFit(page);
        const before = (await chatPane(page).boundingBox())?.width ?? 0;
        await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
        await page.mouse.down();
        await page.mouse.move(Math.max(1, box.x - before), box.y + box.height / 2, { steps: 8 });
        await expectChatControlsToFit(page);
        await page.mouse.move(box.x + box.width / 2 + 120, box.y + box.height / 2, { steps: 8 });
        await page.mouse.up();
        const dragged = (await chatPane(page).boundingBox())?.width ?? 0;
        expect(dragged).toBeGreaterThan(before + 60);
        await expectChatControlsToFit(page);
        const saved = await page.evaluate(() =>
          Object.keys(localStorage).filter((key) => key.startsWith('organic-split:')),
        );
        expect(saved.length).toBeGreaterThan(0);

        const camera = await viewportTransform(canvasPane(page));
        await paneToggle(page, 'panePlanner').click();
        await expect(paneToggle(page, 'panePlanner')).toHaveAttribute('aria-pressed', 'true');
        await expect(canvasPane(page).locator('xpath=ancestor::div[@inert]')).toHaveCount(1);
        await expect(plannerPane(page)).toBeVisible();
        await paneToggle(page, 'paneCanvas').click();
        await ready(page, BASE_NODE_COUNT);
        expect(await viewportTransform(canvasPane(page))).toBe(camera);

        await page.reload();
        await ready(page, BASE_NODE_COUNT);
        const restored = (await chatPane(page).boundingBox())?.width ?? 0;
        expect(Math.abs(restored - dragged) / dragged).toBeLessThan(0.01);
        await diag.capture(page.locator('main').first(), 'resized-workspace');
      });
    });

    test(STEPS[4] ?? '', async () => {
      await step(STEPS[4] ?? '', async () => {
        const popupPromise = context.waitForEvent('page');
        await canvasPane(page)
          .getByRole('button', { name: es('organic.studioShell.popOutCanvas'), exact: true })
          .click();
        const popup = await popupPromise;
        await popup.waitForURL(/\/organic\/canvas\?/, { timeout: 120_000 });
        const popupUrl = new URL(popup.url());
        expect(popupUrl.searchParams.get('roomId')).toBe(roomId);
        expect(popupUrl.searchParams.get('detached')).toBe('1');
        const popupCanvas = popup.locator('body');
        await expect(popup.locator('[data-canvas-lease="writer"]')).toBeVisible({
          timeout: 120_000,
        });
        await expect(nodes(popupCanvas)).toHaveCount(BASE_NODE_COUNT, { timeout: 90_000 });
        await expect(canvasPane(page)).toContainText(es('organic.studioShell.canvasDetachedTitle'));
        await diag.capture(canvasPane(page), 'canvas-detached-notice');
        await node(popupCanvas, 'direccion').click();
        await expect(popupCanvas.locator('.react-flow__node.selected')).toHaveCount(1);
        await diag.capture(popup.locator('[data-canvas-lease="writer"]'), 'popup-canvas');

        const closed = popup.waitForEvent('close');
        await popup
          .getByRole('button', { name: es('organic.studioShell.returnToOrganic'), exact: true })
          .click();
        await closed;
        await ready(page, BASE_NODE_COUNT);
      });
    });

    test(STEPS[5] ?? '', async () => {
      await step(STEPS[5] ?? '', async () => {
        const card = proposalCard(page);
        const run = card.locator('[data-action="run"]');
        await expect(run).toContainText('$');
        await diag.capture(card, 'run-priced');
        // A double press is one decision: the card's own latch, and the CAS behind it.
        await run.dblclick();
        await expect
          .poll(async () => (await tap<TapCalls>('/calls')).generated.length, {
            timeout: 8 * 60_000,
            intervals: [2_000],
          })
          .toBe(21);
        // The stage attribute is the state; the Spanish label on it is the evidence a person reads.
        const ready21 = card.locator('li[data-slot-index][data-stage="ready"]', {
          hasText: es('studio.progressSlotReady'),
        });
        await expect(ready21).toHaveCount(21, { timeout: 120_000 });
        expect(decideBodies.filter((d) => d.action === 'run')).toHaveLength(1);
        const calls = await tap<TapCalls>('/calls');
        expect(new Set(calls.generated.map((g) => g.nodeId)).size).toBe(21);
        const runs = await countRunRequests(db, identity.brandId, roomId);
        expect(runs).toHaveLength(1);
        const drafts = await readDrafts(db, identity.brandId);
        expect(placedDrafts(drafts, roomId)).toHaveLength(0);
        await expect(
          card.getByRole('button', { name: es('organic.resultOpenCanvas') }),
        ).toBeVisible();
        await expect(card.locator('[data-action="place"]')).toHaveText(
          es('studio.proposalAddToPlanner'),
        );
        await diag.capture(card, 'generation-review-ready');
      });
    });

    test(STEPS[6] ?? '', async () => {
      await step(STEPS[6] ?? '', async () => {
        await ready(page, ROOM_NODE_COUNT);
        const scope = canvasPane(page);
        await node(scope, 'direccion').click();
        await node(scope, 'img_producto').click({ modifiers: ['Shift'] });
        await expect(scope.locator('.react-flow__node.selected')).toHaveCount(2);

        const start = await viewportScale(scope);
        await scope.locator('.react-flow__controls-zoomin').click();
        await expect.poll(() => viewportScale(scope)).toBeGreaterThan(start);
        await scope.locator('.react-flow__controls-zoomout').click();
        await scope.locator('.react-flow__controls-zoomout').click();
        await expect.poll(() => viewportScale(scope)).toBeLessThan(start);
        await scope.locator('.react-flow__controls-fitview').click();
        const frame = await scope.locator('.react-flow').first().boundingBox();
        if (!frame) throw new Error('canvas frame not visible');
        await expect
          .poll(
            async () => {
              const boxes = await nodes(scope).evaluateAll((els) =>
                els.map((el) => el.getBoundingClientRect().toJSON() as DOMRect),
              );
              return boxes.filter(
                (b) =>
                  b.left >= frame.x - 1 &&
                  b.top >= frame.y - 1 &&
                  b.right <= frame.x + frame.width + 1 &&
                  b.bottom <= frame.y + frame.height + 1,
              ).length;
            },
            { timeout: 15_000 },
          )
          .toBe(ROOM_NODE_COUNT);
        await diag.capture(scope, 'canvas-50-fit');
      });
    });

    test(STEPS[7] ?? '', async () => {
      await step(STEPS[7] ?? '', async () => {
        const card = proposalCard(page);
        let dropped = false;
        await page.route(WORKSPACE_URL, async (route) => {
          const body = route.request().postData() ?? '';
          if (!dropped && body.includes('"operation":"decide"') && body.includes('"place"')) {
            dropped = true;
            droppedPlaceBody = body;
            // The server completes the decision; the browser never hears back.
            await route.fetch();
            await route.abort('connectionreset');
            return;
          }
          await route.fallback();
        });
        diag.expect(WORKSPACE_URL, 0, 'dropped place acknowledgement');
        const mark = diag.mark();
        await card.locator('[data-action="place"]').click();
        await card.locator('[data-confirm-action="place"]').click();
        await expect.poll(() => dropped, { timeout: 120_000 }).toBe(true);
        await page.unroute(WORKSPACE_URL);
        await expect(page.getByText(es('organic.creativeSyncFailed'))).toBeVisible({
          timeout: 60_000,
        });
        const waived = diag.waiveSince(
          mark,
          (issue) => issue.kind === 'console-error' && /fetch|network|sync/i.test(issue.detail),
          'dropped place acknowledgement',
        );
        notes.push(`dropped acknowledgement: ${waived} console line(s) reclassified as provoked`);

        // The person retries if the card still offers placement; the per-slot keys replay.
        const placeAgain = card.locator('[data-action="place"]');
        if (await placeAgain.isEnabled({ timeout: 15_000 }).catch(() => false)) {
          await placeAgain.click();
          await card.locator('[data-confirm-action="place"]').click();
          notes.push('placement retried through the card after the dropped acknowledgement');
        } else {
          notes.push(
            'the server finished placement before the retry; the card no longer offered it',
          );
        }
        await expect(card).toHaveAttribute('data-status', 'placed', { timeout: 180_000 });
        const placedText = card.locator('li[data-slot-index][data-stage="placed"]', {
          hasText: es('studio.progressSlotPlaced'),
        });
        await expect(placedText).toHaveCount(21);
        await diag.capture(card, 'placed-review');

        const placed = placedDrafts(await readDrafts(db, identity.brandId), roomId);
        expect(placed).toHaveLength(21);
        expect(new Set(placed.map((d) => d.client_key)).size).toBe(21);
        const proposal = await readProposal(db, identity.brandId, proposalId);
        expect(proposal?.status).toBe('placed');
        placedRevision = proposal?.revision ?? 0;

        // A replay of the exact lost request changes nothing: same 21 drafts.
        const replay = await workspaceCall(JSON.parse(droppedPlaceBody));
        notes.push(`replay of the lost place decision answered ${replay.status}`);
        expect([200, 409]).toContain(replay.status);
        expect(placedDrafts(await readDrafts(db, identity.brandId), roomId)).toHaveLength(21);
      });
    });

    test(STEPS[8] ?? '', async () => {
      await step(STEPS[8] ?? '', async () => {
        const context0 = { brandId: identity.brandId, sessionId, roomId, selection: [] };
        const stale = await workspaceCall({
          operation: 'decide',
          context: context0,
          decision: { id: proposalId, revision: 1, action: 'reject' },
        });
        expect(stale.status).toBe(409);
        const foreign = await workspaceCall({
          operation: 'read',
          brandId: identity.decoyBrandId,
          sessionId,
        });
        // Denied however the route words it, and nothing of the other brand comes back.
        expect([401, 403, 404]).toContain(foreign.status);
        expect(JSON.stringify(foreign.json ?? {})).not.toContain(proposalId);
        const after = await readProposal(db, identity.brandId, proposalId);
        expect(after?.status).toBe('placed');
        expect(after?.revision).toBe(placedRevision);

        const drafts = await readDrafts(db, identity.brandId);
        for (const draft of placedDrafts(drafts, roomId)) {
          expect(['scheduled', 'publishing', 'published']).not.toContain(draft.status);
        }
        expect(await countPublishAttempts(db, identity.brandId)).toBe(0);
        expect(decideBodies.some((d) => d.action === 'schedule' || d.action === 'publish')).toBe(
          false,
        );
        const card = proposalCard(page);
        await expect(card.locator('[data-action="schedule"]')).toBeVisible();
        await expect(card.locator('[data-action="publish"]')).toBeVisible();
        await diag.capture(card, 'delivery-gates-separate');
      });
    });

    test(STEPS[9] ?? '', async () => {
      await step(STEPS[9] ?? '', async () => {
        const drafts = await readDrafts(db, identity.brandId);
        const placed = placedDrafts(drafts, roomId);
        // Each planned slot owns exactly one placed draft: same instant, same account.
        const byKey = new Map<string, DraftRow>();
        for (const draft of placed) {
          const instant = draft.scheduled_date ? Date.parse(draft.scheduled_date) : Number.NaN;
          byKey.set(`${instant}/${draft.platform_account_id}`, draft);
        }
        expect(byKey.size).toBe(21);
        for (const slot of slots) {
          const draft = byKey.get(`${Date.parse(slot.scheduledAt)}/${slot.accountId}`);
          expect(draft, `draft for ${slot.dayId} ${slot.platform}`).toBeDefined();
          expect(bogotaDayId(new Date(draft?.scheduled_date ?? 0))).toBe(slot.dayId);
        }
        expect(
          placed.some((d) => d.platform_account_id === identity.accounts.decoyInstagram.id),
        ).toBe(false);
        const existing = drafts.find((d) => d.id === seeded.existingDraft.id);
        expect(existing?.updated_at).toBe(seeded.existingDraft.updatedAt);
        expect(bogotaDayId(new Date(existing?.scheduled_date ?? 0))).toBe(
          seeded.existingDraft.dayId,
        );
        expect(existing?.platform).toBe(seeded.existingDraft.platform);

        if ((await paneToggle(page, 'panePlanner').getAttribute('aria-pressed')) !== 'true') {
          await paneToggle(page, 'panePlanner').click();
        }
        const planner = plannerPane(page);
        await planner
          .getByRole('button', { name: es('organic.week_e78041a'), exact: true })
          .click();
        const placedIds = new Set(placed.map((d) => d.id));
        const visibleIds = () =>
          planner
            .locator('[data-draft-card][data-backend-draft-id]')
            .evaluateAll((els) => els.map((el) => el.getAttribute('data-backend-draft-id') ?? ''));
        const next = planner.getByRole('button', { name: es('organic.next_week_21fbde1') });
        const previous = planner.getByRole('button', { name: es('organic.previous_week_c0f8bbc') });
        const placedVisible = async () =>
          (await visibleIds()).filter((id) => placedIds.has(id)).length;
        // A new user opens on the current week; the target is the next one, one press away.
        await expect(planner.locator('[data-draft-card]').first().or(next.first())).toBeVisible();
        expect(await placedVisible()).toBe(0);
        await next.first().click();
        await expect.poll(placedVisible, { timeout: 30_000 }).toBe(21);
        expect(await visibleIds()).toContain(seeded.existingDraft.id);
        await diag.capture(planner, 'calendar-week-21');

        const firstCard = planner.locator(`[data-backend-draft-id="${placed[0]?.id ?? ''}"]`);
        await firstCard.hover();
        const preview = page.locator('[data-testid="planner-draft-hover-preview"]');
        await expect(preview).toBeVisible({ timeout: 15_000 });
        await diag.capture(preview, 'calendar-hover-preview');

        await previous.first().click();
        await expect.poll(placedVisible, { timeout: 30_000 }).toBe(0);
        await next.first().click();
        await expect.poll(placedVisible, { timeout: 30_000 }).toBe(21);
      });
    });

    test(STEPS[10] ?? '', async () => {
      await step(STEPS[10] ?? '', async () => {
        await paneToggle(page, 'paneCanvas').click();
        await ready(page, ROOM_NODE_COUNT);
        const scope = canvasPane(page);
        await scope.locator('.react-flow__controls-fitview').click();
        await node(scope, 'editor_video').click();
        await page.getByTitle(es('studio.open_editor_550697e0'), { exact: true }).first().click();
        const editor = page.locator('[data-canvas-editor]');
        await expect(editor).toBeVisible({ timeout: 60_000 });
        await expect(
          page.getByLabel(es('studio.video_editor_d9393765'), { exact: true }).or(editor),
        ).toBeVisible();
        await expect
          .poll(
            () =>
              editor
                .locator('video')
                .first()
                .evaluate((v) => (v as HTMLVideoElement).readyState)
                .catch(() => 0),
            { timeout: 60_000 },
          )
          .toBeGreaterThanOrEqual(2);
        await diag.capture(editor, 'video-editor-es');
        await page.keyboard.press('Escape');
        await expect(editor).toHaveCount(0, { timeout: 30_000 });
        await ready(page, ROOM_NODE_COUNT);
      });
    });

    test(STEPS[11] ?? '', async () => {
      await step(STEPS[11] ?? '', async () => {
        await page.reload();
        await ready(page, ROOM_NODE_COUNT);
        expect(studioParams(page)).toEqual({ roomId, sessionId });
        const card = proposalCard(page);
        await expect(card).toHaveAttribute('data-status', 'placed', { timeout: 90_000 });
        await expect(card).toContainText(es('studio.proposalStatusPlaced'));
        const proposal = await readProposal(db, identity.brandId, proposalId);
        expect(proposal?.revision).toBe(placedRevision);
        expect(placedDrafts(await readDrafts(db, identity.brandId), roomId)).toHaveLength(21);
        await diag.capture(card, 'recovered-proposal');
      });
    });
  });
