import { deriveSiblingClientKey } from '@continuum/contracts';
import { type Browser, type BrowserContext, expect, type Page, test } from '@playwright/test';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import {
  buildOrganicPostContextBlock,
  resolveOrganicPostReferences,
} from '../../Continuum-Backend/App/organic/agent/src/agents/organicPostContext';
import { formatDayId, startOfWeek } from '../src/components/organic/primitives/calendar-utils';
import { createDefaultOnboardingState } from '../src/lib/onboarding/state';
import { mintSessionWithPassword } from './support/auth';
import { createBenchRecorder } from './support/benchRecorder';
import { type LocalBackend, startLocalBackend } from './support/localBackend';
import {
  type ApprovalBenchActor,
  assertPlannerApprovalEnvironment,
  seedPlannerApprovalBench,
} from './support/plannerApprovalBench';

// Planner status + agent-chat speaker bench (WP-D: bugs #182 and #177).
//
// Drives the REAL code path across its real boundaries: draft rows are written to the real local
// Postgres, read back through the real Backend `/api/organic/calendar/drafts` route, and rendered
// by the real planner; chat turns are seeded into the real chat tables and rendered by the real
// transcript. Nothing is mocked.
//
// Prerequisites (see e2e/README.md):
//   bun run supabase:start && bun run supabase:hydrate && bun run supabase:env:local
//   Run with: bun run planner:status:e2e:bench
//
// The bench OWNS its Backend (see support/localBackend.ts) — do not start one yourself. A
// hand-started `bun run dev:be` points at PRODUCTION Supabase, so the app would read the local
// fixture brand while the Backend read prod, and every draft would come back empty.
//
// What it proves:
//   #182  each status renders its own readable word (Draft / Scheduled / Published / Failed) —
//         scheduled and published are no longer two shades of the same emerald dot; a channel with
//         no connected account and no posts claims no row; a hovered card reveals the title/copy
//         it clamps at rest.
//   #177  a question and its answer are told apart at a glance: the assistant turn carries a mark
//         and a name and stays full-width (its cards still get the column), the reader's turn keeps
//         a tinted bubble, and the turns are not crammed together.
//   Month overflow exposes every persisted draft and post; an inspiration draft retains its source,
//   and a published post opens the side preview before Metrics.
//
// Un-exercised hop, stated explicitly: no live agent turn is streamed. The transcript renders
// PERSISTED turns through the same components a live stream feeds — the surface both bugs are
// about — but token-level streaming is not exercised here.

const LOCAL_OWNER_EMAIL = 'local@continuum.test';
const LOCAL_OWNER_PASSWORD = 'localdev123';
const OWNER_ID = '00000000-0000-0000-0000-0000000000a1';
// The RFC-4122-valid fixture brand. The legacy fixture brand (…0000b1) has a zero version nibble,
// which the Backend's `z.uuid()` on /api/organic/calendar/drafts rejects outright — the planner
// would then render an empty grid and the bench would be proving nothing.
const brandId = '00000000-0000-4000-8000-0000000000b2';

const BENCH_SESSION_PREFIX = 'bench-wpd-status-';
const SESSION_ID = `${BENCH_SESSION_PREFIX}${Date.now()}`;
const BENCH_CLIENT_KEY_PREFIX = 'bench-wpd-';
const SCREENSHOT_DIR =
  process.env.PLANNER_BENCH_SCREENSHOT_DIR ?? 'e2e/__screenshots__/organic-planner-status';

let previousActiveBrandId: string | null = null;
let backend: LocalBackend | null = null;

// One Backend for the whole file: a file-scope hook runs once per worker, and this bench is
// pinned to --workers=1.
// biome-ignore lint/correctness/noEmptyPattern: Playwright hook signature
test.beforeAll(async ({}, testInfo) => {
  testInfo.setTimeout(180_000);
  const port = Number(process.env.PLANNER_STATUS_BENCH_BACKEND_PORT ?? 4409);
  backend = await startLocalBackend({
    port,
    browserOrigin: process.env.PLAYWRIGHT_BASE_URL ?? 'http://127.0.0.1:3109',
    label: 'planner:status:e2e:bench',
  });
});

test.afterAll(async () => {
  await backend?.stop();
  backend = null;
});

function admin(): SupabaseClient {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) {
    throw new Error(
      '[planner:status:e2e:bench] Missing NEXT_PUBLIC_SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY. Run `bun run supabase:env:local`.',
    );
  }
  return createClient(url, key, { auth: { persistSession: false } });
}

// Day N of the week the planner will actually open on, NOT today + N. `today + N` spans two
// weeks whenever the bench runs late in the week (on a Sunday it put three of the four drafts
// in the NEXT week), so the grid legitimately showed one card and the bench read as a product
// bug. Anchored to the planner's own `startOfWeek`, the four cards always land in one view.
function weekDayId(dayIndex: number): string {
  const date = startOfWeek(new Date());
  date.setDate(date.getDate() + dayIndex);
  return formatDayId(date);
}

// One draft per status the planner can show, all on Instagram. The copy is deliberately long: the
// compact card clamps it at rest, which is what the hover reveal is for.
const SEEDED_DRAFTS = [
  {
    status: 'draft',
    timeLabel: '9:00 AM',
    title: 'WPD Draft — the pour-over ritual, filmed in one unbroken take',
    caption:
      'WPD CAPTION DRAFT. A slow pour, a rising bloom, and the smell of a Tuesday morning that finally went right. Three minutes, no cuts, no voiceover — just the sound of water finding coffee.',
  },
  {
    status: 'scheduled',
    timeLabel: '11:30 AM',
    title: 'WPD Scheduled — why our beans travel further than most',
    caption:
      'WPD CAPTION SCHEDULED. From a farm at 1,900m to a roaster in the back of the shop, every bag carries a passport. Here is the route, stop by stop, and what it costs to keep it honest.',
  },
  {
    status: 'published',
    timeLabel: '1:00 PM',
    title: 'WPD Published — the espresso tonic that sold out by noon',
    caption:
      'WPD CAPTION PUBLISHED. You asked, we listened, and then we ran out. The recipe is below, and the beans are back in stock on Friday.',
  },
  {
    status: 'failed',
    timeLabel: '5:00 PM',
    title: 'WPD Failed — the reel that never rendered',
    caption:
      'WPD CAPTION FAILED. This one broke during generation, and the card should say so in a word, not in a shade of red only a designer can name.',
  },
] as const;

