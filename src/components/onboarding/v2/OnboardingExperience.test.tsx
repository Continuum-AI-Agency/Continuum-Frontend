// The whole onboarding with its real providers, discovery, shell and screens.
// Faked: Server Actions, the session, the network, and the sheets that hold other products' UI.

import { afterEach, beforeEach, expect, mock, spyOn, test } from 'bun:test';
import {
  emptyStarterSlots,
  type OnboardingEvidence,
  type OnboardingStarterRun,
  STARTER_CREATIVE_SLOTS,
  type StarterReferences,
} from '@continuum/contracts';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import * as actions from '@/app/[locale]/onboarding/actions';
import * as horizonSession from '@/components/horizon/horizonSession';
import { ToastProvider } from '@/components/ui/ToastProvider';
import { render } from '@/i18n/__tests__/render';
import * as elements from '@/lib/ai-studio/elements';
import * as logos from '@/lib/onboarding/internalizeLogo';
import {
  createDefaultOnboardingState,
  mergeOnboardingState,
  type OnboardingState,
} from '@/lib/onboarding/state';
import * as supabase from '@/lib/supabase/client';

const push = mock((_path: string) => undefined);
// It reads window.location as it loads, which this DOM does not have.
const capture = mock((_event: string, _props: unknown) => {});
mock.module('posthog-js', () => ({ default: { capture } }));
mock.module('next/font/local', () => ({
  default: () => ({ className: 'font', style: { fontFamily: 'font' } }),
}));
mock.module('next/navigation', () => ({
  useRouter: () => ({ push, refresh() {}, replace() {}, prefetch() {}, back() {} }),
  usePathname: () => '/onboarding',
  useSearchParams: () => new URLSearchParams(),
  unstable_isUnrecognizedActionError: () => false,
}));
const saveLocale = mock(async (_locale: unknown, _scope: unknown) => ({ success: true as const }));
mock.module('@/i18n/actions', () => ({ setUiLocaleAction: saveLocale }));
mock.module('@/i18n/navigation', () => ({ useRouter: () => ({ refresh() {} }) }));
mock.module('./screens/IntegrationsScreen', () => ({ IntegrationsScreen: () => <p>Accounts</p> }));
mock.module('./OnboardingBrandSwitcher', () => ({ OnboardingBrandSwitcher: () => null }));
let materialFiles: File[] = [];
mock.module('./screens/BrandMaterials', () => ({
  BrandMaterials: ({ initialFiles, offerTeam }: { initialFiles: File[]; offerTeam: boolean }) => {
    materialFiles = initialFiles;
    return offerTeam ? <p>Want a second opinion?</p> : null;
  },
}));
const { OnboardingExperience } = await import('./OnboardingExperience');

const BRAND_ID = '00000000-0000-4000-8000-0000000000b2';
type Post = { method: string; path: string; body: Record<string, unknown> | null };
let posts: Post[] = [];
let send: (...frames: string[]) => void = () => {};
let endStream: () => void = () => {};
let starterRun: OnboardingStarterRun | null = null;
/** Answers a start instead of making a run. */
let refuseStart: (() => Response) | null = null;
let finishImmediately = false;
let runUnreadable = false;
let styles: StarterReferences['styles'] = [];
let references: StarterReferences['references'] = [];

const evidence = (
  seq: number,
  facts: Array<[OnboardingEvidence['facts'][number]['field'], string]>,
  identity: OnboardingEvidence['identity'] = { status: 'resolved', candidates: [] },
) =>
  `id: ${seq}\ndata: ${JSON.stringify({
    kind: 'evidence',
    evidence: {
      revision: seq,
      usable: true,
      identity,
      facts: facts.map(([field, value]) => ({
        id: `${field}:${value}`,
        field,
        value,
        basis: 'observed',
        source_ids: ['site'],
        quote: null,
      })),
    },
  })}\n\n`;

const newRun = (): OnboardingStarterRun => ({
  id: BRAND_ID,
  brandId: BRAND_ID,
  status: 'running',
  slots: emptyStarterSlots(),
  updatedAt: new Date().toISOString(),
  fundedBy: 'continuum',
});
/** A run that has ended, with these posts made. */
const endedRun = (made: readonly (typeof STARTER_CREATIVE_SLOTS)[number][]) => {
  const run = newRun();
  STARTER_CREATIVE_SLOTS.forEach((key, index) => {
    run.slots[key] = made.includes(key)
      ? {
          ...run.slots[key],
          status: 'ready',
          assetId: `00000000-0000-4000-8000-00000000000${index}`,
          quality: { sha256: 'a', score: 1, reason: 'Accepted' },
        }
      : { ...run.slots[key], status: 'failed', attempts: 2 };
  });
  return { ...run, status: made.length === 3 ? ('completed' as const) : ('partial' as const) };
};

