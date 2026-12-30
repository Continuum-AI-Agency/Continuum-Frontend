// The review screen with its real provider, drafts and fields. Faked: Server Actions, the session
// and the network.

import { afterEach, beforeEach, expect, mock, spyOn, test } from 'bun:test';
import type { OnboardingConversationRequest, OnboardingEvidenceFact } from '@continuum/contracts';
import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import * as actions from '@/app/[locale]/onboarding/actions';
import {
  OnboardingProvider,
  useOnboarding,
} from '@/components/onboarding/providers/OnboardingContext';
import { ToastProvider } from '@/components/ui/ToastProvider';
import { render } from '@/i18n/__tests__/render';
import { factsWithCorrections } from '@/lib/onboarding/brandEvidence';
import {
  createDefaultOnboardingState,
  mergeOnboardingState,
  type OnboardingState,
} from '@/lib/onboarding/state';
import * as supabase from '@/lib/supabase/client';
import { DraftProvider } from '../drafts';
import { emptyBuckets } from '../state/agentPreview';
import type { BrandDiscovery } from '../state/useBrandDiscovery';

mock.module('posthog-js', () => ({ default: { capture() {} } }));
mock.module('next/font/local', () => ({
  default: () => ({ className: 'font', style: { fontFamily: 'font' } }),
}));
mock.module('next/navigation', () => ({
  useRouter: () => ({ push() {}, refresh() {}, replace() {}, prefetch() {}, back() {} }),
  usePathname: () => '/onboarding',
  useSearchParams: () => new URLSearchParams(),
  unstable_isUnrecognizedActionError: () => false,
}));
const { BrandReviewScreen } = await import('../screens/BrandReviewScreen');

const BRAND_ID = '00000000-0000-4000-8000-0000000000b2';
const RUN_ID = '00000000-0000-4000-8000-0000000000c3';
const SUGGESTED = 'Roasts coffee and sells it wholesale.';

const facts: OnboardingEvidenceFact[] = [
  {
    id: 'summary:1',
    field: 'summary',
    value: 'Roasts coffee.',
    basis: 'observed',
    source_ids: ['site'],
    quote: 'We roast in Oaxaca',
  },
  {
    id: 'audience:1',
    field: 'audience',
    value: 'Home baristas',
    basis: 'inferred',
    source_ids: ['site'],
    quote: null,
  },
];

let turns: OnboardingConversationRequest[] = [];
let respond: (turn: OnboardingConversationRequest) => Response | Promise<Response>;
const answer = (turn: OnboardingConversationRequest) =>
  Response.json({
    requestId: turn.requestId,
    runId: turn.runId,
    evidenceRevision: turn.evidenceRevision,
    observation: 'Your site only mentions roasting.',
    question: 'Who buys wholesale from you?',
    suggestion: { field: 'summary', value: SUGGESTED, basis: 'customer' },
    sources: [{ factId: 'summary:1', quote: 'We roast' }],
  });
const refuse = (status: number, code: string) => () =>
  Response.json({ error: 'No.', code }, { status });

beforeEach(() => {
  turns = [];
  respond = answer;
  window.sessionStorage.clear();
  spyOn(supabase, 'createSupabaseBrowserClient').mockReturnValue({
    auth: {
      getSession: async () => ({
        data: { session: { user: { id: 'user-1' }, access_token: 'test' } },
      }),
    },
  } as unknown as ReturnType<typeof supabase.createSupabaseBrowserClient>);
  spyOn(globalThis, 'fetch').mockImplementation((async (_url: string, init?: RequestInit) => {
    const turn = JSON.parse(String(init?.body)) as OnboardingConversationRequest;
    turns.push(turn);
    return respond(turn);
  }) as unknown as typeof fetch);
});
afterEach(() => {
  cleanup();
  mock.restore();
});

type Options = {
  discovery?: Partial<BrandDiscovery>;
  name?: string | null;
  candidates?: BrandDiscovery['candidates'];
  confirmed?: boolean;
  runId?: string | null;
};

