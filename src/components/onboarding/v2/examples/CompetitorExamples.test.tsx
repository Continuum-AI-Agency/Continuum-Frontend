// The examples sheet with its real client and contract parsing. Faked: the session and the network.

import { afterEach, beforeEach, expect, mock, spyOn, test } from 'bun:test';
import {
  type InspirationPost,
  type OnboardingInspirationsStreamFrame,
  onboardingInspirationsRequestSchema,
} from '@continuum/contracts';
import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { render } from '@/i18n/__tests__/render';
import * as supabase from '@/lib/supabase/client';
import en from '../../../../../messages/competitor/en.json';
import es from '../../../../../messages/competitor/es.json';
import pt from '../../../../../messages/competitor/pt-BR.json';
import { CompetitorExamples } from './CompetitorExamples';

const BRAND_ID = '00000000-0000-4000-8000-0000000000b2';

const post = (id: string, over: Partial<InspirationPost> = {}): InspirationPost => ({
  id,
  source: 'instagram',
  permalink: `https://www.instagram.com/p/${id}/`,
  imageUrl: `https://signed.test/${id}.jpg`,
  caption: `Caption ${id}`,
  postedAt: '2026-12-20T10:00:00Z',
  metrics: { likes: 1234, comments: 1, engagement: 1235 },
  ...over,
});
const found = (competitorName: string, index = 0): OnboardingInspirationsStreamFrame => ({
  type: 'competitor_discovered',
  data: { competitorName, website: null, index, total: 1 },
});
const done = (
  competitorName: string,
  organicPosts: InspirationPost[],
): OnboardingInspirationsStreamFrame => ({
  type: 'competitor_done',
  data: { competitorName, website: null, socials: {}, organicPosts, paidAds: [], insights: null },
});
const failed = (message: string, competitorName?: string): OnboardingInspirationsStreamFrame => ({
  type: 'error',
  data: { message, competitorName },
});
const complete = (competitorCount: number): OnboardingInspirationsStreamFrame => ({
  type: 'complete',
  data: { competitorCount },
});

let requests: { url: string; body: unknown; signal: AbortSignal | null | undefined }[] = [];
let respond: () => Response;

/** The frames as the Backend writes them, split mid-line as a network does. */
function stream(frames: OnboardingInspirationsStreamFrame[], { close = true } = {}): Response {
  const lines = frames
    .map((frame, seq) =>
      JSON.stringify({ eventId: `e${seq}`, seq, ts: '2026-12-29T00:00:00.000Z', ...frame }),
    )
    .join('\n');
  const bytes = new TextEncoder().encode(`${lines}\n`);
  return new Response(
    new ReadableStream({
      start(controller) {
        controller.enqueue(bytes.slice(0, 25));
        controller.enqueue(bytes.slice(25));
        if (close) controller.close();
      },
    }),
  );
}

beforeEach(() => {
  requests = [];
  respond = () => stream([complete(0)]);
  spyOn(supabase, 'createSupabaseBrowserClient').mockReturnValue({
    auth: {
      getSession: async () => ({
        data: { session: { user: { id: 'user-1' }, access_token: 'test' } },
      }),
    },
  } as unknown as ReturnType<typeof supabase.createSupabaseBrowserClient>);
  spyOn(globalThis, 'fetch').mockImplementation((async (url: string, init?: RequestInit) => {
    requests.push({ url, body: JSON.parse(String(init?.body)), signal: init?.signal });
    return respond();
  }) as unknown as typeof fetch);
});
afterEach(() => {
  cleanup();
  mock.restore();
});

const openExamples = () => {
  render(<CompetitorExamples brandId={BRAND_ID} />);
  fireEvent.click(screen.getByRole('button', { name: en.examplesOpen }));
};

test('nothing is requested until the customer asks', async () => {
  render(<CompetitorExamples brandId={BRAND_ID} />);
  await new Promise((resolve) => setTimeout(resolve, 20));
  expect(requests).toHaveLength(0);

  fireEvent.click(screen.getByRole('button', { name: en.examplesOpen }));
  await waitFor(() => expect(requests).toHaveLength(1));
  expect(requests[0]?.url).toEndWith('/api/onboarding/inspirations');
  expect(requests[0]?.body).toEqual({ brandId: BRAND_ID, mode: 'examples' });
  expect(onboardingInspirationsRequestSchema.safeParse(requests[0]?.body).success).toBe(true);
});

