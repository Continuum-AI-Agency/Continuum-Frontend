import { afterEach, expect, mock, spyOn, test } from 'bun:test';
import {
  emptyStarterSlots,
  type OnboardingStarterRun,
  type StarterReferences,
} from '@continuum/contracts';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { useState } from 'react';
import { BrandField } from '@/components/onboarding/v2/dna/BrandFields';
import { DraftProvider } from '@/components/onboarding/v2/drafts';
import { FlowActions } from '@/components/onboarding/v2/flow/FlowActions';
import type { PostsOutcome } from '@/components/onboarding/v2/flow/postsOutcome';
import {
  StarterCreations,
  type StarterCreationsView,
} from '@/components/onboarding/v2/StarterKitResults';
import { render } from '@/i18n/__tests__/render';
import { http } from '@/lib/api/http';
import onboarding from '../../messages/onboarding/en.json';
import {
  currentSurface,
  isTheirName,
  keepNameLabel,
  nameIn,
  openPostLabel,
  PHOTO_LIST,
  POSTS,
  photosActionLabel,
  readPhotos,
  STATEMENTS,
  TEXT,
  theirOffer,
} from './currentSurface';
import { readPosts } from './observer';

// next/font only exists inside the Next compiler.
mock.module('next/font/local', () => ({
  default: () => ({ className: 'font', style: { fontFamily: 'font' } }),
}));
const { UrlScreen } = await import('@/components/onboarding/v2/screens/UrlScreen');
const { BrandConversation } = await import(
  '@/components/onboarding/v2/conversation/BrandConversation'
);
const { StarterDirectionPicker } = await import('@/components/onboarding/v2/direction');

const ID = '00000000-0000-4000-8000-0000000000b2';
const SRC = 'http://127.0.0.1:54321/post.png';
afterEach(() => {
  cleanup();
  mock.restore();
});

/** What the browser would have after loading the picture. happy-dom never loads one. */
const loadPixels = (image: Element | null, naturalWidth = 1024) =>
  Object.defineProperties(image as HTMLImageElement, {
    complete: { value: true, configurable: true },
    naturalWidth: { value: naturalWidth, configurable: true },
  });

test('every text it looks for is still in the messages', () => {
  // A key that is gone, or one with a placeholder left in it, would never be found on the page.
  for (const [name, text] of Object.entries(TEXT))
    expect([
      name,
      [text].flat().every((one) => typeof one === 'string' && /^[^{}]+$/.test(one)),
    ]).toEqual([name, true]);
});

test('the first screen has the box, the file input and the button the journey uses', () => {
  render(
    <UrlScreen fallbackName="Brand" documentCount={0} onSubmit={() => new Promise(() => {})} />,
  );
  expect(screen.getByLabelText(TEXT.composer).tagName).toBe('TEXTAREA');
  expect(document.querySelectorAll('form input[type="file"]')).toHaveLength(1);
  const start = screen.getByRole('button', { name: TEXT.start }) as HTMLButtonElement;
  expect(start.type).toBe('submit');
  expect(start.form?.querySelector('[data-testid="intake-composer"]')).toBeTruthy();
});

test('the facts it watches are fields found by their label', () => {
  render(
    <BrandField
      field="overview"
      label={TEXT.overview}
      value="Roasts coffee."
      multiline
      onCommit={async () => {}}
    />,
  );
  const label = [...document.querySelectorAll('label')].find(
    (element) => element.textContent === TEXT.overview,
  );
  const control = document.getElementById(label?.htmlFor ?? '') as HTMLTextAreaElement;
  expect(control.value).toBe('Roasts coffee.');
});

function showBrand(confirmed: boolean) {
  const line = (field: 'summary' | 'audience', value: string) => ({
    field,
    value,
    basis: 'observed' as const,
    sourceIds: [],
    quote: 'Their own words',
  });
  render(
    <main>
      <DraftProvider scope="test:" onUnsaved={() => {}}>
        <BrandConversation
          brandId={ID}
          statement={{
            name: 'Café Luna',
            lines: [line('summary', 'Roasts coffee.'), line('audience', 'Home baristas')],
          }}
          brand={{ name: 'Café Luna', overview: 'Roasts coffee.', audience: 'Home baristas' }}
          facts={[]}
          sources={[]}
          view={null}
          confirmed={confirmed}
          onConfirm={async () => 'confirmed'}
          onCorrect={async () => {}}
          onEdit={() => {}}
        />
      </DraftProvider>
    </main>,
  );
  return screen.getByRole('heading', { level: 2 }).textContent ?? '';
}