function Review({
  discovery,
  name,
  candidates = [],
  confirmed,
  runId = RUN_ID,
  onConfirm,
}: Options & { onConfirm: () => void }) {
  const { state, updateState } = useOnboarding();
  const evidence = {
    revision: 3,
    usable: true,
    identity: { status: 'resolved' as const, candidates: [] },
    facts,
  };
  const nothing = async () => {};
  const unused = async () => ({ ok: false as const, reason: 'empty' as const });
  return (
    <BrandReviewScreen
      discovery={{
        status: 'done',
        error: null,
        usable: true,
        facts: factsWithCorrections(evidence, state),
        sources: [{ id: 'site', kind: 'website', url: 'https://cafeluna.mx/', status: 'ready' }],
        candidates,
        skippedDocumentIds: [],
        buckets: { ...emptyBuckets(), runId, evidence },
        submit: unused,
        add: unused,
        resume: nothing,
        retry: nothing,
        cancel: nothing,
        correct: (brand) => updateState({ origin: 'customer', brand }),
        chooseCandidate: nothing,
        ...discovery,
      }}
      name={name === undefined ? state.brand.name : name}
      fallbackName="Untitled brand"
      candidates={candidates}
      onAdd={unused}
      confirmed={confirmed}
      onConfirm={onConfirm}
    />
  );
}

function open(options: Options = {}) {
  const base = createDefaultOnboardingState();
  let saved: OnboardingState = {
    ...base,
    brand: { ...base.brand, name: 'Café Luna', overview: 'Roasts coffee.' },
  };
  const save = spyOn(actions, 'mutateOnboardingStateAction').mockImplementation(
    async (_brandId, patch) => {
      saved = mergeOnboardingState(saved, patch);
      return saved;
    },
  );
  const onConfirm = mock(() => {});
  const ui = (next: Options) => (
    <ToastProvider>
      <OnboardingProvider brandId={BRAND_ID} initialState={saved}>
        <DraftProvider scope="test:" onUnsaved={() => {}}>
          <Review {...next} onConfirm={onConfirm} />
        </DraftProvider>
      </OnboardingProvider>
    </ToastProvider>
  );
  const view = render(ui(options));
  return { saved: () => saved, save, onConfirm, show: (next: Options) => view.rerender(ui(next)) };
}

const button = (name: string | RegExp) => screen.getByRole('button', { name });
const yes = () => fireEvent.click(button('Yes, that’s us'));
const tell = (words: string) => {
  fireEvent.click(button('Not quite'));
  fireEvent.change(screen.getByLabelText('What should we change?'), { target: { value: words } });
  fireEvent.click(button('Send'));
};

test('we say who they are and where it comes from, without a request', () => {
  open();
  expect(
    screen.getByRole('heading', { name: 'We think you’re Café Luna. Is this you?' }),
  ).toBeTruthy();
  expect(screen.getByText('We roast in Oaxaca')).toBeTruthy();
  expect(screen.getByText(/^From cafeluna\.mx\./)).toBeTruthy();
  expect(screen.getByText('Our reading of cafeluna.mx.')).toBeTruthy();
  expect(button('See and edit the details').getAttribute('aria-expanded')).toBe('false');
  expect(turns).toHaveLength(0);
});

test('one press confirms, after the name is saved as theirs, and costs nothing', async () => {
  const page = open();
  yes();
  await waitFor(() => expect(page.onConfirm).toHaveBeenCalledTimes(1));
  expect(page.saved().correctedFields).toContain('name');
  expect(await screen.findByRole('heading', { name: 'Good to meet you, Café Luna.' })).toBeTruthy();
  expect(turns).toHaveLength(0);
});

test('a yes that could not be saved is not a yes', async () => {
  const page = open();
  page.save.mockRejectedValue(new Error('offline'));
  spyOn(console, 'error').mockImplementation(() => {});
  yes();
  expect(await screen.findByText('That didn’t save. Try again.')).toBeTruthy();
  expect(page.onConfirm).not.toHaveBeenCalled();
});

test('a yes waits for an edit, and does not pass one that failed', async () => {
  const page = open();
  page.save.mockRejectedValue(new Error('offline'));
  spyOn(console, 'error').mockImplementation(() => {});
  const field = screen.getByLabelText('What you do');
  fireEvent.change(field, { target: { value: 'We import coffee.' } });
  fireEvent.blur(field);
  yes();
  expect(await screen.findByText(/edits isn’t saved yet/)).toBeTruthy();
  expect(page.onConfirm).not.toHaveBeenCalled();
  expect(page.save).toHaveBeenCalledTimes(1);
});

test('a yes to the old name does not undo a new one', async () => {
  const page = open();
  const field = screen.getByLabelText('Brand name');
  fireEvent.change(field, { target: { value: 'Luna Roasters' } });
  fireEvent.blur(field);
  yes();
  expect(await screen.findByText(/changed while you were answering/)).toBeTruthy();
  expect(page.onConfirm).not.toHaveBeenCalled();
  expect(page.saved().brand.name).toBe('Luna Roasters');
});

