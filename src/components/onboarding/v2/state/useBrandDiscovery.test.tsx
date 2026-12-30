// What a screen gets from useBrandDiscovery, with the real providers and persistor around it.
// Faked: the Server Action (it merges as the server does), the session, and fetch.

import { afterEach, beforeEach, expect, spyOn, test } from 'bun:test';
import type { OnboardingEvidence } from '@continuum/contracts';
import { act, cleanup, waitFor } from '@testing-library/react';
import * as actions from '@/app/[locale]/onboarding/actions';
import {
  OnboardingProvider,
  useOnboarding,
} from '@/components/onboarding/providers/OnboardingContext';
import { ToastProvider } from '@/components/ui/ToastProvider';
import { render } from '@/i18n/__tests__/render';
import * as logos from '@/lib/onboarding/internalizeLogo';
import {
  createDefaultOnboardingState,
  mergeOnboardingState,
  type OnboardingState,
} from '@/lib/onboarding/state';
import * as client from '@/lib/supabase/client';
import { BackgroundJobsProvider } from './BackgroundJobsProvider';
import { JobPersistor } from './JobPersistor';
import { type BrandDiscovery, useBrandDiscovery } from './useBrandDiscovery';

type Post = { path: string; body: Record<string, unknown> | null };
type Fact = OnboardingEvidence['facts'][number];

const restorers: Array<() => void> = [];
let posts: Post[] = [];
/** Pushes frames into the newest open stream. */
let send: (...frames: string[]) => void = () => {};

const fact = (field: Fact['field'], value: string): Fact => ({
  id: `${field}:${value}`,
  field,
  value,
  basis: 'observed',
  source_ids: ['site'],
  quote: null,
});
const evidence = (seq: number, facts: Fact[], identity?: OnboardingEvidence['identity']) =>
  `id: ${seq}\ndata: ${JSON.stringify({
    kind: 'evidence',
    evidence: {
      revision: seq,
      usable: true,
      identity: identity ?? { status: 'resolved', candidates: [] },
      facts,
    },
  })}\n\n`;

beforeEach(() => {
  posts = [];
  let runs = 0;
  const fetchSpy = spyOn(globalThis, 'fetch').mockImplementation((async (
    url: string,
    init?: RequestInit,
  ) => {
    const path = new URL(String(url), 'http://local.test').pathname;
    posts.push({ path, body: init?.body ? JSON.parse(String(init.body)) : null });
    if (path.endsWith('/cancel')) {
      return Response.json({ run_id: 'run', status: 'failed', cancelled: true });
    }
    if (path.endsWith('/status')) {
      return Response.json({ runId: 'run-saved', status: 'running', lastSeq: 0 });
    }
    runs += 1;
    const id = path.endsWith('/events') ? 'run-saved' : `run-${runs}`;
    return new Response(
      new ReadableStream<Uint8Array>({
        start(controller) {
          const write = (text: string) => controller.enqueue(new TextEncoder().encode(text));
          write(`event: run\ndata: {"run_id":"${id}","reused":false}\n\n`);
          send = (...frames) => frames.forEach(write);
          init?.signal?.addEventListener('abort', () =>
            controller.error(new DOMException('Aborted', 'AbortError')),
          );
        },
      }),
      { status: 200 },
    );
  }) as unknown as typeof fetch);
  const logo = spyOn(logos, 'internalizeLogo').mockResolvedValue(null);
  restorers.push(
    () => fetchSpy.mockRestore(),
    () => logo.mockRestore(),
  );
});
afterEach(() => {
  cleanup();
  for (const restore of restorers.splice(0)) restore();
});

function open(initial: Partial<OnboardingState> = {}, signedIn = true) {
  let saved: OnboardingState = { ...createDefaultOnboardingState(), ...initial };
  const session = signedIn ? { user: { id: 'user-1' }, access_token: 'test' } : null;
  const auth = spyOn(client, 'createSupabaseBrowserClient').mockReturnValue({
    auth: { getSession: async () => ({ data: { session } }) },
  } as unknown as ReturnType<typeof client.createSupabaseBrowserClient>);
  const save = spyOn(actions, 'mutateOnboardingStateAction').mockImplementation(
    async (_brandId, patch) => {
      saved = mergeOnboardingState(saved, patch);
      return saved;
    },
  );
  restorers.push(
    () => auth.mockRestore(),
    () => save.mockRestore(),
  );
  let discovery: BrandDiscovery;
  let state: OnboardingState;
  function Screen() {
    discovery = useBrandDiscovery();
    state = useOnboarding().state;
    return <JobPersistor />;
  }
  render(
    <ToastProvider>
      <OnboardingProvider brandId="brand-1" initialState={saved}>
        <BackgroundJobsProvider>
          <Screen />
        </BackgroundJobsProvider>
      </OnboardingProvider>
    </ToastProvider>,
  );
  return { now: () => discovery, state: () => state, saved: () => saved };
}

const submit = (screen: ReturnType<typeof open>, text: string) =>
  act(async () => {
    await screen.now().submit({ text, fallbackName: 'My brand' });
  });