beforeEach(() => {
  posts = [];
  capture.mockClear();
  window.sessionStorage.clear();
  materialFiles = [];
  starterRun = null;
  refuseStart = null;
  finishImmediately = false;
  runUnreadable = false;
  styles = [];
  references = [];
  push.mockClear();
  spyOn(elements, 'useSignedAssetUrls').mockImplementation((_brandId, ids) =>
    Object.fromEntries(ids.map((id) => [id, `https://cdn.test/${id}.png`])),
  );
  spyOn(horizonSession, 'openHorizonSession').mockReturnValue({ setActive() {}, dispose() {} });
  spyOn(logos, 'internalizeLogo').mockResolvedValue(null);
  spyOn(supabase, 'createSupabaseBrowserClient').mockReturnValue({
    auth: {
      getSession: async () => ({
        data: { session: { user: { id: 'user-1' }, access_token: 'test' } },
      }),
    },
  } as unknown as ReturnType<typeof supabase.createSupabaseBrowserClient>);
  spyOn(globalThis, 'fetch').mockImplementation((async (url: string, init?: RequestInit) => {
    const path = new URL(String(url), 'http://local.test').pathname;
    const method = init?.method ?? 'GET';
    posts.push({ method, path, body: init?.body ? JSON.parse(String(init.body)) : null });
    if (path === '/api/onboarding/brand-kit') return Response.json({ ok: true });
    if (path === '/api/onboarding/starter-kit/references') {
      return Response.json({
        brandId: BRAND_ID,
        previewRunId: null,
        revision: 'r1',
        references,
        unavailable: [],
        styles,
      } satisfies StarterReferences);
    }
    if (path === '/api/onboarding/starter-kit') {
      if (method === 'GET' && runUnreadable)
        return Response.json({ error: 'No.' }, { status: 503 });
      if (method === 'POST' && refuseStart) return refuseStart();
      if (method === 'POST') {
        const { onboardingChoiceId } = JSON.parse(String(init?.body));
        // The Backend's rule: posts asked for once are never made again for another confirmation.
        if (starterRun && starterRun.onboardingChoiceId !== onboardingChoiceId)
          return refusal(409, 'previews_already_requested')();
        starterRun ??= {
          ...(finishImmediately ? endedRun(STARTER_CREATIVE_SLOTS) : newRun()),
          onboardingChoiceId,
        };
      }
      return Response.json(starterRun);
    }
    if (path.endsWith('/status')) {
      return Response.json({ runId: 'run-saved', status: 'running', lastSeq: 0 });
    }
    if (!path.includes('/preview')) return new Response('null', { status: 404 });
    return new Response(
      new ReadableStream<Uint8Array>({
        start(controller) {
          const put = (text: string) => controller.enqueue(new TextEncoder().encode(text));
          put('event: run\ndata: {"run_id":"run-1","reused":false}\n\n');
          send = (...frames) => frames.forEach(put);
          endStream = () => controller.close();
          init?.signal?.addEventListener('abort', () =>
            controller.error(new DOMException('Aborted', 'AbortError')),
          );
        },
      }),
      { status: 200 },
    );
  }) as unknown as typeof fetch);
});
afterEach(() => {
  cleanup();
  mock.restore();
});

function open(initial: Partial<OnboardingState> = {}, planRequired = false, accountId = 'user-1') {
  let saved: OnboardingState = { ...createDefaultOnboardingState(), ...initial };
  spyOn(actions, 'mutateOnboardingStateAction').mockImplementation(async (_brandId, patch) => {
    saved = mergeOnboardingState(saved, patch);
    return saved;
  });
  spyOn(actions, 'resetOnboardingStateAction').mockImplementation(async () => {
    saved = { ...createDefaultOnboardingState(), onboardingChoiceId: null, onboardingChoice: null };
    return saved;
  });
  const launch = spyOn(actions, 'approveAndLaunchOnboardingAction').mockImplementation(
    async () => ({ success: true, data: saved }),
  );
  const approve = spyOn(actions, 'approveOnboardingAndStartAnalysisAction').mockResolvedValue({
    success: true,
    data: undefined,
  });
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <ToastProvider>
        <OnboardingExperience
          brandId={BRAND_ID}
          initialState={saved}
          accountId={accountId}
          accountEmail="duane@acme.test"
          planRequired={planRequired}
          staff={false}
        />
      </ToastProvider>
    </QueryClientProvider>,
  );
  return { saved: () => saved, launch, approve };
}

