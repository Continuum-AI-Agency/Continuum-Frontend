// Ahora on the Now tab (owner pick B, approved 2026-12-29): the base drawn in the order the
// Backend served, one titled section per slot; «Sin novedades» folded; the reader's arrangement
// (take off, bring back) asked of the Backend and adopted at once; and the order held while the page
// is open, with the pill «N new items above» when something would climb. The canvas is the
// gallery's invented brand at 08:40 (../__gallery__/ahora.ts); module bodies are stood in for, and
// the HTTP client is the only other stand-in: it answers the arrangement route as the Backend does.

import {
  afterAll,
  afterEach,
  beforeAll,
  describe,
  expect,
  it,
  mock,
  setSystemTime,
} from 'bun:test';
import {
  applyLiveAhoraPrefs,
  type LiveAhoraPrefs,
  type LiveAhoraPrefsOp,
  type LiveModule,
  type LiveNowResponse,
} from '@continuum/contracts';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { ApiError } from '@/lib/api/errors';
import { AHORA_PAUSE, AHORA_SCENE_NOW, ahoraScene, ahoraScenePlan } from '../__gallery__/ahora';

const COLD_IMPORT_TIMEOUT_MS = 30_000;
const BRAND_ID = '00000000-0000-4000-8000-00000000a110';

const posted: LiveAhoraPrefsOp[] = [];
let stored: LiveAhoraPrefs = { pins: [], demoted: {}, hidden: [] };

mock.module('@/lib/api/http', () => {
  const request = async ({
    path,
    method = 'GET',
    body,
  }: {
    path: string;
    method?: string;
    body?: { change: LiveAhoraPrefsOp };
  }) => {
    if (path === '/api/live/now/prefs' && method === 'POST' && body) {
      posted.push(body.change);
      if (body.change.op !== 'seen') {
        const { prefs, refused } = applyLiveAhoraPrefs(stored, body.change, Date.now());
        if (refused) throw new ApiError('refused', 409, undefined, { error: `ahora_${refused}` });
        stored = prefs;
      }
      return { prefs: stored };
    }
    throw new ApiError(`${method} ${path} is not served here`, 404);
  };
  return { request, http: { request } };
});
mock.module('next/navigation', () => ({
  useRouter: () => ({ push: () => {}, replace: () => {}, prefetch: () => {}, refresh: () => {} }),
  useSearchParams: () => new URLSearchParams(),
  usePathname: () => '',
  useParams: () => ({ locale: 'en' }),
}));
mock.module('../now/LiveModuleBody', () => ({
  LiveModuleBody: ({ module }: { module: LiveModule }) => <p>{module.title}</p>,
}));

let NowPanel: typeof import('../now/NowPanel').NowPanel;
let LiveContextProvider: typeof import('../shell/LiveContext').LiveContextProvider;
let foldModulesIntoCache: typeof import('@/lib/live/api').foldModulesIntoCache;
beforeAll(async () => {
  setSystemTime(new Date(AHORA_SCENE_NOW.morning));
  await (await import('@/components/live/archetypes')).preloadArchetypes();
  ({ NowPanel } = await import('../now/NowPanel'));
  // The scene's module bodies (the approval queue's among them) load before the first draw.
  await (await import('../now/NowPanel')).preloadCanvasRenderers(
    ahoraScenePlan('morning', 'en').modules,
  );
  ({ LiveContextProvider } = await import('../shell/LiveContext'));
  ({ foldModulesIntoCache } = await import('@/lib/live/api'));
}, COLD_IMPORT_TIMEOUT_MS);
afterEach(() => {
  cleanup();
  posted.length = 0;
  stored = { pins: [], demoted: {}, hidden: [] };
  setSystemTime(new Date(AHORA_SCENE_NOW.morning));
});
afterAll(() => setSystemTime());

const messages = Object.fromEntries(
  await Promise.all(
    (['common', 'dashboard'] as const).map(async (ns) => [
      ns,
      (await import(`../../../../messages/${ns}/en.json`)).default,
    ]),
  ),
) as Record<string, Record<string, string>>;