function draftRows() {
  return SEEDED_DRAFTS.map((seed, index) => {
    const dayId = weekDayId(index);
    const clientKey = `${BENCH_CLIENT_KEY_PREFIX}${seed.status}`;
    const contentJson =
      seed.status === 'draft'
        ? {
            content: { type: 'post', format: 'FeedPost' },
            copy: {
              caption: seed.caption,
              hashtags: { high: [], medium: [], low: [] },
              claims: [],
            },
            creative: {
              mediaSuggestion: {
                kind: 'image',
                assetUrl: 'https://staging.example/planner-approval-bench.jpg',
              },
            },
            quality: { passed: true },
          }
        : undefined;

    return {
      brand_id: brandId,
      user_id: OWNER_ID,
      platform: 'instagram',
      platform_account_id: 'unassigned',
      status: seed.status,
      scheduled_date: `${dayId}T12:00:00.000Z`,
      client_key: clientKey,
      media_stage: 'text_only',
      slot_data: {
        placementId: clientKey,
        dayId,
        weekStart: dayId,
        timeLabel: seed.timeLabel,
        platform: 'instagram',
        trendId: null,
        title: seed.title,
        caption: seed.caption,
        draftSnapshot: {
          id: clientKey,
          clientKey,
          title: seed.title,
          summary: '',
          timeLabel: seed.timeLabel,
          dateLabel: dayId,
          status: seed.status,
          platforms: ['instagram'],
          format: 'Post',
          objective: 'Engagement',
          creativeIdea: seed.title,
          captionPreview: seed.caption,
          tags: [],
          mediaCount: 0,
        },
      },
      ...(contentJson ? { content_json: contentJson } : {}),
    };
  });
}

function chatRows() {
  const base = Date.now() - 10 * 60_000;
  const at = (offset: number) => new Date(base + offset * 60_000).toISOString();
  const turn = (role: 'user' | 'assistant', content: string, offset: number) => ({
    session_id: SESSION_ID,
    brand_id: brandId,
    user_id: OWNER_ID,
    user_email: LOCAL_OWNER_EMAIL,
    role,
    content,
    metadata: null,
    ui_cards: [],
    created_at: at(offset),
  });

  return [
    turn('user', 'WPD-QUESTION: what should we post on Thursday?', 0),
    turn(
      'assistant',
      'WPD-ANSWER: Thursday is your strongest engagement day, so I would put the pour-over reel there and hold the tonic recipe for the weekend, when saves peak.',
      1,
    ),
    turn('user', 'WPD-FOLLOWUP: and who is the audience for that one?', 2),
    turn(
      'assistant',
      'WPD-ANSWER-2: Weekday-morning regulars — the same cohort that drove your last three saves. Keep the caption short and let the sound carry it.',
      3,
    ),
  ];
}

async function purgeBenchRows(supabase: SupabaseClient): Promise<void> {
  await supabase
    .schema('organic')
    .from('organic_chat_messages')
    .delete()
    .like('session_id', `${BENCH_SESSION_PREFIX}%`);
  await supabase
    .schema('organic')
    .from('organic_chat_sessions')
    .delete()
    .like('session_id', `${BENCH_SESSION_PREFIX}%`);
  await supabase
    .schema('organic')
    .from('organic_calendar_drafts')
    .delete()
    .eq('brand_id', brandId)
    .like('client_key', `${BENCH_CLIENT_KEY_PREFIX}%`);
}

async function setActiveBrand(supabase: SupabaseClient, activeBrandId: string): Promise<void> {
  await supabase
    .schema('brand_profiles')
    .from('user_brand_preferences')
    .upsert({ user_id: OWNER_ID, active_brand_id: activeBrandId }, { onConflict: 'user_id' })
    .throwOnError();
}

// The /organic page Zod-normalizes EVERY onboarding row the user has, so one malformed row (the
// local stack leaves `state = {}`) takes the whole page down whichever brand is active.
async function repairOnboarding(supabase: SupabaseClient): Promise<void> {
  const defaultState = createDefaultOnboardingState({
    id: OWNER_ID,
    email: LOCAL_OWNER_EMAIL,
    role: 'owner',
  } as Parameters<typeof createDefaultOnboardingState>[0]);

  const { data: onboardingRows } = await supabase
    .schema('brand_profiles')
    .from('user_onboarding_states')
    .select('brand_id, state')
    .eq('user_id', OWNER_ID);

  for (const row of onboardingRows ?? []) {
    const state = row.state as Record<string, unknown> | null;
    if (state && typeof state.step === 'number') continue;
    await supabase
      .schema('brand_profiles')
      .from('user_onboarding_states')
      .update({ state: defaultState })
      .eq('user_id', OWNER_ID)
      .eq('brand_id', row.brand_id)
      .throwOnError();
  }

  await supabase
    .schema('brand_profiles')
    .from('user_onboarding_states')
    .update({ is_active: false })
    .eq('user_id', OWNER_ID)
    .throwOnError();

  await supabase
    .schema('brand_profiles')
    .from('user_onboarding_states')
    .upsert(
      { user_id: OWNER_ID, brand_id: brandId, state: defaultState, is_active: true },
      { onConflict: 'user_id,brand_id' },
    )
    .throwOnError();
}

// The view mode is persisted per user, so the planner can open on Month. The URL param is the
// authoritative way in (`initialView`); the toolbar click is a belt-and-braces follow-up. Readiness
// is the week grid's own platform rail, not a toolbar attribute.
async function openWeekPlanner(page: Page) {
  await page.goto('/organic?tab=planner&view=week', { waitUntil: 'domcontentloaded' });
  await expect(page).not.toHaveURL(/\/login/, { timeout: 30_000 });

  const plannerTab = page.getByRole('button', { name: 'Planner', exact: true });
  await expect(plannerTab).toBeVisible({ timeout: 90_000 });
  await plannerTab.click();

  const grid = page.locator('[data-tour-id="organic-calendar"]');
  const weekToggle = page.getByRole('button', { name: 'Week', exact: true }).first();
  await expect
    .poll(
      async () => {
        if ((await grid.getByText('Platform', { exact: true }).count()) > 0) return 'week';
        await weekToggle.click({ timeout: 5_000 }).catch(() => {});
        return 'not-week';
      },
      { timeout: 90_000, intervals: [1000, 2000, 3000] },
    )
    .toBe('week');
}