const heading = () => screen.getByRole('heading', { level: 1 }).textContent;
const give = (text: string) => {
  fireEvent.change(screen.getByLabelText(/^Your brand: a name/), { target: { value: text } });
  fireEvent.click(screen.getByRole('button', { name: 'Discover my brand' }));
};
const previews = () =>
  posts.filter((post) => post.method === 'POST' && post.path.endsWith('/preview'));
const starts = () =>
  posts.filter((post) => post.method === 'POST' && post.path === '/api/onboarding/starter-kit');
const savedBrand = (patch: Partial<OnboardingState> = {}): Partial<OnboardingState> => {
  const base = createDefaultOnboardingState();
  return {
    step: 5,
    brand: { ...base.brand, name: 'Café Luna', overview: 'Roasts coffee.' },
    ...patch,
  };
};

const press = async (name: string | RegExp) => {
  const button = await screen.findByRole('button', { name });
  // A confirmation saves the name and the choice in consecutive React transitions.
  await act(async () => {
    fireEvent.click(button);
  });
};
const sayYes = () => press('Yes, that’s us');
const loadImages = async () => {
  await screen.findByRole('list', { name: 'Your first posts' });
  for (const image of screen.getAllByRole('img', { name: /Promo|Brand values|Customer story/ }))
    fireEvent.load(image);
};
const enterButton = () =>
  screen.getByRole('button', { name: /Open my workspace|Choose a plan/ }) as HTMLButtonElement;
const refusal = (status: number, code?: string) => () =>
  Response.json({ error: 'Not this time.', code }, { status });

test('one answer opens the workspace, and posts start only after a yes and a choice', async () => {
  const page = open();
  expect(heading()).toBe('Where can we find your brand?');
  give('cafeluna.mx');
  await waitFor(() => expect(heading()).toContain('Getting to know'));
  await waitFor(() => expect(previews()).toHaveLength(1));
  expect(starts()).toHaveLength(0);

  await act(async () =>
    send(
      evidence(1, [
        ['name', 'Café Luna'],
        ['summary', 'Roasts coffee.'],
      ]),
    ),
  );

  await waitFor(() => expect(heading()).toBe('This is what we found'));
  expect(capture).toHaveBeenCalledWith('onboarding_first_finding', {
    duration_ms: expect.any(Number),
  });
  expect((screen.getByLabelText('What you do') as HTMLTextAreaElement).value).toBe(
    'Roasts coffee.',
  );
  expect(screen.queryByRole('button', { name: 'Create 3 posts without photos' })).toBeNull();
  await sayYes();
  await waitFor(() => expect(heading()).toBe('Now, your first posts'));
  expect(starts()).toHaveLength(0);

  await press('Create 3 posts without photos');
  await waitFor(() => expect(starts()).toHaveLength(1));
  expect(starts()[0]?.body).toEqual({
    brandId: BRAND_ID,
    inspiration: null,
    direction: { kind: 'skipped' },
    onboardingChoiceId: page.saved().onboardingChoiceId,
  });
  expect(page.saved().onboardingChoiceId).toBeString();
  await waitFor(() => expect(screen.getByRole('list', { name: 'Your first posts' })).toBeTruthy());
  expect(page.saved().step).toBe(5);
  expect(screen.queryByText(/Step \d/)).toBeNull();
});

test('time to a post starts at the request and counts loaded images once', async () => {
  finishImmediately = true;
  open(savedBrand());
  await sayYes();
  await press('Create 3 posts without photos');
  await screen.findByRole('list', { name: 'Your first posts' });
  const count = (name: string) => capture.mock.calls.filter(([event]) => event === name).length;
  expect(count('onboarding_first_post_loaded')).toBe(0);
  fireEvent.load(screen.getByRole('img', { name: 'Promo' }));
  await screen.findByText('Your first post is ready');
  expect(count('onboarding_first_post_loaded')).toBe(1);
  expect(count('onboarding_all_posts_loaded')).toBe(0);
  await loadImages();
  await screen.findByText('Your posts are ready');
  expect(count('onboarding_first_post_loaded')).toBe(1);
  expect(count('onboarding_all_posts_loaded')).toBe(1);
});