test('a yes is dropped when another run replaced what they said yes to', async () => {
  const page = open();
  let finish: () => void = () => {};
  const correct = () => new Promise<void>((resolve) => (finish = resolve));
  page.show({ discovery: { correct } });
  yes();
  await waitFor(() => expect(button('Yes, that’s us').getAttribute('aria-busy')).toBe('true'));
  page.show({ discovery: { correct }, runId: crypto.randomUUID() });
  finish();
  expect(await screen.findByText(/changed while you were answering/)).toBeTruthy();
  expect(page.onConfirm).not.toHaveBeenCalled();
});

test('businesses to choose between leave nothing to confirm', () => {
  const candidate = { id: 'bar', name: 'Luna bar', url: null, image_url: null, source_id: 'site' };
  open({ candidates: [candidate] });
  expect(button(/Luna bar/)).toBeTruthy();
  expect(screen.queryByRole('button', { name: 'Yes, that’s us' })).toBeNull();
  expect(button('See and edit the details').getAttribute('aria-expanded')).toBe('true');
});

test('editing after a yes keeps the yes', async () => {
  const page = open({ confirmed: true });
  const field = screen.getByLabelText('What you do');
  fireEvent.change(field, { target: { value: 'We import coffee.' } });
  fireEvent.blur(field);
  await waitFor(() => expect(page.saved().brand.overview).toBe('We import coffee.'));
  expect(screen.getByRole('heading', { name: 'Good to meet you, Café Luna.' })).toBeTruthy();
});

test('feedback brings a suggestion that is saved only when they take it', async () => {
  const page = open();
  tell('We also sell wholesale.');
  expect(await screen.findByText(SUGGESTED)).toBeTruthy();
  expect(turns).toHaveLength(1);
  expect(turns[0]).toMatchObject({
    brandId: BRAND_ID,
    runId: RUN_ID,
    evidenceRevision: 3,
    locale: 'en',
    feedback: 'We also sell wholesale.',
  });
  expect(page.saved().brand.overview).toBe('Roasts coffee.');

  fireEvent.click(button('Use this'));
  await waitFor(() => expect(page.saved().brand.overview).toBe(SUGGESTED));
  expect(page.saved().correctedFields).toEqual(['overview']);
  await waitFor(() =>
    expect((screen.getByLabelText('What you do') as HTMLTextAreaElement).value).toBe(SUGGESTED),
  );
  expect(turns).toHaveLength(1);
});

const canSayYes = () => !(button('Yes, that’s us') as HTMLButtonElement).disabled;
const write = (words: string) =>
  fireEvent.change(screen.getByLabelText('What should we change?'), { target: { value: words } });

test('words not sent yet hold back a yes until they are cleared', async () => {
  const page = open();
  fireEvent.click(button('Not quite'));
  expect(canSayYes()).toBe(true);
  write('We also sell wholesale.');
  expect(canSayYes()).toBe(false);
  yes();
  expect(page.save).not.toHaveBeenCalled();
  write('');
  expect(canSayYes()).toBe(true);

  write('We also sell wholesale.');
  fireEvent.click(button('Cancel'));
  expect(screen.queryByLabelText('What should we change?')).toBeNull();
  expect(window.sessionStorage.length).toBe(0);
  yes();
  await waitFor(() => expect(page.onConfirm).toHaveBeenCalledTimes(1));
  expect(turns).toHaveLength(0);
});

test('a turn that is out holds back a yes, and its answer gives it back', async () => {
  const page = open();
  let finish: () => void = () => {};
  respond = (turn) => new Promise((resolve) => (finish = () => resolve(answer(turn))));
  tell('We also sell wholesale.');
  await waitFor(() => expect(turns).toHaveLength(1));
  expect(canSayYes()).toBe(false);
  expect((button('Cancel') as HTMLButtonElement).disabled).toBe(true);
  yes();
  expect(page.save).not.toHaveBeenCalled();
  finish();
  expect(await screen.findByText(SUGGESTED)).toBeTruthy();
  expect(canSayYes()).toBe(true);
});

test('a suggestion being saved holds back a yes', async () => {
  const page = open();
  let finish: () => void = () => {};
  const correct = mock(() => new Promise<void>((resolve) => (finish = resolve)));
  page.show({ discovery: { correct } });
  tell('We also sell wholesale.');
  fireEvent.click(await screen.findByRole('button', { name: 'Use this' }));
  expect(canSayYes()).toBe(false);
  yes();
  expect(correct).toHaveBeenCalledTimes(1);
  finish();
  await waitFor(() => expect(canSayYes()).toBe(true));
  expect(page.onConfirm).not.toHaveBeenCalled();
});