/** Now as the Backend serves it at 08:40, with Ahora's plan; `ahora: false` serves none. */
function servedNow({
  ahora = true,
  pause,
}: {
  ahora?: boolean;
  /** Paused for non-payment: the paused morning, as the Backend serves it to this reader. */
  pause?: 'you' | 'owner';
} = {}): LiveNowResponse {
  const { modules, order, plan } = ahoraScenePlan(pause ? 'paused' : 'morning', 'en');
  return {
    canvas: {
      id: '00000000-0000-4000-8000-0000000000a7',
      brandId: BRAND_ID,
      kind: 'now',
      name: 'Now',
      moduleIds: order,
      locked: false,
      turn: 2,
      createdAt: '2026-12-01T00:00:00.000Z',
      updatedAt: '2026-12-30T14:00:00.000Z',
    } as LiveNowResponse['canvas'],
    modules,
    ...(ahora ? { ahora: plan } : {}),
    ...(pause ? { pause: { ...AHORA_PAUSE, payer: pause } } : {}),
  };
}

function drawNow(initialNow: LiveNowResponse) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, staleTime: Number.POSITIVE_INFINITY } },
  });
  render(
    <QueryClientProvider client={client}>
      <NextIntlClientProvider locale="en" timeZone="UTC" messages={messages}>
        <LiveContextProvider value={{ brandId: BRAND_ID, canvasId: null, canvasLocked: false }}>
          <NowPanel initialNow={initialNow} />
        </LiveContextProvider>
      </NextIntlClientProvider>
    </QueryClientProvider>,
  );
  return client;
}

/** The Ahora sections on the page, top to bottom. */
const drawnSlots = () =>
  [...document.querySelectorAll('[data-section-kind="ahora"]')].map((section) =>
    (section.getAttribute('data-section') ?? '').replace('ahora:', ''),
  );

async function opened() {
  await waitFor(() => expect(drawnSlots().length).toBeGreaterThan(0));
}

function menuOf(slot: string) {
  const trigger = document.querySelector<HTMLElement>(`[data-slot-menu="${slot}"]`);
  if (!trigger) throw new Error(`no menu for ${slot}`);
  fireEvent.click(trigger);
  return screen.getByTestId('live-ahora-menu-content');
}