test('a private brand needs no website, no account and no team to go in', async () => {
  const page = open(savedBrand());
  await sayYes();
  await press('Create 3 posts without photos');
  await screen.findByRole('list', { name: 'Your first posts' });
  expect(screen.queryByText('Want a second opinion?')).toBeNull();
  expect(screen.queryByRole('button', { name: /Open my workspace|Choose a plan/ })).toBeNull();
  cleanup();

  // Another visit, once they are made.
  starterRun = {
    ...endedRun(STARTER_CREATIVE_SLOTS),
    onboardingChoiceId: page.saved().onboardingChoiceId ?? undefined,
  };
  const later = open(page.saved());
  await loadImages();
  await waitFor(() => expect(enterButton().disabled).toBe(false));
  expect(screen.getByText('Want a second opinion?')).toBeTruthy();
  expect(later.launch).not.toHaveBeenCalled();
  expect(push).not.toHaveBeenCalled();
  fireEvent.click(enterButton());
  await waitFor(() => expect(push).toHaveBeenCalledWith('/dashboard/starter-kit'));
  expect(later.launch).toHaveBeenCalledTimes(1);
  expect(starts()).toHaveLength(1);
});

test('checkout comes after the posts were on screen, when the brand has no product', async () => {
  starterRun = endedRun(STARTER_CREATIVE_SLOTS);
  const page = open(savedBrand(), true);
  await screen.findByRole('list', { name: 'Your first posts' });
  expect(screen.queryByText('Want a second opinion?')).toBeNull();
  expect(screen.queryByRole('button', { name: /Open my workspace|Choose a plan/ })).toBeNull();
  await loadImages();
  await waitFor(() => expect(enterButton().disabled).toBe(false));
  expect(screen.getByText('Want a second opinion?')).toBeTruthy();
  expect(page.approve).not.toHaveBeenCalled();
  fireEvent.click(enterButton());
  await waitFor(() => expect(heading()).toBe('Choose your plan'));
  expect(page.approve).toHaveBeenCalledTimes(1);
  expect(page.launch).not.toHaveBeenCalled();
  expect(push).not.toHaveBeenCalled();
  expect(page.saved().step).toBe(8);
});

test('posts asked for on another device are shown: no question, no second start', async () => {
  starterRun = newRun();
  open(savedBrand());
  await screen.findByRole('list', { name: 'Your first posts' });
  expect(screen.queryByRole('button', { name: 'Yes, that’s us' })).toBeNull();
  expect(screen.queryByRole('button', { name: 'Create 3 posts without photos' })).toBeNull();
  expect(starts()).toHaveLength(0);
});

/** What another device has: the saved draft, and nothing this tab kept. */
const onAnotherDevice = (saved: OnboardingState) => {
  cleanup();
  window.sessionStorage.clear();
  return open(saved);
};

test('a yes is there on another device, for the same business and account only', async () => {
  const page = open(savedBrand());
  await sayYes();
  await screen.findByRole('button', { name: 'Create 3 posts without photos' });
  await waitFor(() => expect(page.saved().onboardingChoiceId).toBeString());
  onAnotherDevice(page.saved());
  expect(await screen.findByRole('button', { name: 'Create 3 posts without photos' })).toBeTruthy();
  cleanup();

  open(savedBrand(), false, 'user-2');
  expect(await screen.findByRole('button', { name: 'Yes, that’s us' })).toBeTruthy();
  cleanup();

  const { brand } = page.saved();
  open({ ...page.saved(), brand: { ...brand, website: 'https://other.mx/' } });
  expect(await screen.findByRole('button', { name: 'Yes, that’s us' })).toBeTruthy();
  expect(screen.queryByRole('button', { name: 'Create 3 posts without photos' })).toBeNull();
  expect(starts()).toHaveLength(0);
});

test('a chosen style is sent with the revision it was offered in, and is there on another device', async () => {
  styles = [
    { style: 'people', basis: null },
    { style: 'graphic', basis: null },
  ];
  const page = open(savedBrand());
  await sayYes();
  fireEvent.click(await screen.findByRole('radio', { name: 'People' }));
  await waitFor(() => expect(page.saved().onboardingChoice?.direction).toBeTruthy());
  onAnotherDevice(page.saved());
  await waitFor(() =>
    expect(screen.getByRole('radio', { name: 'People' }).getAttribute('aria-checked')).toBe('true'),
  );
  await press('Create 3 posts');
  await waitFor(() => expect(starts()).toHaveLength(1));
  expect(starts()[0]?.body).toMatchObject({
    direction: { kind: 'style', style: 'people' },
    directionRevision: 'r1',
    onboardingChoiceId: page.saved().onboardingChoiceId,
  });
});

const photo = (id: string): StarterReferences['references'][number] => ({
  id: `library:${id}`,
  source: 'library',
  imageUrl: `https://cdn.test/${id}.png?token=secret`,
  sourceUrl: null,
  title: id,
  publishedAt: null,
});
const photoTile = (id: string) => screen.findByRole('button', { name: new RegExp(`: ${id}$`) });