test.describe('organic planner status + agent chat speakers', () => {
  test.describe.configure({ mode: 'serial', timeout: 240_000 });

  let context: BrowserContext | null = null;
  let page: Page;

  test.beforeAll(async ({ browser }, testInfo) => {
    testInfo.setTimeout(180_000);
    const state = await mintSessionWithPassword(LOCAL_OWNER_EMAIL, LOCAL_OWNER_PASSWORD);
    context = await browser.newContext({ viewport: { width: 1600, height: 950 } });
    await context.addCookies(state.cookies);
    page = await context.newPage();

    const supabase = admin();
    const { data: pref } = await supabase
      .schema('brand_profiles')
      .from('user_brand_preferences')
      .select('active_brand_id')
      .eq('user_id', OWNER_ID)
      .maybeSingle();
    previousActiveBrandId = (pref?.active_brand_id as string | undefined) ?? null;

    await setActiveBrand(supabase, brandId);
    await repairOnboarding(supabase);
    await purgeBenchRows(supabase);

    await supabase
      .schema('organic')
      .from('organic_calendar_drafts')
      .insert(draftRows())
      .throwOnError();

    await supabase
      .schema('organic')
      .from('organic_chat_sessions')
      .upsert(
        {
          session_id: SESSION_ID,
          brand_id: brandId,
          user_id: OWNER_ID,
          user_email: LOCAL_OWNER_EMAIL,
          title: 'WP-D bench',
          last_message_role: 'assistant',
          last_message_preview: 'WPD-ANSWER-2',
          // The session list orders on last_message_at; a null here sinks the session below every
          // other row and the panel opens on someone else's conversation.
          last_message_at: new Date().toISOString(),
        },
        { onConflict: 'session_id' },
      )
      .throwOnError();

    await supabase
      .schema('organic')
      .from('organic_chat_messages')
      .insert(chatRows())
      .throwOnError();
  });

  // Playwright requires an object-destructuring first argument; nothing is taken from it here.
  // biome-ignore lint/correctness/noEmptyPattern: Playwright hook signature
  test.afterAll(async ({}, testInfo) => {
    testInfo.setTimeout(60_000);
    await context?.close();
    const supabase = admin();
    await purgeBenchRows(supabase);
    if (previousActiveBrandId) await setActiveBrand(supabase, previousActiveBrandId);
  });

  test('#182 every status says its own word, and a channel with nothing to post claims no row', async () => {
    await openWeekPlanner(page);

    // The seeded drafts arrive through the real Backend read.
    await expect(page.getByText('WPD Draft —', { exact: false })).toBeVisible({ timeout: 90_000 });

    // Each status renders its own readable pill — the fix for "scheduled and published are the
    // same emerald dot".
    // Case-insensitive: the card renders the pill through `uppercase`, and text matching reads the
    // transformed text.
    for (const label of ['Draft', 'Scheduled', 'Published', 'Failed']) {
      await expect(
        page
          .locator('[data-slot="badge"]')
          .filter({ hasText: new RegExp(`^${label}$`, 'i') })
          .first(),
      ).toBeVisible({ timeout: 30_000 });
    }

    // LinkedIn has no connected account for the fixture brand and no posts, so it claims no row;
    // Instagram — which has posts — keeps its own.
    const grid = page.locator('[data-tour-id="organic-calendar"]');
    await expect(grid.getByText('Instagram', { exact: true }).first()).toBeVisible();
    await expect(grid.getByText('LinkedIn', { exact: true })).toHaveCount(0);

    await page.screenshot({ path: `${SCREENSHOT_DIR}/planner-week-statuses.png` });

    // The compact card clamps its copy; hovering reveals the whole idea.
    const scheduledCard = page
      .locator('button[aria-pressed]')
      .filter({ hasText: 'WPD Scheduled' })
      .first();
    await scheduledCard.hover();
    await page.waitForTimeout(800);
    await page.screenshot({ path: `${SCREENSHOT_DIR}/planner-card-hover-reveal.png` });

    // Selecting a card opens the preview, whose status word comes from the same map as the pill.
    await scheduledCard.click();
    await expect(page.getByRole('complementary', { name: 'Draft preview' })).toBeVisible({
      timeout: 30_000,
    });
    await page.screenshot({ path: `${SCREENSHOT_DIR}/planner-selected-preview.png` });
  });

  test('#177 a question and its answer are told apart at a glance', async () => {
    await page.goto('/organic?panes=chat', { waitUntil: 'domcontentloaded' });
    // 90s, matching every other wait in this file: on a cold dev server the agent
    // panel's lazy chunk compiles on first request, and 60s was the one budget in
    // the file too small for that.
    await page.getByRole('button', { name: 'Agent', exact: true }).click({ timeout: 90_000 });

    await expect(page.locator('[data-slot="message-scroller-viewport"]')).toBeVisible({
      timeout: 90_000,
    });
    // Scoped to the assistant's own bubble: the answer has to be IN the turn, not merely somewhere
    // on the page (the session list also carries a preview of it).
    const assistantBubbles = page.locator('[data-slot="bubble"][data-variant="ghost"]');
    await expect(assistantBubbles.filter({ hasText: 'WPD-ANSWER-2' })).toBeVisible({
      timeout: 60_000,
    });

    // The assistant turn is named and marked; the reader's turn keeps the (tinted) bubble, and the
    // assistant's bubble stays ghost/full-width so its inline cards still get the whole column.
    await expect(page.getByText('Continuum', { exact: true }).first()).toBeVisible();
    expect(
      await page.locator('[data-slot="bubble"][data-variant="ghost"]').count(),
    ).toBeGreaterThan(0);
    expect(
      await page.locator('[data-slot="bubble"][data-variant="tinted"]').count(),
    ).toBeGreaterThan(0);

    await page.screenshot({ path: `${SCREENSHOT_DIR}/chat-speaker-identity.png` });
  });

  test('TikTok draft previews as an organic vertical post with a compact header', async () => {
    const supabase = admin();
    const base = draftRows()[0];
    const clientKey = `${BENCH_CLIENT_KEY_PREFIX}tiktok-preview`;
    const title = 'TikTok preview bench';
    try {
      await supabase
        .schema('organic')
        .from('organic_calendar_drafts')
        .insert({
          ...base,
          client_key: clientKey,
          platform: 'tiktok',
          content_json: {
            ...base.content_json,
            content: { type: 'post', format: 'Reel' },
            creative: {},
          },
          slot_data: {
            ...base.slot_data,
            placementId: clientKey,
            platform: 'tiktok',
            title,
            draftSnapshot: {
              ...base.slot_data.draftSnapshot,
              id: clientKey,
              clientKey,
              title,
              format: 'Reel',
              platforms: ['tiktok'],
            },
          },
        })
        .throwOnError();

      await page.goto('/organic?tab=planner&view=month', { waitUntil: 'domcontentloaded' });
      await page.getByRole('button', { name: 'Month', exact: true }).first().click();
      const draftChip = page.getByRole('button', { name: `Draft ${title}`, exact: true }).last();
      await expect(draftChip).toBeVisible({ timeout: 30_000 });
      await draftChip.hover();
      const hoverPreview = page.getByTestId('planner-draft-hover-preview');
      await expect(hoverPreview).toBeVisible();
      await expect(hoverPreview).toContainText(/tiktok/i);
      await expect(hoverPreview).toContainText('Click to review');
      await page.waitForTimeout(150);
      await page.screenshot({ path: `${SCREENSHOT_DIR}/calendar-draft-hover.png` });
      await draftChip.click();
      const preview = page.getByRole('complementary', { name: 'Draft preview' });
      const frameMedia = preview.locator('[data-frame-media]');
      await expect(frameMedia.getByText('Needs media', { exact: true })).toBeVisible();
      await expect(preview.getByText('Sponsored')).toHaveCount(0);
      await expect(preview.getByRole('button', { name: 'Details' })).toBeVisible();
      await expect(
        frameMedia.getByRole('button', { name: 'Edit post to add media' }),
      ).toBeVisible();
      await page.screenshot({ path: `${SCREENSHOT_DIR}/tiktok-post-preview.png` });
    } finally {
      await supabase
        .schema('organic')
        .from('organic_calendar_drafts')
        .delete()
        .eq('brand_id', brandId)
        .eq('client_key', clientKey);
    }
  });

  test('Organic agent picker sends persisted draft and published post identities', async () => {
    const supabase = admin();
    const base = draftRows()[0];
    const clientKey = `${BENCH_CLIENT_KEY_PREFIX}agent-reference`;
    const postId = `local-agent-reference-${Date.now()}`;
    const title = 'Organic reference bench draft';
    const caption = 'A stored post caption for grounding';
    let insertedDraftId = '';
    try {
      const { data: draft, error: draftError } = await supabase
        .schema('organic')
        .from('organic_calendar_drafts')
        .insert({
          ...base,
          client_key: clientKey,
          scheduled_date: `${formatDayId(new Date())}T18:00:00.000Z`,
          slot_data: {
            ...base.slot_data,
            placementId: clientKey,
            dayId: formatDayId(new Date()),
            title,
            draftSnapshot: { ...base.slot_data.draftSnapshot, id: clientKey, clientKey, title },
          },
        })
        .select('id')
        .single();
      if (draftError) throw draftError;
      insertedDraftId = String(draft.id);

      await supabase
        .schema('organic')
        .from('organic_published_posts')
        .insert({
          brand_id: brandId,
          post_type: 'POST',
          platform: 'instagram',
          platform_account_id: 'local-instagram-account',
          platform_post_id: postId,
          published_at: `${formatDayId(new Date())}T17:00:00.000Z`,
          caption,
          content_snapshot: { title: 'Stored published post' },
        })
        .throwOnError();

      await page.goto('/organic?panes=chat', { waitUntil: 'domcontentloaded' });
      await page.getByRole('button', { name: 'Agent', exact: true }).click({ timeout: 90_000 });
      const editor = page.getByRole('textbox', { name: 'Message the organic agent' });
      await editor.click();
      await editor.pressSequentially('@');
      await page.getByRole('option', { name: 'Drafts' }).click();
      await page.screenshot({ path: `${SCREENSHOT_DIR}/organic-context-drafts-folder.png` });
      const draftOption = page.getByRole('option', { name: new RegExp(title) });
      await expect(draftOption).toBeVisible({ timeout: 15_000 });
      await draftOption.click({ timeout: 15_000 });
      await editor.press('End');
      await editor.press('Space');
      await editor.pressSequentially('@');
      await page.getByRole('option', { name: 'Published' }).click();
      await page.getByRole('option', { name: /Stored published post/ }).click();

      const chatRequest = page.waitForRequest(
        (request) =>
          request.url().includes('/api/organic/agent/chat') && request.method() === 'POST',
        { timeout: 60_000 },
      );
      await page.route('**/api/organic/agent/chat', async (route) => route.abort());
      await page.getByRole('button', { name: 'Send message' }).click();
      const request = await chatRequest;
      const body = request.postDataJSON() as {
        references?: Array<{ id: string; type: string; metadata?: Record<string, unknown> }>;
      };
      expect(body.references?.map(({ id, type }) => ({ id, type }))).toEqual([
        { id: insertedDraftId, type: 'draft' },
        { id: postId, type: 'organic_post' },
      ]);

      // Run the Backend resolver against the same real local rows selected in the browser.
      process.env.SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL;
      const resolved = await resolveOrganicPostReferences(brandId, body.references as never);
      const promptBlock = buildOrganicPostContextBlock(resolved);
      expect(promptBlock).toContain('Stored published post');
      expect(promptBlock).toContain('A stored post caption for grounding');
    } finally {
      await supabase
        .schema('organic')
        .from('organic_published_posts')
        .delete()
        .eq('brand_id', brandId)
        .eq('platform_post_id', postId);
      await supabase
        .schema('organic')
        .from('organic_calendar_drafts')
        .delete()
        .eq('brand_id', brandId)
        .eq('client_key', clientKey);
    }
  });

  test('month overflow opens every post and carries inspiration through to metrics', async () => {
    const supabase = admin();
    const dayId = formatDayId(new Date());
    const sourceUrl = 'https://www.instagram.com/p/local-calendar-bench/';
    const postId = `local-calendar-bench-${Date.now()}`;
    const hoverPostId = `${postId}-hover`;
    const hoverDay = new Date();
    hoverDay.setDate(hoverDay.getDate() <= 15 ? 27 : 3);
    const hoverDayId = formatDayId(hoverDay);
    const base = draftRows()[0];
    const extras = Array.from({ length: 6 }, (_, index) => {
      const clientKey = `${BENCH_CLIENT_KEY_PREFIX}month-${index}`;
      return {
        ...base,
        client_key: clientKey,
        scheduled_date: `${dayId}T18:00:00.000Z`,
        slot_data: {
          ...base.slot_data,
          placementId: clientKey,
          dayId,
          timeZone: 'America/Denver',
          title: `Calendar journey ${index}`,
          generation:
            index === 0
              ? {
                  source: 'competitor_inspiration',
                  competitorInspiration: { permalink: sourceUrl },
                }
              : undefined,
          draftSnapshot: {
            ...base.slot_data.draftSnapshot,
            id: clientKey,
            clientKey,
            title: `Calendar journey ${index}`,
            dateLabel: dayId,
          },
        },
      };
    });

    try {
      await supabase
        .schema('organic')
        .from('organic_calendar_drafts')
        .insert(extras)
        .throwOnError();
      await supabase
        .schema('organic')
        .from('organic_published_posts')
        .insert([
          {
            brand_id: brandId,
            post_type: 'POST',
            platform: 'instagram',
            platform_account_id: 'local-instagram-account',
            platform_post_id: postId,
            published_at: `${dayId}T18:00:00.000Z`,
            caption: 'Calendar journey published post',
            media_urls: [`${process.env.PLAYWRIGHT_BASE_URL}/ContinuumAI.jpeg`],
          },
          {
            brand_id: brandId,
            post_type: 'POST',
            platform: 'instagram',
            platform_account_id: 'local-instagram-account',
            platform_post_id: hoverPostId,
            published_at: `${hoverDayId}T18:00:00.000Z`,
            caption: 'Calendar hover published post',
          },
        ])
        .throwOnError();

      await page.goto('/organic?tab=planner&view=month', { waitUntil: 'domcontentloaded' });
      await page.getByRole('button', { name: 'Month', exact: true }).first().click();
      await page.getByRole('button', { name: /Calendar hover published post/ }).hover();
      await expect(page.getByText('Posted', { exact: true }).last()).toBeVisible();
      await expect(page.getByRole('button', { name: /View post metrics/ })).toBeVisible();
      await page.waitForTimeout(150);
      await page.screenshot({ path: `${SCREENSHOT_DIR}/calendar-post-hover.png` });
      await page.getByRole('button', { name: /Calendar hover published post/ }).click();
      const directPreview = page.getByRole('complementary', { name: 'Published post preview' });
      await expect(directPreview).toBeVisible();
      await expect(directPreview).toContainText('Calendar hover published post');
      await page.keyboard.press('Escape');
      await expect(directPreview).toBeHidden();
      const overflow = page.getByRole('button', {
        name: new RegExp(`Show all \\d+ posts for ${dayId}`),
      });
      await expect(overflow).toBeVisible({ timeout: 90_000 });
      const dayDialog = page.locator(`[data-planner-day="${dayId}"]`);
      await overflow.hover();
      await expect(dayDialog).toBeVisible();
      await overflow.click();
      await page.mouse.move(0, 0);
      await expect(dayDialog).toBeVisible();
      await page.keyboard.press('Escape');
      await expect(dayDialog).toBeHidden();
      await expect(overflow).toBeFocused();
      await overflow.press('Enter');
      await expect(dayDialog).toBeVisible();
      expect(await dayDialog.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
      for (let index = 0; index < extras.length; index++) {
        await expect(
          dayDialog.getByRole('button', { name: new RegExp(`Calendar journey ${index}`) }),
        ).toBeVisible();
      }
      await expect(
        dayDialog.getByRole('button', { name: /Calendar journey published post/ }),
      ).toBeVisible();
      await page.screenshot({ path: `${SCREENSHOT_DIR}/calendar-day.png` });
      await dayDialog.getByRole('button', { name: /Calendar journey 0/ }).click();
      const source = page.getByRole('link', { name: 'Inspiration source · View original post' });
      await expect(source).toHaveAttribute('href', sourceUrl);
      await page.getByRole('button', { name: 'Month', exact: true }).first().click();
      await overflow.click();
      await dayDialog.getByRole('button', { name: /Calendar journey published post/ }).click();
      const publishedPreview = page.getByRole('complementary', {
        name: 'Published post preview',
      });
      await expect(publishedPreview).toBeVisible();
      await expect(publishedPreview).toContainText('Calendar journey published post');
      await expect(
        publishedPreview.getByRole('img', { name: 'Calendar journey published post' }),
      ).toHaveJSProperty('naturalWidth', 1600);
      await page.screenshot({ path: `${SCREENSHOT_DIR}/calendar-published-preview.png` });
      await publishedPreview.getByRole('button', { name: 'View post metrics' }).click();
      await expect(page).toHaveURL(/tab=metrics/);
      await expect(page).toHaveURL(new RegExp(`postId=${postId}`));
      await expect(page.getByRole('button', { name: 'Metrics', exact: true })).toHaveAttribute(
        'aria-pressed',
        'true',
      );
      await expect(
        page.getByText(
          'Post performance is unavailable because the linked account is not connected to this brand.',
        ),
      ).toBeVisible();
      await page.screenshot({ path: `${SCREENSHOT_DIR}/calendar-metrics.png` });
    } finally {
      await supabase
        .schema('organic')
        .from('organic_published_posts')
        .delete()
        .eq('brand_id', brandId)
        .in('platform_post_id', [postId, hoverPostId]);
      await supabase
        .schema('organic')
        .from('organic_calendar_drafts')
        .delete()
        .eq('brand_id', brandId)
        .like('client_key', `${BENCH_CLIENT_KEY_PREFIX}month-%`);
    }
  });

  test('approve and schedule sends a bodyless POST and persists the scheduled draft', async () => {
    await openWeekPlanner(page);

    const card = page.locator('button[aria-pressed]').filter({ hasText: 'WPD Draft' }).first();
    await expect(card).toBeVisible({ timeout: 90_000 });
    await card.click();

    const preview = page.getByRole('complementary', { name: 'Draft preview' });
    const approveButton = preview.getByRole('button', { name: 'Approve & Schedule' });
    await expect(approveButton).toBeEnabled({ timeout: 30_000 });

    const approvalResponse = page.waitForResponse(
      (response) =>
        response.url().includes('/api/organic/calendar/drafts/') &&
        response.url().endsWith('/approve') &&
        response.request().method() === 'POST',
    );
    await approveButton.click();

    const response = await approvalResponse;
    expect(response.status()).toBe(200);
    expect(response.request().postData()).toBeNull();
    expect(response.request().headers()['content-type']).toBeUndefined();

    const supabase = admin();
    await expect
      .poll(
        async () => {
          const { data, error } = await supabase
            .schema('organic')
            .from('organic_calendar_drafts')
            .select('status')
            .eq('brand_id', brandId)
            .eq('client_key', `${BENCH_CLIENT_KEY_PREFIX}draft`)
            .single();
          if (error) throw error;
          return data?.status;
        },
        { timeout: 30_000, intervals: [500, 1000, 2000] },
      )
      .toBe('scheduled');
  });
});

// ── R2 render proof: durable media renders when the snapshot signed URL is dead ──
//
// Seeds a bench-tagged single-image draft whose slot_data.draftSnapshot carries a
// DEAD signed URL while content_json.creative.mediaSuggestion keeps the durable
// bucket+path pair valid — the exact decay a draft suffers once its upload-time
// signed URL expires. The proof is rendered pixel truth: the preview's
// storage-backed <img> reaches naturalWidth > 0, which only happens if the planner
// re-resolves media from the durable pair instead of trusting the dead signed URL.

const R2_CLIENT_KEY_PREFIX = 'bench-r2media-';
const R2_TITLE = 'R2 Media — durable path renders when the signed URL is dead';
const R2_BUCKET = 'brand-profile-assets';
const R2_PNG_1PX =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';

// Same env gate the rest of this file relies on (admin() throws without it) —
// expressed as a loud conditional skip so runs without the stack say so.
const HAS_LOCAL_STACK = Boolean(
  /127\.0\.0\.1|localhost/.test(process.env.NEXT_PUBLIC_SUPABASE_URL ?? '') &&
    process.env.SUPABASE_SERVICE_ROLE_KEY,
);

test.describe('organic planner R2 media render proof', () => {
  test.skip(
    !HAS_LOCAL_STACK,
    'needs the local Supabase stack — bun run supabase:start && bun run supabase:hydrate && bun run supabase:env:local',
  );
  test.describe.configure({ mode: 'serial', timeout: 240_000 });

  let context: BrowserContext | null = null;
  let page: Page;
  let storagePath: string | null = null;
  let previousBrandId: string | null = null;

  async function purgeR2Rows(supabase: SupabaseClient): Promise<void> {
    await supabase
      .schema('organic')
      .from('organic_calendar_drafts')
      .delete()
      .eq('brand_id', brandId)
      .like('client_key', `${R2_CLIENT_KEY_PREFIX}%`);
  }

  test.beforeAll(async ({ browser }, testInfo) => {
    testInfo.setTimeout(180_000);
    const state = await mintSessionWithPassword(LOCAL_OWNER_EMAIL, LOCAL_OWNER_PASSWORD);
    context = await browser.newContext({ viewport: { width: 1600, height: 950 } });
    await context.addCookies(state.cookies);
    page = await context.newPage();

    const supabase = admin();
    const { data: pref } = await supabase
      .schema('brand_profiles')
      .from('user_brand_preferences')
      .select('active_brand_id')
      .eq('user_id', OWNER_ID)
      .maybeSingle();
    previousBrandId = (pref?.active_brand_id as string | undefined) ?? null;

    await setActiveBrand(supabase, brandId);
    await repairOnboarding(supabase);
    await purgeR2Rows(supabase);

    // Real bytes in the real private bucket — the durable pair must be re-signable.
    const { error: bucketError } = await supabase.storage.createBucket(R2_BUCKET, {
      public: false,
    });
    if (bucketError && !/already exists/i.test(bucketError.message)) {
      throw new Error(`[planner:status:e2e:bench] bucket ${R2_BUCKET}: ${bucketError.message}`);
    }
    storagePath = `${brandId}/organic/bench/r2-media-${Date.now()}.png`;
    const { error: uploadError } = await supabase.storage
      .from(R2_BUCKET)
      .upload(storagePath, Buffer.from(R2_PNG_1PX, 'base64'), { contentType: 'image/png' });
    if (uploadError) {
      throw new Error(`[planner:status:e2e:bench] fixture upload failed: ${uploadError.message}`);
    }

    const dayId = weekDayId(1);
    const clientKey = `${R2_CLIENT_KEY_PREFIX}${Date.now()}`;
    const deadSignedUrl = `${process.env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/sign/${R2_BUCKET}/${storagePath}?token=bench-expired-token`;

    await supabase
      .schema('organic')
      .from('organic_calendar_drafts')
      .insert({
        brand_id: brandId,
        user_id: OWNER_ID,
        platform: 'instagram',
        platform_account_id: 'unassigned',
        status: 'draft',
        scheduled_date: `${dayId}T12:00:00.000Z`,
        client_key: clientKey,
        media_stage: 'realized',
        slot_data: {
          placementId: clientKey,
          dayId,
          weekStart: dayId,
          timeLabel: '10:00 AM',
          platform: 'instagram',
          trendId: null,
          title: R2_TITLE,
          caption: 'R2 bench caption — the durable pair must win over the dead signed URL.',
          draftSnapshot: {
            id: clientKey,
            clientKey,
            title: R2_TITLE,
            summary: '',
            timeLabel: '10:00 AM',
            dateLabel: dayId,
            status: 'draft',
            platforms: ['instagram'],
            format: 'Post',
            objective: 'Engagement',
            creativeIdea: R2_TITLE,
            captionPreview:
              'R2 bench caption — the durable pair must win over the dead signed URL.',
            tags: [],
            mediaCount: 1,
            // The decayed snapshot: a signed URL that no longer resolves.
            mediaSuggestion: { kind: 'image', signedUrl: deadSignedUrl, mimeType: 'image/png' },
          },
        },
        content_json: {
          content: { type: 'post', format: 'FeedPost' },
          copy: {
            caption: 'R2 bench caption — the durable pair must win over the dead signed URL.',
            hashtags: { high: [], medium: [], low: [] },
            claims: [],
          },
          creative: {
            // The durable truth: valid bucket + storage path, no live signed URL.
            mediaSuggestion: {
              kind: 'image',
              mediaStatus: 'ready',
              url: storagePath,
              bucket: R2_BUCKET,
              mimeType: 'image/png',
              alt: 'R2 bench media',
            },
          },
          quality: { passed: true },
        },
      })
      .throwOnError();
  });

  // biome-ignore lint/correctness/noEmptyPattern: Playwright hook signature
  test.afterAll(async ({}, testInfo) => {
    testInfo.setTimeout(60_000);
    await context?.close();
    const supabase = admin();
    await purgeR2Rows(supabase);
    if (storagePath) await supabase.storage.from(R2_BUCKET).remove([storagePath]);
    if (previousBrandId) await setActiveBrand(supabase, previousBrandId);
  });

  test('#R2 the preview <img> decodes from the durable bucket+path when the snapshot URL is dead', async () => {
    await openWeekPlanner(page);

    const card = page.locator('button[aria-pressed]').filter({ hasText: 'R2 Media' }).first();
    await expect(card).toBeVisible({ timeout: 90_000 });
    await card.click();

    const preview = page.getByRole('complementary', { name: 'Draft preview' });
    await expect(preview).toBeVisible({ timeout: 30_000 });

    // Pixel truth: a storage-backed image in the preview actually decodes. The dead
    // signed URL can never reach naturalWidth > 0, so a green here proves the
    // planner minted a fresh URL from the durable bucket+path.
    await expect
      .poll(
        async () =>
          preview
            .locator('img')
            .evaluateAll((imgs) =>
              imgs
                .filter((img) => (img.getAttribute('src') ?? '').includes('/storage/v1/object'))
                .some((img) => (img as HTMLImageElement).naturalWidth > 0),
            ),
        { timeout: 60_000, intervals: [1000, 2000, 3000] },
      )
      .toBe(true);

    await page.screenshot({ path: `${SCREENSHOT_DIR}/planner-r2-durable-media.png` });
  });
});

test.describe('Bug #415 isolated brand-member scheduling', () => {
  test.describe.configure({ mode: 'serial', timeout: 180_000 });
  type Fixture = Awaited<ReturnType<typeof seedPlannerApprovalBench>>;
  let fixture: Fixture | undefined;
  const completed = new Set<string>();
  const successCases = (['list', 'month'] as const).flatMap((view) =>
    (['owner', 'member'] as const).flatMap((actor) =>
      (['instagram', 'linkedin'] as const).map((platform) => ({
        view,
        actor,
        platform,
        name: `#415 ${view} ${actor} schedules ${platform}`,
      })),
    ),
  );
  const extraCases = [
    '#415 schedules a mixed-ownership Instagram and LinkedIn group',
    '#415 a scheduled retry does not write or change its date',
    '#415 a noncreator can cancel the scheduled post',
    '#415 a nonmember cannot modify this brand or a missing draft',
    '#415 a missing account blocks approval without scheduling',
  ] as const;
  const recorder = createBenchRecorder('planner:415:e2e:bench', [
    'Real local Auth, Storage, DB, backend HTTP and planner UI; no mocked responses.',
    'External Instagram/LinkedIn delivery is UNRUN: future-dated fixtures stop at scheduling.',
    'Run-owned fixture records and media are retained; no broad-prefix cleanup or customer writes.',
  ]);

  const current = (): Fixture => {
    if (!fixture) throw new Error('#415 local fixture did not initialize.');
    return fixture;
  };

  test.beforeAll(async () => {
    assertPlannerApprovalEnvironment();
    fixture = await seedPlannerApprovalBench(admin());
  });

  // biome-ignore lint/correctness/noEmptyPattern: Playwright requires destructured fixtures.
  test.afterEach(async ({}, testInfo) => {
    completed.add(testInfo.title);
    recorder.record(
      testInfo.title,
      testInfo.status === 'passed' ? 'PASS' : 'FAIL',
      testInfo.errors[0]?.message?.split('\n')[0],
    );
  });

  // biome-ignore lint/correctness/noEmptyPattern: Playwright requires destructured fixtures.
  test.afterAll(async ({}, testInfo) => {
    const names = [...successCases.map((entry) => entry.name), ...extraCases];
    for (const name of names) {
      if (!completed.has(name))
        recorder.record(name, 'SKIP', 'Not executed; local setup or an earlier case failed.');
    }
    if (completed.size !== names.length)
      recorder.record(
        'required #415 coverage',
        'FAIL',
        'All thirteen cases must execute; skips are not green.',
      );
    if (fixture) {
      await testInfo.attach('bug415-fixture-identities', {
        body: JSON.stringify({
          runId: fixture.runId,
          brandId: fixture.brandId,
          userIds: Object.values(fixture.actors).map((actor) => actor.id),
          draftIds: fixture.draftIds,
        }),
        contentType: 'application/json',
      });
    }
    recorder.print();
  });

  async function withActor(
    browser: Browser,
    actor: ApprovalBenchActor,
    run: (page: Page) => Promise<void>,
  ) {
    const context = await browser.newContext({
      storageState: actor.session.state,
      viewport: { width: 1600, height: 950 },
    });
    try {
      await run(await context.newPage());
    } finally {
      await context.close();
    }
  }

  async function open(page: Page, id: string, view: 'list' | 'month') {
    await page.goto(`/organic?tab=planner&view=${view}&draftId=${id}`, {
      waitUntil: 'domcontentloaded',
    });
    await expect(page).not.toHaveURL(/\/login|\/set-password/, { timeout: 30_000 });
    await expect(page.getByRole('button', { name: 'Planner', exact: true }).first()).toBeVisible({
      timeout: 90_000,
    });
    await page
      .getByRole('button', { name: view === 'list' ? 'List' : 'Month', exact: true })
      .first()
      .click();
    await expect(page.locator(`[data-planner-content="${view}"]`)).toBeVisible();
    const preview = page.getByRole('complementary', { name: 'Draft preview' });
    await expect(preview).toBeVisible({ timeout: 60_000 });
    return preview;
  }

  async function clickApprove(page: Page, id: string, view: 'list' | 'month') {
    const preview = await open(page, id, view);
    const button = preview.getByRole('button', { name: /^Approve/ }).first();
    await expect(button).toBeEnabled({ timeout: 30_000 });
    const responsePromise = page.waitForResponse(
      (response) =>
        response.url().endsWith(`/calendar/drafts/${id}/group/approve`) &&
        response.request().method() === 'POST',
    );
    await button.click();
    const response = await responsePromise;
    expect(response.status()).toBe(200);
    expect(response.request().postData()).toBeNull();
    return preview;
  }

  async function request(actor: ApprovalBenchActor, id: string, status?: 'scheduled' | 'draft') {
    if (!backend) throw new Error('The bench-owned local backend is unavailable.');
    return fetch(
      `${backend.url}/api/organic/calendar/drafts/${id}${status ? '' : '/group/approve'}`,
      {
        method: status ? 'PATCH' : 'POST',
        headers: {
          Authorization: `Bearer ${actor.session.accessToken}`,
          ...(status ? { 'Content-Type': 'application/json' } : {}),
        },
        ...(status ? { body: JSON.stringify({ status }) } : {}),
      },
    );
  }

  for (const entry of successCases) {
    test(entry.name, async ({ browser }) => {
      const f = current();
      const row = await f.seedDraft(
        entry.platform,
        f.actors.owner.id,
        `${entry.view}-${entry.actor}`,
      );
      await withActor(browser, f.actors[entry.actor], async (page) => {
        const preview = await clickApprove(page, row.id, entry.view);
        await expect.poll(async () => (await f.readDraft(row.id)).status).toBe('scheduled');
        await expect(preview).toContainText('Scheduled');
        const saved = await f.readDraft(row.id);
        expect(saved).toMatchObject({
          user_id: f.actors.owner.id,
          scheduled_date: row.scheduledDate,
          platform: entry.platform,
          platform_account_id: f.accountIds[entry.platform],
          content_json: row.content,
        });
        await page.reload({ waitUntil: 'domcontentloaded' });
        await expect(page.locator(`[data-planner-content="${entry.view}"]`)).toBeVisible({
          timeout: 60_000,
        });
        await expect(page.getByRole('complementary', { name: 'Draft preview' })).toContainText(
          'Scheduled',
        );
      });
    });
  }

  test(extraCases[0], async ({ browser }) => {
    const f = current();
    const groupId = crypto.randomUUID();
    const key = `${f.runId}-mixed-group`;
    const source = await f.seedDraft('instagram', f.actors.owner.id, 'mixed group', {
      groupId,
      clientKey: key,
    });
    const sibling = await f.seedDraft('linkedin', f.actors.member.id, 'mixed group', {
      groupId,
      clientKey: deriveSiblingClientKey(key, 'linkedin'),
    });
    await withActor(browser, f.actors.member, async (page) => {
      await clickApprove(page, source.id, 'list');
      for (const row of [source, sibling]) {
        await expect.poll(async () => (await f.readDraft(row.id)).status).toBe('scheduled');
        expect((await f.readDraft(row.id)).scheduled_date).toBe(row.scheduledDate);
      }
      expect((await f.readDraft(source.id)).user_id).toBe(f.actors.owner.id);
      expect((await f.readDraft(sibling.id)).user_id).toBe(f.actors.member.id);
    });
  });

  test(extraCases[1], async ({ browser }) => {
    const f = current();
    const row = await f.seedDraft('instagram', f.actors.owner.id, 'retry');
    await withActor(browser, f.actors.member, async (page) => {
      await clickApprove(page, row.id, 'month');
      await expect.poll(async () => (await f.readDraft(row.id)).status).toBe('scheduled');
      const first = await f.readDraft(row.id);
      const retry = await request(f.actors.member, row.id, 'scheduled');
      expect(retry.status).toBe(200);
      expect((await f.readDraft(row.id)).updated_at).toBe(first.updated_at);
      expect((await f.readDraft(row.id)).scheduled_date).toBe(row.scheduledDate);
    });
  });

  test(extraCases[2], async ({ browser }) => {
    const f = current();
    const row = await f.seedDraft('linkedin', f.actors.owner.id, 'cancel');
    await withActor(browser, f.actors.member, async (page) => {
      await clickApprove(page, row.id, 'list');
      await expect.poll(async () => (await f.readDraft(row.id)).status).toBe('scheduled');
      expect((await request(f.actors.member, row.id, 'draft')).status).toBe(200);
      expect((await f.readDraft(row.id)).status).toBe('draft');
      expect((await f.readDraft(row.id)).scheduled_date).toBe(row.scheduledDate);
      const preview = await open(page, row.id, 'list');
      await expect(preview.getByRole('button', { name: /^Approve/ }).first()).toBeEnabled({
        timeout: 30_000,
      });
    });
  });

  test(extraCases[3], async () => {
    const f = current();
    const row = await f.seedDraft('instagram', f.actors.owner.id, 'forbidden');
    const before = await f.readDraft(row.id);
    expect((await request(f.actors.outsider, row.id, 'scheduled')).status).toBe(403);
    expect((await request(f.actors.outsider, crypto.randomUUID(), 'draft')).status).toBe(404);
    expect(await f.readDraft(row.id)).toEqual(before);
  });

  test(extraCases[4], async ({ browser }) => {
    const f = current();
    const row = await f.seedDraft('linkedin', f.actors.owner.id, 'missing account', {
      accountId: crypto.randomUUID(),
    });
    await withActor(browser, f.actors.member, async (page) => {
      const preview = await open(page, row.id, 'list');
      await expect(preview.getByRole('button', { name: /^Approve/ }).first()).toBeDisabled({
        timeout: 30_000,
      });
      expect((await request(f.actors.member, row.id)).status).toBe(422);
      expect((await f.readDraft(row.id)).status).toBe('draft');
    });
  });
});