describe('Ahora on Now', () => {
  it('draws the served order, each slot titled, with «Nothing new» folded at the end', async () => {
    drawNow(servedNow());
    await opened();
    expect(drawnSlots()).toEqual([
      'waiting',
      'overnight',
      'pacing',
      'fading',
      'studio',
      'best',
      'planner',
      'organicWeek',
    ]);
    const labels = screen.getAllByTestId('live-canvas-section-label').map((h) => h.textContent);
    expect(labels.slice(0, 3)).toEqual(['Waiting on you', 'Overnight', 'Month pacing']);
    const quiet = screen.getByTestId('live-ahora-quiet');
    expect(within(quiet).getByText(/New from your competitors/)).toBeTruthy();
    expect(document.getElementById('live-ahora-line-competition')).not.toBeNull();
    // «Your questions» stays last, after the folded lines.
    const tail = document.querySelectorAll(
      '[data-testid="live-ahora-quiet"], [data-testid="live-now-personal-layer"]',
    );
    expect([...tail].map((part) => part.getAttribute('data-testid'))).toEqual([
      'live-ahora-quiet',
      'live-now-personal-layer',
    ]);
    expect(screen.queryByTestId('live-ahora-pill')).toBeNull();
    // A slot Ahora draws in its own place (approved S1) has no module frame of its own.
    for (const [slot, place, type] of [
      ['fading', 'live-ahora-fading', 'fading-creative-alert'],
      ['planner', 'live-ahora-planner', 'planner-week-glance'],
      ['organicWeek', 'live-ahora-organic-week', 'home-organic-week'],
    ]) {
      expect(
        document.querySelector(`[data-section="ahora:${slot}"] [data-testid="${place}"]`),
      ).not.toBeNull();
      expect(document.querySelector(`[data-module-type="${type}"]`)).toBeNull();
    }
    const failed = document.querySelector('[data-module-type="publish-failed-alert"]');
    expect(
      failed?.querySelector('[data-testid="live-module-title"]')?.className ?? '',
    ).not.toContain('sr-only');
  });

  it('a slot whose place cannot read its module draws the module as before, named once', async () => {
    const served = servedNow();
    const modules = served.modules.map((module) =>
      module.type === 'home-organic-week'
        ? ({ ...module, envelope: { ...module.envelope, data: { figures: [] } } } as LiveModule)
        : module,
    );
    drawNow({ ...served, modules });
    await opened();
    expect(screen.queryByTestId('live-ahora-organic-week')).toBeNull();
    // A module named like its slot leaves the visible name to the slot: said once.
    const week = document.querySelector('[data-module-type="home-organic-week"]');
    const named = week?.querySelector('[data-testid="live-module-title"]');
    expect(named?.textContent).toBe('Organic week');
    expect(named?.className).toContain('sr-only');
  });

  it('offers pin, move to the end and remove; «Waiting on you» cannot be removed', async () => {
    drawNow(servedNow());
    await opened();
    const fading = menuOf('fading');
    expect(within(fading).getByText('Pin to the top')).toBeTruthy();
    expect(within(fading).getByText('Move to the end')).toBeTruthy();
    expect(within(fading).getByText('Remove from Now')).toBeTruthy();
    fireEvent.keyDown(document.activeElement ?? document.body, { key: 'Escape' });
    await waitFor(() => expect(screen.queryByTestId('live-ahora-menu-content')).toBeNull());
    const waiting = menuOf('waiting');
    expect(within(waiting).queryByText('Remove from Now')).toBeNull();
  });

  it('takes a slot off for this reader, lists it to bring back, and brings it back', async () => {
    drawNow(servedNow());
    await opened();
    fireEvent.click(within(menuOf('fading')).getByTestId('live-ahora-hide'));
    await waitFor(() => expect(drawnSlots()).not.toContain('fading'));
    expect(posted[0]).toEqual({ op: 'hide', slot: 'fading' });
    const hidden = screen.getByTestId('live-ahora-hidden');
    expect(within(hidden).getByText('Ads wearing out')).toBeTruthy();

    fireEvent.click(within(hidden).getByTestId('live-ahora-restore'));
    await waitFor(() => expect(drawnSlots()).toContain('fading'));
    expect(posted.map((change) => change.op)).toEqual(['hide', 'seen', 'restore', 'seen']);
    expect(screen.queryByTestId('live-ahora-hidden')).toBeNull();
  });

  it('moves a pinned slot right under the summary at once', async () => {
    drawNow(servedNow());
    await opened();
    fireEvent.click(within(menuOf('organicWeek')).getByTestId('live-ahora-pin'));
    await waitFor(() => expect(drawnSlots().slice(0, 2)).toEqual(['waiting', 'organicWeek']));
    expect(posted[0]).toEqual({ op: 'pin', slot: 'organicWeek' });
    expect(screen.getAllByTestId('live-ahora-pinned').length).toBe(1);
  });

  it('holds its order while a slot starts talking, and the pill brings the new order', async () => {
    const client = drawNow(servedNow());
    await opened();
    const before = drawnSlots();

    // 09:30: a competitor launches; the read lands while the page is open.
    setSystemTime(new Date(AHORA_SCENE_NOW.pill));
    const later = ahoraScene('pill', 'en');
    const competition = later.modules.find((module) => module.type === 'competitor-new-ads-alert');
    await act(async () => {
      if (competition) foldModulesIntoCache(client, BRAND_ID, [{ ...competition, seq: 99 }]);
      await new Promise((resolve) => setTimeout(resolve, 50));
    });

    expect(drawnSlots()).toEqual(before);
    const pill = await screen.findByTestId('live-ahora-pill');
    expect(pill.textContent).toContain('1 new item above');

    fireEvent.click(pill);
    await waitFor(() => expect(drawnSlots().at(-1)).toBe('competition'));
    expect(screen.queryByTestId('live-ahora-pill')).toBeNull();
    expect(posted.at(-1)?.op).toBe('seen');
  });

  it('paused for non-payment: says since when, folds what is paid, and the owner can pay', async () => {
    drawNow(servedNow({ pause: 'you' }));
    await opened();
    const banner = screen.getByTestId('live-ahora-pause');
    expect(banner.textContent).toContain('Your paid features have been paused since Dec 26');
    expect(banner.textContent).toContain('Nothing was deleted');
    expect(within(banner).getByTestId('live-pause-pay').textContent).toBe('Update card');
    // What is free stays: what waits on you and the studio.
    expect(drawnSlots()).toEqual(['waiting', 'studio']);
    const paused = screen.getByTestId('live-ahora-paused');
    expect(within(paused).getByText('Month pacing')).toBeTruthy();
    expect(paused.querySelectorAll('[data-ahora-paused]').length).toBe(8);
    const watch = paused.querySelector('[data-ahora-paused="watch"]');
    expect(watch?.textContent).toBe(
      'Scout and Optimizer · have not watched your campaigns since Dec 26; your rules are kept',
    );
    // No paid figure on the page: the paid modules are not drawn at all.
    expect(document.querySelector('[data-module-type="paid-budget-pacing"]')).toBeNull();
    // A paid slot with nothing new is paused, not «Nothing new».
    expect(screen.queryByTestId('live-ahora-quiet')).toBeNull();
  });

  it('paused: no money and no percentage from a paid module anywhere on Ahora', async () => {
    const served = servedNow({ pause: 'you' });
    drawNow(served);
    await opened();
    const paid = served.modules.filter(
      (module) =>
        module.envelope.status === 'missing' && module.envelope.reasonCode === 'payment_required',
    );
    // Scout, Optimizer's night, pacing, the best pieces, the planner, the organic week, the market.
    expect(new Set(paid.map((module) => module.type))).toEqual(
      new Set([
        'watchman-paid-alert',
        'home-overnight',
        'paid-budget-pacing',
        'fading-creative-alert',
        'home-creative',
        'organic-top-posts',
        'planner-week-glance',
        'home-organic-week',
        'competitor-new-ads-alert',
      ]),
    );
    for (const module of paid)
      expect(document.querySelector(`[data-module-id="${module.id}"]`)).toBeNull();
    // The summary's figures are a paid read's too (spend, cost per result): folded to a line.
    expect(document.querySelector('[data-module-type="home-brief"]')).toBeNull();
    // «Tus preguntas» stays readable (approved S5: those answers were paid for); the rest is Ahora.
    const page = document.body.cloneNode(true) as HTMLElement;
    page.querySelector('[data-testid="live-now-personal-layer"]')?.remove();
    expect(page.textContent ?? '').not.toMatch(/\$\s?\d|\d\s?%|MXN/);
  });

  it('paused: each line says what waits, and the planner can still be read', async () => {
    drawNow(servedNow({ pause: 'you' }));
    await opened();
    const lineOf = (id: string) =>
      document.querySelector(`[data-ahora-paused="${id}"]`)?.textContent ?? null;
    expect(lineOf('best')).toBe('What worked best · your ads and posts are read again once paid');
    expect(lineOf('organicWeek')).toBe('Organic week · read again once paid');
    // The planner's line says how many posts wait, from the pause's own counts.
    expect(lineOf('planner')).toBe(
      'This week in the planner · 4 posts waiting' + 'See the planner (read only)',
    );
    const planner = document.querySelector('[data-ahora-paused="planner"] a');
    expect(planner?.getAttribute('href')).toContain('/organic?tab=planner');
    expect(lineOf('pacing')).toBe('Month pacing · your last read is kept and comes back once paid');
  });

  it('paused: the summary counts what the pause holds back, from the stored counts', async () => {
    drawNow(servedNow({ pause: 'you' }));
    await opened();
    const summary = screen.getByTestId('live-ahora-pause-summary');
    expect(within(summary).getByTestId('live-ahora-pause-summary-title').textContent).toBe(
      '4 posts this week will not go out until it is paid',
    );
    expect(
      within(summary)
        .getAllByTestId('live-ahora-pause-summary-figure')
        .map((figure) => figure.textContent),
    ).toEqual([
      'Posts waiting4Mon Dec 28 – Sun Jan 3',
      // The campaigns are as the last stored sync saw them, and say that day: never today's.
      'Unwatched campaigns3still running on Meta · read Dec 26',
      'Changes to approve5they apply once it is paid',
    ]);
    expect(summary.textContent).toContain(
      'Your ads keep running on Meta. What is paused is what Continuum does for you',
    );
  });

  it('paused with no counts read: no summary, and the planner line keeps its general note', async () => {
    const served = servedNow({ pause: 'you' });
    drawNow({ ...served, pause: { ...served.pause, summary: undefined } } as typeof served);
    await opened();
    expect(screen.queryByTestId('live-ahora-pause-summary')).toBeNull();
    expect(
      document
        .querySelector('[data-ahora-paused="planner"]')
        ?.textContent?.startsWith(
          'This week in the planner · what is scheduled waits until it is paid',
        ),
    ).toBe(true);
  });

  it('paused, for anyone on the team who is not the owner: told who can pay, no pay button', async () => {
    drawNow(servedNow({ pause: 'owner' }));
    await opened();
    const banner = screen.getByTestId('live-ahora-pause');
    expect(within(banner).queryByTestId('live-pause-pay')).toBeNull();
    expect(within(banner).getByTestId('live-ahora-pause-ask').textContent).toBe(
      'The account owner can update the card.',
    );
  });

  it('draws the canvas as before when the Backend served no plan (a client view)', async () => {
    drawNow(servedNow({ ahora: false }));
    await waitFor(() => expect(screen.getAllByTestId('live-cell').length).toBeGreaterThan(0));
    expect(drawnSlots()).toEqual([]);
    expect(screen.queryByTestId('live-ahora-quiet')).toBeNull();
    expect(screen.queryByTestId('live-ahora-pause')).toBeNull();
  });
});