test('photos picked quickly are all kept, saved as ids only, and restored elsewhere', async () => {
  references = [photo('cup'), photo('roaster'), photo('beans')];
  const page = open(savedBrand());
  await sayYes();
  for (const id of ['cup', 'roaster', 'beans']) fireEvent.click(await photoTile(id));
  const wanted = ['library:cup', 'library:roaster', 'library:beans'];
  await waitFor(() =>
    expect(page.saved().onboardingChoice?.direction).toEqual({
      kind: 'references',
      referenceIds: wanted,
    }),
  );
  expect(JSON.stringify(page.saved())).not.toContain('cdn.test');
  // First, then only the last of the picks made while it was being saved.
  const saves = spyOn(actions, 'mutateOnboardingStateAction').mock.calls;
  expect(saves.filter(([, patch]) => patch.chooseDirection).length).toBeLessThanOrEqual(3);

  onAnotherDevice(page.saved());
  for (const id of ['cup', 'roaster', 'beans'])
    expect((await photoTile(id)).getAttribute('aria-pressed')).toBe('true');
  expect(starts()).toHaveLength(0);
});

test('starting over never shows or remakes the posts of the business before', async () => {
  const page = open(savedBrand());
  await sayYes();
  await press('Create 3 posts without photos');
  await screen.findByRole('list', { name: 'Your first posts' });
  const before = page.saved().onboardingChoiceId;

  await press('Start over');
  await press('Yes, start over');
  await waitFor(() => expect(heading()).toBe('Where can we find your brand?'));
  give('solpan.mx');
  await waitFor(() => expect(previews()).toHaveLength(1));
  await act(async () =>
    send(
      evidence(1, [
        ['name', 'Sol Pan'],
        ['summary', 'Bakes bread.'],
      ]),
    ),
  );
  await sayYes();
  await screen.findByText(/free first posts were already used/);
  expect(page.saved().onboardingChoiceId).not.toBe(before);
  expect(screen.queryByRole('list', { name: 'Your first posts' })).toBeNull();
  expect(screen.queryByRole('button', { name: 'Create 3 posts without photos' })).toBeNull();
  expect(starts()).toHaveLength(1);

  // The same on another device, and going on is their own press.
  const later = onAnotherDevice({ ...page.saved(), intake: null });
  expect(screen.queryByRole('list', { name: 'Your first posts' })).toBeNull();
  await press('Yes, that’s us');
  await press('Continue without posts');
  await waitFor(() => expect(later.launch).toHaveBeenCalledTimes(1));
  expect(starts()).toHaveLength(1);
});

test('a yes that was not saved asks again and starts nothing', async () => {
  const page = open(savedBrand());
  spyOn(actions, 'mutateOnboardingStateAction').mockImplementation(async (_brandId, patch) => {
    if (patch.confirmBusiness) throw new Error('offline');
    return mergeOnboardingState(page.saved(), patch);
  });
  await sayYes();
  expect(await screen.findByRole('button', { name: 'Yes, that’s us' })).toBeTruthy();
  await waitFor(() =>
    expect(screen.queryByRole('button', { name: 'Create 3 posts without photos' })).toBeNull(),
  );
  expect(starts()).toHaveLength(0);
});

test('a tab left open while another one started over spends nothing', async () => {
  const page = open(savedBrand());
  await sayYes();
  await screen.findByRole('button', { name: 'Create 3 posts without photos' });
  await waitFor(() => expect(page.saved().onboardingChoiceId).toBeString());
  spyOn(actions, 'mutateOnboardingStateAction').mockImplementation(async (_brandId, patch) =>
    mergeOnboardingState(
      { ...page.saved(), onboardingChoiceId: null, onboardingChoice: null },
      patch,
    ),
  );
  await press('Create 3 posts without photos');
  expect(await screen.findByRole('button', { name: 'Yes, that’s us' })).toBeTruthy();
  expect(starts()).toHaveLength(0);
});

test('without a sponsor the reason is shown and the customer goes on without posts', async () => {
  refuseStart = refusal(409, 'sponsorship_used');
  const page = open(savedBrand(), true);
  await sayYes();
  expect(screen.queryByRole('button', { name: 'Continue without posts' })).toBeNull();
  await press('Create 3 posts without photos');
  expect(await screen.findByRole('alert')).toBeTruthy();
  await press('Continue without posts');
  await waitFor(() => expect(heading()).toBe('Choose your plan'));
  expect(page.approve).toHaveBeenCalledTimes(1);
});