test('the first information is the sentences of "Is this you?", which has a yes beside it', () => {
  expect(nameIn(showBrand(false), onboarding.xpGuideAskNamed)).toBe('Café Luna');
  expect(document.querySelector(STATEMENTS.overview)?.textContent).toBe('Roasts coffee.');
  expect(document.querySelector(STATEMENTS.audience)?.textContent).toContain('Home baristas');
  const yes = screen.getByRole('button', { name: TEXT.yes });
  expect(document.querySelector(STATEMENTS.overview)?.closest('section')?.contains(yes)).toBe(true);
});

test('a confirmed brand is greeted by name and is not asked about again', () => {
  const heading = showBrand(true);
  expect(nameIn(heading, onboarding.xpGuideConfirmedNamed)).toBe('Café Luna');
  expect(nameIn(heading, onboarding.xpGuideAskNamed)).toBeNull();
  expect(screen.queryByRole('button', { name: TEXT.yes })).toBeNull();
});

test('a customer says yes to their own name only', () => {
  expect(isTheirName('Café Luna Oaxaca', 'cafe luna')).toBe(true);
  expect(isTheirName('Compass Coffee', 'Bellroy')).toBe(false);
  expect(isTheirName('', 'Bellroy')).toBe(false);
});

function showPicker(references: Partial<StarterReferences>) {
  spyOn(http, 'request').mockResolvedValue({
    brandId: ID,
    previewRunId: null,
    revision: 'r1',
    references: [],
    unavailable: [],
    styles: [],
    ...references,
  });
  function Page() {
    return (
      <StarterDirectionPicker
        brandId={ID}
        value={{ kind: 'references', referenceIds: ['website:1', 'website:2'] }}
        onChange={() => {}}
        onDecide={async () => {}}
      />
    );
  }
  render(
    <QueryClientProvider client={new QueryClient()}>
      <Page />
    </QueryClientProvider>,
  );
}

test('photos are picked only once their pixels are there, and a style when there are none', async () => {
  const photo = (id: string) => ({
    id: `website:${id}`,
    source: 'website' as const,
    imageUrl: `https://cdn.test/${id}.jpg`,
    sourceUrl: null,
    title: null,
    publishedAt: null,
  });
  showPicker({ references: ['1', '2', '3'].map(photo) });
  expect(screen.getByRole('region', { name: TEXT.photos })).toBeTruthy();
  expect(screen.getByText(TEXT.photosLoading)).toBeTruthy();
  await screen.findByRole('button', { name: photosActionLabel(2) });
  expect(screen.getByRole('button', { name: TEXT.skipPhotos })).toBeTruthy();
  const images = document.querySelectorAll(`${PHOTO_LIST} img`);
  for (const image of images) loadPixels(image, 0);
  loadPixels(images[0] ?? null);
  fireEvent.error(images[2] as Element);
  expect(readPhotos(PHOTO_LIST)).toEqual(['shown', 'loading', 'failed']);

  cleanup();
  showPicker({ styles: [{ style: 'people', basis: null }] });
  expect(await screen.findByRole('radio')).toBeTruthy();
  expect(screen.getByRole('button', { name: TEXT.useStyle })).toBeTruthy();
});

function showPosts(
  change: (slots: OnboardingStarterRun['slots']) => void,
  posts: StarterCreationsView['posts'],
  favorite: StarterCreationsView['favorite'] = null,
) {
  const slots = emptyStarterSlots();
  change(slots);
  const toggleFavorite = mock((_slot: string) => {});
  function Gallery() {
    const [inspecting, setInspecting] = useState<StarterCreationsView['inspecting']>(null);
    const view: StarterCreationsView = {
      inspecting,
      setInspecting,
      posts,
      ready: 0,
      lead: null,
      settle: () => {},
      reload: () => {},
      favorite,
      favoriteSaving: false,
      favoriteFailed: null,
      toggleFavorite,
    };
    return (
      <StarterCreations
        run={{
          id: ID,
          brandId: ID,
          status: 'running',
          slots,
          updatedAt: '2026-12-29T00:00:00Z',
          fundedBy: 'continuum',
        }}
        view={view}
        onRetry={async () => {}}
      />
    );
  }
  render(
    <QueryClientProvider client={new QueryClient()}>
      <Gallery />
    </QueryClientProvider>,
  );
  return toggleFavorite;
}

test('tells posts on screen from ones still coming and ones that failed', async () => {
  showPosts(
    (slots) => {
      slots.creative_product.status = 'ready';
      slots.creative_brand_awareness.status = 'running';
      slots.creative_hybrid.status = 'failed';
    },
    { creative_product: { url: SRC, state: 'loaded' } },
  );
  const [selector] = currentSurface.observer.posts.map(({ image }) => image);
  const image = document.querySelector(selector ?? '') as HTMLImageElement;
  expect(image.src).toBe(SRC);
  const states = () => readPosts(POSTS).map(({ state }) => state);

  // Stored and signed is not enough: its pixels have to be there.
  loadPixels(image, 0);
  expect(states()).toEqual(['working', 'working', 'failed']);
  loadPixels(image);
  // Nor is a picture still behind the mask it comes out of.
  expect(image.closest('[data-reveal]')?.getAttribute('data-reveal')).toBe('resolving');
  expect(states()).toEqual(['working', 'working', 'failed']);
  await waitFor(() => expect(states()).toEqual(['shown', 'working', 'failed']));
});