const arrive = (...frames: string[]) => act(async () => send(...frames));
const starts = () => posts.filter((post) => post.path.endsWith('/preview'));

test('shows and saves the first facts while the run is still going', async () => {
  const screen = open();
  await submit(screen, 'acme.com');
  await waitFor(() => expect(screen.saved().previewRequest?.runId).toBe('run-1'));
  expect(starts()[0].body?.read_sources).toBe(true);
  expect(screen.now()).toMatchObject({ status: 'running', usable: false, facts: [] });

  await arrive(evidence(1, [fact('name', 'Acme Solar'), fact('summary', 'Installs panels.')]));

  await waitFor(() => expect(screen.now().usable).toBe(true));
  expect(screen.now().status).toBe('running');
  expect(screen.now().facts.map((f) => f.value)).toEqual(['Acme Solar', 'Installs panels.']);
  await waitFor(() => expect(screen.saved().brand.overview).toBe('Installs panels.'));
});

test('a correction outlives the snapshots that come after it', async () => {
  const screen = open();
  await submit(screen, 'acme.com');
  await waitFor(() => expect(starts()).toHaveLength(1));
  await arrive(evidence(1, [fact('summary', 'Installs panels.')]));
  await waitFor(() => expect(screen.saved().brand.overview).toBe('Installs panels.'));

  await act(async () => screen.now().correct({ overview: 'We finance solar.' }));
  await arrive(evidence(2, [fact('summary', 'Sells roofs.'), fact('color', '#112233')]));

  await waitFor(() => expect(screen.saved().brand.colors).toEqual(['#112233']));
  expect(screen.saved().brand.overview).toBe('We finance solar.');
  expect(screen.now().facts.find((f) => f.field === 'summary')).toMatchObject({
    value: 'We finance solar.',
    basis: 'confirmed',
  });
});

test('a second submit leaves the first run behind', async () => {
  const screen = open();
  await submit(screen, 'old.com');
  await waitFor(() => expect(starts()).toHaveLength(1));
  await submit(screen, 'new.com');
  await waitFor(() => expect(screen.saved().previewRequest?.runId).toBe('run-2'));
  await arrive(evidence(1, [fact('name', 'New')]));
  await waitFor(() => expect(screen.now().facts[0]?.value).toBe('New'));
  expect(screen.saved().intake?.url).toBe('https://new.com/');
});

test('offers the candidates of an ambiguous name and saves neither until one is picked', async () => {
  const screen = open();
  await submit(screen, 'Luna');
  await waitFor(() => expect(starts()).toHaveLength(1));
  const candidate = (id: string, url: string) => ({
    id,
    name: `Luna ${id}`,
    url,
    image_url: null,
    source_id: 'site',
  });
  const bar = candidate('Bar', 'https://lunabar.com/');
  await arrive(
    evidence(1, [fact('summary', 'A bar.')], {
      status: 'ambiguous',
      candidates: [bar, candidate('Spa', 'https://lunaspa.com/')],
    }),
  );
  await waitFor(() => expect(screen.now().candidates).toHaveLength(2));
  expect(screen.saved().brand.overview).toBeNull();

  await act(async () => screen.now().chooseCandidate(bar));
  await waitFor(() => expect(starts()).toHaveLength(2));
  expect(screen.saved().intake).toMatchObject({ kind: 'website', url: 'https://lunabar.com/' });
  expect(screen.saved().brand.name).toBe('Luna Bar');
});

test('after a refresh picks the saved run up, and cancelling stops that run', async () => {
  const intake = {
    kind: 'website' as const,
    brand_name: 'Acme',
    url: 'https://acme.com/',
    description: null,
  };
  const screen = open({ intake, previewRequest: { inputKey: 'input:1', runId: 'run-saved' } });
  await act(async () => {
    void screen.now().resume();
  });
  await waitFor(() => expect(posts.some((p) => p.path.endsWith('/run-saved/events'))).toBe(true));
  expect(starts()).toHaveLength(0);

  await act(async () => screen.now().cancel());
  expect(posts.at(-1)?.path).toEndWith('/run-saved/cancel');
  expect(screen.now()).toMatchObject({ status: 'idle', error: null });
});

test('cancels the saved run even before it was picked up again', async () => {
  const screen = open({ previewRequest: { inputKey: 'input:1', runId: 'run-saved' } });
  await act(async () => screen.now().cancel());
  expect(posts.map((p) => p.path.split('/').at(-1))).toEqual(['cancel']);
});

test('an ended session is an error, not a run that never starts', async () => {
  const screen = open({}, false);
  await submit(screen, 'acme.com');
  await waitFor(() => expect(screen.now().status).toBe('error'));
  expect(screen.now().error).toBeTruthy();
  expect(starts()).toHaveLength(0);
});

test('refuses an empty answer without touching the draft', async () => {
  const screen = open();
  let result: unknown;
  await act(async () => {
    result = await screen.now().submit({ text: ' ', fallbackName: 'My brand' });
  });
  expect(result).toEqual({ ok: false, reason: 'empty' });
  expect(screen.saved().intake ?? null).toBeNull();
  expect(posts).toEqual([]);
});