test('an outdated choice is made again, and is no reason to go on without posts', async () => {
  refuseStart = refusal(409, 'direction_stale');
  open(savedBrand());
  await sayYes();
  await press('Create 3 posts without photos');
  await screen.findByText(/^Your photos or brand details changed/);
  expect(screen.queryByRole('button', { name: 'Continue without posts' })).toBeNull();
});

test('a start whose answer was lost shows the run it made instead of starting again', async () => {
  refuseStart = () => {
    const { onboardingChoiceId } = starts()[0]?.body as { onboardingChoiceId: string };
    starterRun = { ...newRun(), onboardingChoiceId };
    return refusal(503)();
  };
  open(savedBrand());
  await sayYes();
  await press('Create 3 posts without photos');
  expect(await screen.findByRole('list', { name: 'Your first posts' })).toBeTruthy();
  expect(starts()).toHaveLength(1);
});

test('when some posts did not finish, going on is a choice of its own', async () => {
  starterRun = endedRun(['creative_product']);
  const page = open(savedBrand());
  await loadImages();
  expect(await screen.findByText(/^1 of 3 ready. The rest didn’t finish/)).toBeTruthy();
  expect(screen.queryByRole('button', { name: /Open my workspace|Choose a plan/ })).toBeNull();
  await press('Continue with what’s ready');
  await waitFor(() => expect(page.launch).toHaveBeenCalledTimes(1));
});

test('images that do not load hold nobody back', async () => {
  starterRun = endedRun(STARTER_CREATIVE_SLOTS);
  open(savedBrand());
  await screen.findByRole('list', { name: 'Your first posts' });
  for (const image of screen.getAllByRole('img', { name: /Promo|Brand values|Customer story/ }))
    fireEvent.error(image);
  expect(await screen.findByRole('button', { name: 'Continue without posts' })).toBeTruthy();
});

test('a run that stopped moving can be left behind', async () => {
  starterRun = { ...newRun(), updatedAt: '2026-01-01T00:00:00Z' };
  const page = open(savedBrand());
  expect(await screen.findByText(/taking longer than usual/)).toBeTruthy();
  await press('Continue without posts');
  await waitFor(() => expect(page.launch).toHaveBeenCalledTimes(1));
  expect(starts()).toHaveLength(0);
});

test('while it is unknown whether posts were made, none are offered and nobody is stuck', async () => {
  runUnreadable = true;
  open(savedBrand());
  await sayYes();
  expect(await screen.findByRole('button', { name: 'Continue without posts' })).toBeTruthy();
  expect(screen.queryByRole('button', { name: 'Create 3 posts without photos' })).toBeNull();
  finishImmediately = false;
  runUnreadable = false;
  await press('Try again');
  expect(await screen.findByRole('button', { name: 'Create 3 posts without photos' })).toBeTruthy();
  expect(starts()).toHaveLength(0);
});

test('looking back at the details keeps them editable, and waits for what is not saved', async () => {
  const page = open(savedBrand());
  await sayYes();
  await press('Back to my details');
  const field = await screen.findByLabelText('What you do');
  let finishSave = () => {};
  const saving = new Promise<void>((resolve) => {
    finishSave = resolve;
  });
  spyOn(actions, 'mutateOnboardingStateAction').mockImplementation(async (_brandId, patch) => {
    await saving;
    return mergeOnboardingState(page.saved(), patch);
  });
  fireEvent.change(field, { target: { value: 'We import coffee.' } });
  fireEvent.blur(field);
  await press('Choose what to show');
  expect(screen.queryByRole('button', { name: 'Create 3 posts without photos' })).toBeNull();
  await act(async () => finishSave());
  expect(await screen.findByRole('button', { name: 'Create 3 posts without photos' })).toBeTruthy();
  expect(starts()).toHaveLength(0);
});

test('with nothing to read and nothing written, the customer can still go on', async () => {
  const page = open({ ...savedBrand(), brand: createDefaultOnboardingState().brand });
  await press('Continue without posts');
  await waitFor(() => expect(page.launch).toHaveBeenCalledTimes(1));
});

test('businesses that share a name are offered, and nothing is made until one is chosen', async () => {
  open();
  give('Luna');
  await waitFor(() => expect(previews()).toHaveLength(1));
  const candidate = (id: string) => ({
    id,
    name: `Luna ${id}`,
    url: `https://luna${id}.com/`,
    image_url: null,
    source_id: 'site',
  });
  await act(async () =>
    send(
      evidence(1, [['name', 'Luna']], {
        status: 'ambiguous',
        candidates: [candidate('bar'), candidate('spa')],
      }),
    ),
  );
  const choice = await screen.findByRole('button', { name: /Luna bar/ });
  expect(starts()).toHaveLength(0);
  fireEvent.click(choice);
  await waitFor(() => expect(previews()).toHaveLength(2));
  await waitFor(() => expect(screen.queryByRole('button', { name: /Luna spa/ })).toBeNull());
});