test('each post names its brand, links to its source and shows the counts we were given', async () => {
  respond = () => stream([found('Café Sol'), done('Café Sol', [post('a')]), complete(1)]);
  openExamples();

  const brand = await screen.findByRole('region', { name: 'Café Sol' });
  expect(within(brand).getByText('Caption a')).toBeTruthy();
  expect(within(brand).getByText('1.2K likes · 1 comment')).toBeTruthy();
  expect(within(brand).getByRole('img', { name: 'Post by Café Sol' })).toBeTruthy();
  const link = within(brand).getByRole('link', { name: /Open on Instagram.*Post by Café Sol/ });
  expect(link.getAttribute('href')).toBe('https://www.instagram.com/p/a/');
  expect(link.getAttribute('rel')).toContain('noopener');
  expect(await screen.findByText('Posts from 1 other brand')).toBeTruthy();
});

test('says these are not the customer’s, and offers no way to pick one', async () => {
  respond = () => stream([found('Café Sol'), done('Café Sol', [post('a')]), complete(1)]);
  openExamples();

  const sheet = await screen.findByRole('region', { name: en.examplesTitle });
  await within(sheet).findByText('Caption a');
  expect(within(sheet).getByText(en.examplesNotice)).toBeTruthy();
  expect(within(sheet).queryByRole('button')).toBeNull();
  expect(within(sheet).queryByRole('checkbox')).toBeNull();
  expect(within(sheet).queryByRole('radio')).toBeNull();
});

test('says what a brand’s posts have in common, from the posts alone', async () => {
  const reel = (id: string, caption: string | null) =>
    post(id, { caption, permalink: `https://www.instagram.com/reel/${id}/` });
  respond = () =>
    stream([
      found('Café Sol'),
      done('Café Sol', [
        reel('a', 'Which roast is yours?'),
        reel('b', `Hot or iced? ${'Tell us below. '.repeat(10)}`),
        reel('c', null),
        post('d', { caption: 'Open late' }),
      ]),
      complete(1),
    ]);
  openExamples();

  expect(
    await screen.findByText(
      'In these 4 posts: 3 are Reels · 2 ask a question · 2 keep the caption under 100 characters',
    ),
  ).toBeTruthy();
});

test('one post, or posts with nothing in common, get no summary', async () => {
  const long = 'A long story about our farm. '.repeat(5);
  respond = () =>
    stream([
      found('Café Sol'),
      found('Bar Uno', 1),
      done('Café Sol', [
        post('a', { caption: 'Which one?', permalink: 'https://www.instagram.com/reel/a/' }),
      ]),
      // A photo link says nothing about the format, and a "?" inside a link asks nothing.
      done('Bar Uno', [
        post('b', { caption: `${long} bar.uno/menu?day=1` }),
        post('c', { caption: `${long} bar.uno/menu?day=2` }),
        post('d', { caption: null, permalink: null }),
      ]),
      complete(2),
    ]);
  openExamples();

  expect(await screen.findByText('Posts from 2 other brands')).toBeTruthy();
  expect(screen.getAllByRole('listitem')).toHaveLength(4);
  expect(screen.queryByText(/In these/)).toBeNull();
});

test('an unknown count is left out, and a real zero is shown', async () => {
  respond = () =>
    stream([
      found('Café Sol'),
      done('Café Sol', [
        post('hidden', { metrics: { likes: null, comments: 7, engagement: null } }),
        post('none', { metrics: { likes: null, comments: null, engagement: null } }),
        post('zero', { metrics: { likes: 0, comments: 0, engagement: 0 } }),
      ]),
      complete(1),
    ]);
  openExamples();

  expect(await screen.findByText('7 comments')).toBeTruthy();
  expect(screen.getByText(en.examplesNoCounts)).toBeTruthy();
  expect(screen.getByText('0 likes · 0 comments')).toBeTruthy();
});

test('a missing or expired image leaves the post readable', async () => {
  respond = () =>
    stream([
      found('Café Sol'),
      done('Café Sol', [post('a'), post('b', { imageUrl: null })]),
      complete(1),
    ]);
  openExamples();

  fireEvent.error(await screen.findByRole('img', { name: 'Post by Café Sol' }));
  expect(screen.queryByRole('img', { name: 'Post by Café Sol' })).toBeNull();
  expect(screen.getAllByText(en.no_preview_4b8bacd)).toHaveLength(2);
  expect(screen.getAllByRole('link')).toHaveLength(2);
});