test('while a yes is being saved no turn can start and nothing new can be written', async () => {
  respond = refuse(502, 'answer_failed');
  const page = open();
  let finish: () => void = () => {};
  const correct = () => new Promise<void>((resolve) => (finish = resolve));
  page.show({ discovery: { correct } });
  tell('We also sell wholesale.');
  await screen.findByText(/couldn’t work out a change/);
  yes();
  const box = screen.getByLabelText('What should we change?') as HTMLTextAreaElement;
  await waitFor(() => expect(box.readOnly).toBe(true));
  fireEvent.submit(box.closest('form') as HTMLElement);
  finish();
  await waitFor(() => expect(page.onConfirm).toHaveBeenCalledTimes(1));
  expect(turns).toHaveLength(1);
});

test.each([
  [502, 'answer_failed'],
  [503, 'unavailable'],
  [409, 'request_in_progress'],
])('after a refusal (%i %s) a yes needs no second turn, but new words count again', async (status, code) => {
  respond = refuse(status, code);
  const page = open();
  tell('We also sell wholesale.');
  await waitFor(() => expect(canSayYes()).toBe(true));
  write('We only sell wholesale.');
  expect(canSayYes()).toBe(false);
  write('We also sell wholesale.');
  yes();
  await waitFor(() => expect(page.onConfirm).toHaveBeenCalledTimes(1));
  expect(turns).toHaveLength(1);
});

test('a declined suggestion changes nothing', async () => {
  const page = open();
  tell('We also sell wholesale.');
  fireEvent.click(await screen.findByRole('button', { name: 'Keep mine' }));
  expect(screen.queryByText(SUGGESTED)).toBeNull();
  expect(page.save).not.toHaveBeenCalled();
});

test('a lost answer is collected after a refresh, by their press and under the same id', async () => {
  open();
  respond = () => Promise.reject(new TypeError('offline'));
  tell('We also sell wholesale.');
  expect(await screen.findByText(/answer didn’t arrive/)).toBeTruthy();
  cleanup();

  respond = answer;
  open();
  const box = (await screen.findByLabelText('What should we change?')) as HTMLTextAreaElement;
  expect(box.value).toBe('We also sell wholesale.');
  expect(turns).toHaveLength(1);
  fireEvent.click(button('Send'));
  expect(await screen.findByText(SUGGESTED)).toBeTruthy();
  expect(turns).toHaveLength(2);
  expect(turns[1]).toEqual(turns[0] as OnboardingConversationRequest);
});

test('a second press while a turn is out sends nothing', async () => {
  open();
  let finish: () => void = () => {};
  respond = (turn) => new Promise((resolve) => (finish = () => resolve(answer(turn))));
  tell('We also sell wholesale.');
  await waitFor(() => expect(turns).toHaveLength(1));
  fireEvent.submit(screen.getByLabelText('What should we change?').closest('form') as HTMLElement);
  finish();
  expect(await screen.findByText(SUGGESTED)).toBeTruthy();
  expect(turns).toHaveLength(1);
});

test('an answer about a run that was replaced is not shown', async () => {
  const page = open();
  let finish: () => void = () => {};
  respond = (turn) => new Promise((resolve) => (finish = () => resolve(answer(turn))));
  tell('We also sell wholesale.');
  await waitFor(() => expect(turns).toHaveLength(1));
  page.show({ runId: crypto.randomUUID() });
  finish();
  expect(await screen.findByText(/changed while you were answering/)).toBeTruthy();
  expect(screen.queryByText(SUGGESTED)).toBeNull();
  expect((screen.getByLabelText('What should we change?') as HTMLTextAreaElement).value).toBe(
    'We also sell wholesale.',
  );
});

test('with no suggestions left they still edit and confirm', async () => {
  respond = refuse(409, 'conversation_limit');
  const page = open();
  tell('We also sell wholesale.');
  expect(await screen.findByText(/all the suggestions we can make/)).toBeTruthy();
  expect(screen.queryByRole('button', { name: 'Send' })).toBeNull();

  fireEvent.click(button('Edit it myself'));
  expect(button('See and edit the details').getAttribute('aria-expanded')).toBe('true');
  const field = screen.getByLabelText('What you do');
  fireEvent.change(field, { target: { value: 'We import coffee.' } });
  fireEvent.blur(field);
  await waitFor(() => expect(page.saved().brand.overview).toBe('We import coffee.'));
  yes();
  await waitFor(() => expect(page.onConfirm).toHaveBeenCalledTimes(1));
  expect(turns).toHaveLength(1);
});

test('a brand with no reading behind it goes straight to the fields', () => {
  open({ runId: null });
  fireEvent.click(button('Not quite'));
  expect(button('See and edit the details').getAttribute('aria-expanded')).toBe('true');
  expect(screen.queryByRole('button', { name: 'Send' })).toBeNull();
  expect(turns).toHaveLength(0);
});