test('when none of the businesses is right, the name already given can be kept', async () => {
  const page = open();
  give('Luna');
  await waitFor(() => expect(previews()).toHaveLength(1));
  await act(async () =>
    send(
      evidence(1, [['summary', 'A cocktail bar.']], {
        status: 'ambiguous',
        candidates: [
          {
            id: 'bar',
            name: 'Luna bar',
            url: 'https://lunabar.com/',
            image_url: null,
            source_id: 'site',
          },
          {
            id: 'spa',
            name: 'Luna spa',
            url: 'https://lunaspa.com/',
            image_url: null,
            source_id: 'site',
          },
        ],
      }),
    ),
  );
  const keep = await screen.findByRole('button', { name: 'None of these. Keep Luna' });
  expect(keep.closest('ul')).toBeNull();
  const field = screen.getByLabelText('What you do');
  fireEvent.focus(field);
  fireEvent.change(field, { target: { value: 'We roast and import specialty coffee.' } });
  fireEvent.blur(field);
  await waitFor(() => expect(page.saved().correctedFields).toEqual(['overview']));
  expect(page.saved().brand.name).toBe('Luna');
  expect(starts()).toHaveLength(0);

  fireEvent.click(keep);
  await waitFor(() => expect(page.saved().correctedFields).toContain('name'));
  expect(starts()).toHaveLength(0);
  await sayYes();
  await press('Create 3 posts without photos');
  await waitFor(() => expect(starts()).toHaveLength(1));
  expect(screen.queryByRole('button', { name: /Luna bar/ })).toBeNull();
  expect(screen.queryByRole('button', { name: /Keep Luna/ })).toBeNull();
  expect(page.saved().brand.name).toBe('Luna');
  expect(page.saved().brand.overview).toBe('We roast and import specialty coffee.');
  expect(JSON.stringify(page.saved())).not.toMatch(/lunabar|lunaspa|cocktail/);
  expect(previews()).toHaveLength(1);
});

test('a correction is saved as the customer’s own', async () => {
  const page = open(savedBrand());
  const field = await screen.findByLabelText('What you do');
  fireEvent.focus(field);
  fireEvent.change(field, { target: { value: 'We import coffee.' } });
  fireEvent.blur(field);
  await waitFor(() => expect(page.saved().brand.overview).toBe('We import coffee.'));
  expect(page.saved().correctedFields).toContain('overview');
});

test('going in while the brand is still being read waits instead of being refused', async () => {
  starterRun = endedRun(STARTER_CREATIVE_SLOTS);
  const page = open();
  give('cafeluna.mx');
  await waitFor(() => expect(previews()).toHaveLength(1));
  await loadImages();
  await waitFor(() => expect(enterButton().disabled).toBe(false));
  expect(screen.getByText('Want a second opinion?')).toBeTruthy();
  fireEvent.click(enterButton());
  await screen.findByText(/as soon as we finish reading/);
  expect(page.launch).not.toHaveBeenCalled();
  expect(
    (screen.getByRole('button', { name: 'Finishing up…' }) as HTMLButtonElement).disabled,
  ).toBe(true);
  endStream();
});

const driveFile: OnboardingState['documents'][number] = {
  id: 'doc-1',
  name: 'Brand guide.pdf',
  source: 'google-drive',
  createdAt: '2026-12-29T00:00:00.000Z',
  status: 'ready',
};

test('a Drive file alone starts the reading, also after a reload before starting', async () => {
  const page = open({ documents: [driveFile] });
  expect(heading()).toBe('Where can we find your brand?');
  fireEvent.click(screen.getByRole('button', { name: 'Discover my brand' }));
  await waitFor(() => expect(previews()).toHaveLength(1));
  expect(page.saved().intake).toMatchObject({ kind: 'documents', url: null });
  expect(page.saved().brand.website ?? null).toBeNull();
  await waitFor(() => expect(heading()).toContain('Getting to know'));
});

test('a description with no website is read and kept in the customer’s words', async () => {
  const page = open();
  give('We roast coffee in Oaxaca for home baristas. No website yet.');
  await waitFor(() => expect(previews()).toHaveLength(1));
  expect(page.saved().intake).toMatchObject({
    kind: 'description',
    url: null,
    description: 'We roast coffee in Oaxaca for home baristas. No website yet.',
  });
});