test('a post opens by its name, is saved as the favorite there, and still counts as shown', async () => {
  const ready = (slots: OnboardingStarterRun['slots']) => {
    slots.creative_product.status = 'ready';
  };
  const posts = { creative_product: { url: SRC, state: 'loaded' as const } };
  const toggle = showPosts(ready, posts);
  fireEvent.click(screen.getByRole('button', { name: openPostLabel('Promo') }));
  expect(await screen.findByRole('dialog', { name: 'Promo' })).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: TEXT.saveFavorite }));
  expect(toggle).toHaveBeenCalledWith('creative_product');

  cleanup();
  showPosts(ready, posts, 'creative_product');
  loadPixels(document.querySelector(`${POSTS.list} img`));
  await waitFor(() => expect(readPosts(POSTS)[0]?.state).toBe('shown'));
  fireEvent.click(screen.getByRole('button', { name: openPostLabel('Promo') }));
  const saved = await screen.findByRole('button', { name: TEXT.savedFavorite });
  expect(saved.getAttribute('aria-pressed')).toBe('true');
});

test('an image the page could not load is a failed post', () => {
  showPosts(
    (slots) => {
      slots.creative_product.status = 'ready';
    },
    { creative_product: { url: SRC, state: 'failed' } },
  );
  expect(readPosts(POSTS)[0]).toMatchObject({ state: 'failed', label: 'Promo' });
});

test('the way in opens with the review, and is another button when posts are missing', () => {
  const show = (outcome: PostsOutcome, loaded: number) => {
    cleanup();
    render(
      <FlowActions
        planRequired={false}
        posts={{ outcome, loaded, total: 3 }}
        canSkipPosts={false}
        notice={null}
        entering={false}
        disabled={false}
        onSeePosts={() => {}}
        onEnter={() => {}}
      />,
    );
  };
  const enter = () => screen.queryByRole('button', { name: TEXT.enter }) as HTMLButtonElement;
  show('making', 1);
  expect(enter()).toBeNull();
  expect(screen.queryByText(TEXT.readyToReview)).toBeNull();
  show('reviewable', 3);
  expect(enter().disabled).toBe(false);
  expect(screen.getByText(TEXT.readyToReview)).toBeTruthy();
  for (const loaded of [1, 0]) {
    show('incomplete', loaded);
    expect(enter()).toBeNull();
    expect(TEXT.goInWithout.some((name) => screen.queryByRole('button', { name }))).toBe(true);
  }
});

const COMPASS = 'Compass Coffee';

test('an address the customer gave decides before a name does', () => {
  const offers = [
    ['C', COMPASS, 'other.test/'],
    ['C', 'Compass', 'compass.test/en'],
  ];
  const text = `${COMPASS}\nhttps://www.compass.test/`;
  expect(theirOffer(offers, { brandName: COMPASS, text })).toBe(1);
  const profiles = [
    ['B', 'Bellroy', 'bellroy.test/'],
    ['B', 'Bellroy', 'instagram.com/bellroy/'],
  ];
  expect(theirOffer(profiles, { brandName: '', text: '@bellroy' })).toBe(1);
});

test('a name decides only when one offer has it', () => {
  const customer = { brandName: COMPASS, text: COMPASS };
  const one = ['C', COMPASS, 'compass.test/'];
  expect(theirOffer([['O', 'Compass', 'o.test/'], one], customer)).toBe(1);
  expect(theirOffer([one, ['C', COMPASS, 'compass-dc.test/']], customer)).toBeNull();
  expect(
    theirOffer(
      [
        ['C', 'Compass'],
        ['K', 'Coffee'],
      ],
      customer,
    ),
  ).toBeNull();
});

test('a name does not decide against an address the customer gave', () => {
  const customer = { brandName: COMPASS, text: `${COMPASS}\nhttps://compass.test` };
  expect(theirOffer([['C', COMPASS, 'other.test/']], customer)).toBeNull();
  // An offer without an address says nothing against theirs.
  expect(theirOffer([['C', COMPASS]], customer)).toBe(0);
});

test('nothing is picked for a customer who gave neither', () => {
  const customer = { brandName: '', text: 'We roast coffee for offices.' };
  expect(theirOffer([['C', COMPASS, 'compass.test/']], customer)).toBeNull();
});

test('turning every offer down names the brand that is kept', () => {
  const label = keepNameLabel('Café $& Luna');
  expect(label).toContain('Café $& Luna');
  expect(label).not.toContain('{');
});