test('one brand that fails does not hide another, and is worth another try', async () => {
  respond = () =>
    stream([
      found('Café Sol'),
      found('Bar Uno', 1),
      failed('busy', 'Bar Uno'),
      done('Café Sol', [post('a')]),
      complete(2),
    ]);
  openExamples();

  expect(await screen.findByText('Caption a')).toBeTruthy();
  expect(
    within(screen.getByRole('region', { name: 'Bar Uno' })).getByText(en.examplesBrandBusy),
  ).toBeTruthy();
  fireEvent.click(await screen.findByRole('button', { name: en.try_again_d8b8392 }));
  await waitFor(() => expect(requests).toHaveLength(2));
});

test('an account that cannot be read offers no useless retry', async () => {
  respond = () => stream([found('Bar Uno'), failed('unreadable', 'Bar Uno'), complete(1)]);
  openExamples();

  expect(await screen.findByText(en.examplesBrandUnreadable)).toBeTruthy();
  await waitFor(() => expect(screen.queryByText(en.examplesLoading)).toBeNull());
  expect(screen.queryByRole('button', { name: en.try_again_d8b8392 })).toBeNull();
});

test('a reason we do not know is never shown raw', async () => {
  respond = () => stream([found('Bar Uno'), failed('OAuthException #4', 'Bar Uno'), complete(1)]);
  openExamples();

  expect(await screen.findByText(en.examplesBrandUnavailable)).toBeTruthy();
  expect(screen.queryByText(/OAuthException/)).toBeNull();
});

test('no competitor on file is said plainly', async () => {
  openExamples();
  expect(await screen.findByText(en.examplesNone)).toBeTruthy();
});

test('a stream cut short keeps what arrived and does not leave a brand loading', async () => {
  const logged = spyOn(console, 'error').mockImplementation(() => {});
  respond = () => stream([found('Café Sol'), found('Bar Uno', 1), done('Café Sol', [post('a')])]);
  openExamples();

  expect((await screen.findByRole('alert')).textContent).toBe(en.m_4f0da9474b);
  expect(screen.getByText('Caption a')).toBeTruthy();
  expect(screen.queryByText(en.examplesBrandLoading)).toBeNull();
  expect(screen.getByText(en.examplesBrandUnavailable)).toBeTruthy();
  expect(logged).toHaveBeenCalledTimes(1);
});

test('a refused request can be tried again', async () => {
  spyOn(console, 'error').mockImplementation(() => {});
  respond = () => Response.json({ error: 'internal_error' }, { status: 500 });
  openExamples();
  expect(await screen.findByRole('alert')).toBeTruthy();

  respond = () => stream([found('Café Sol'), done('Café Sol', [post('a')]), complete(1)]);
  fireEvent.click(screen.getByRole('button', { name: en.try_again_d8b8392 }));
  expect(await screen.findByText('Caption a')).toBeTruthy();
  expect(screen.queryByRole('alert')).toBeNull();
});

test('closing stops the read without calling it a failure', async () => {
  const logged = spyOn(console, 'error').mockImplementation(() => {});
  respond = () => stream([found('Café Sol')], { close: false });
  openExamples();
  await screen.findByText(en.examplesBrandLoading);

  fireEvent.click(screen.getByRole('button', { name: en.examplesOpen }));
  await waitFor(() => expect(requests[0]?.signal?.aborted).toBe(true));
  await waitFor(() => expect(screen.queryByRole('region', { name: en.examplesTitle })).toBeNull());
  expect(logged).not.toHaveBeenCalled();
});

test('finished examples are kept, so reopening asks for nothing', async () => {
  respond = () => stream([found('Café Sol'), done('Café Sol', [post('a')]), complete(1)]);
  openExamples();
  await screen.findByText('Posts from 1 other brand');
  fireEvent.click(screen.getByRole('button', { name: en.examplesOpen }));
  await waitFor(() => expect(screen.queryByRole('region', { name: en.examplesTitle })).toBeNull());

  fireEvent.click(screen.getByRole('button', { name: en.examplesOpen }));
  expect(await screen.findByText('Caption a')).toBeTruthy();
  expect(requests).toHaveLength(1);
});

test('Spanish and Portuguese have their own words for all of it', () => {
  const keys = (Object.keys(en) as (keyof typeof en)[]).filter((key) =>
    /^(examples|accounts)/.test(key),
  );
  expect(keys.length).toBeGreaterThan(0);
  for (const key of keys) {
    expect(es[key]).toBeTruthy();
    expect(pt[key]).toBeTruthy();
    expect(es[key]).not.toBe(en[key]);
    expect(pt[key]).not.toBe(en[key]);
  }
});