test('files given with the first answer reach the uploader', async () => {
  open();
  const file = new File(['guide'], 'guide.pdf', { type: 'application/pdf' });
  fireEvent.change(document.querySelector('input[type="file"]') as HTMLInputElement, {
    target: { files: [file] },
  });
  give('Café Luna');
  await waitFor(() => expect(materialFiles).toEqual([file]));
});

test('a saved run is picked up again, not started twice', async () => {
  const intake = {
    kind: 'website' as const,
    brand_name: 'Café Luna',
    url: 'https://cafeluna.mx/',
    description: null,
  };
  const { intakeInputKey } = await import('@/lib/onboarding/intake');
  const state = { ...createDefaultOnboardingState(), ...savedBrand({ intake }) };
  open({ ...state, previewRequest: { inputKey: await intakeInputKey(state), runId: 'run-saved' } });
  await waitFor(() => expect(posts.some((post) => post.path.includes('run-saved'))).toBe(true));
  expect(previews()).toHaveLength(0);
});

const box = () => screen.getByLabelText(/^Your brand: a name/) as HTMLTextAreaElement;
const newBrand = () => ({
  brand: { ...createDefaultOnboardingState().brand, name: "duane's Brand" },
});

test('a new brand opens empty: no made-up name, no guessed address', () => {
  open(newBrand());
  expect(box().value).toBe('');
  expect(document.body.textContent).not.toContain("duane's Brand");
});

test('a name the customer confirmed is kept, even if it looks like ours', async () => {
  const named = savedBrand();
  open({
    ...named,
    brand: { ...createDefaultOnboardingState().brand, overview: 'Shoes.', name: "duane's Brand" },
    correctedFields: ['name'],
  });
  expect(await screen.findByDisplayValue("duane's Brand")).toBeTruthy();
});

test('what was typed comes back after a refresh, for the same account only', async () => {
  open();
  fireEvent.change(box(), { target: { value: 'Café Lu' } });
  cleanup();
  open({}, false, 'user-2');
  expect(box().value).toBe('');
  cleanup();
  open();
  expect(box().value).toBe('Café Lu');
  fireEvent.click(screen.getByRole('button', { name: 'Discover my brand' }));
  await waitFor(() => expect(previews()).toHaveLength(1));
  await waitFor(() => expect(window.sessionStorage.length).toBe(0));
});

test('accounts can be connected from the first screen, and do not have to be', async () => {
  open();
  fireEvent.click(screen.getByRole('button', { name: /Connect accounts.*Optional/ }));
  expect(await screen.findByRole('region', { name: 'Connect accounts' })).toBeTruthy();
});

test('the language is changed from the header, for the account', async () => {
  open();
  fireEvent.click(screen.getByRole('button', { name: 'Change language (EN)' }));
  fireEvent.click(await screen.findByRole('radio', { name: 'Español' }));
  await waitFor(() => expect(saveLocale).toHaveBeenCalledWith('es', 'account'));
});

test('with files attached and not sent, the language waits and says why', async () => {
  saveLocale.mockClear();
  open();
  fireEvent.change(document.querySelector('input[type="file"]') as HTMLInputElement, {
    target: { files: [new File(['guide'], 'guide.pdf', { type: 'application/pdf' })] },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Change language (EN)' }));
  expect(await screen.findByText(/^Send or remove your files/)).toBeTruthy();
  expect(screen.queryByRole('radio')).toBeNull();
  expect(screen.getByText('guide.pdf')).toBeTruthy();

  fireEvent.click(screen.getByRole('button', { name: /guide.pdf/, hidden: true }));
  // Pressing outside the menu closed it.
  await waitFor(() => expect(screen.queryByText(/^Send or remove your files/)).toBeNull());
  await waitFor(() => expect(screen.queryByRole('radio')).toBeNull());
  fireEvent.click(screen.getByRole('button', { name: 'Change language (EN)' }));
  fireEvent.click(await screen.findByRole('radio', { name: 'Español' }));
  await waitFor(() => expect(saveLocale).toHaveBeenCalledWith('es', 'account'));
});

test('nothing is called saved before the first answer', () => {
  open(newBrand());
  expect(screen.queryByText('Saved')).toBeNull();
});

test('text not sent yet is never called saved', async () => {
  open(savedBrand());
  expect(await screen.findByText('Saved')).toBeTruthy();
  fireEvent.change(screen.getByLabelText('What you do'), { target: { value: 'We import' } });
  await waitFor(() => expect(screen.queryByText('Saved')).toBeNull());
});
