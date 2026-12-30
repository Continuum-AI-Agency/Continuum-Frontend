import { afterEach, expect, mock, spyOn, test } from 'bun:test';
import { emptyStarterSlots, type OnboardingStarterRun } from '@continuum/contracts';
import { QueryClient, QueryClientProvider, useQuery } from '@tanstack/react-query';
import { act, cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { render } from '@/i18n/__tests__/render';
import * as elements from '@/lib/ai-studio/elements';
import { http } from '@/lib/api/http';
import { starterKitQueryKey } from '@/lib/onboarding/starterKit';
import { StarterKitResults } from './StarterKitResults';

const APPROVED = { sha256: 'a'.repeat(64), score: 0.9, reason: 'Accepted' };
const ID = '00000000-0000-4000-8000-0000000000b2';
afterEach(() => {
  cleanup();
  mock.restore();
});

function run(change: (slots: OnboardingStarterRun['slots']) => void): OnboardingStarterRun {
  const slots = emptyStarterSlots();
  change(slots);
  return {
    id: ID,
    brandId: ID,
    status: 'partial',
    slots,
    updatedAt: '2026-12-29T00:00:00Z',
    fundedBy: 'continuum',
  };
}

function show(value: OnboardingStarterRun, onRetry = mock(async () => {})) {
  spyOn(elements, 'useSignedAssetUrls').mockReturnValue({ [ID]: 'https://cdn.test/post.png' });
  spyOn(elements, 'useElements').mockReturnValue({ elements: [] } as unknown as ReturnType<
    typeof elements.useElements
  >);
  render(
    <QueryClientProvider client={new QueryClient()}>
      <StarterKitResults run={value} onRetry={onRetry} />
    </QueryClientProvider>,
  );
  return onRetry;
}

const ready = (quality: typeof APPROVED | null = APPROVED) =>
  run((slots) => {
    slots.creative_product = { ...slots.creative_product, status: 'ready', assetId: ID, quality };
  });

test('a post counts once its image has loaded, not when the run calls it ready', () => {
  show(ready());
  expect(screen.getAllByRole('listitem')).toHaveLength(3);
  expect(screen.getByText('0 of 3 ready')).toBeTruthy();
  expect(screen.queryByText('Saved to your library')).toBeNull();
  fireEvent.load(screen.getByRole('img', { name: 'Promo' }));
  expect(screen.getByText('1 of 3 ready')).toBeTruthy();
  expect(screen.getByText('Saved to your library')).toBeTruthy();
  expect(screen.queryByRole('heading', { name: 'Setting' })).toBeNull();
});

test('a post without a quality approval is neither shown nor counted', () => {
  show(ready(null));
  expect(screen.queryByRole('img', { name: 'Promo' })).toBeNull();
  expect(screen.getByText('0 of 3 ready')).toBeTruthy();
});

test('an image that does not load is loaded again, without making the post again', () => {
  const onRetry = show(ready());
  fireEvent.error(screen.getByRole('img', { name: 'Promo' }));
  expect(screen.queryByRole('img', { name: 'Promo' })).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Reload image: Promo' }));
  fireEvent.load(screen.getByRole('img', { name: 'Promo' }));
  expect(screen.getByText('1 of 3 ready')).toBeTruthy();
  expect(onRetry).not.toHaveBeenCalled();
});

test('an earlier run still shows its Elements', () => {
  show(
    run((slots) => {
      slots.setting = { ...slots.setting, status: 'failed', attempts: 1 };
    }),
  );
  expect(screen.getByRole('heading', { name: 'Setting' })).toBeTruthy();
  // Elements are not made any more, so a retry could only fail.
  expect(screen.queryByRole('button', { name: /Setting/ })).toBeNull();
});

test('one failed post is retried on its own, until its attempts run out', () => {
  const onRetry = show(
    run((slots) => {
      slots.creative_product = { ...slots.creative_product, status: 'failed', attempts: 1 };
      slots.creative_hybrid = { ...slots.creative_hybrid, status: 'failed', attempts: 2 };
    }),
  );
  fireEvent.click(screen.getByRole('button', { name: 'Try again: Promo' }));
  expect(onRetry).toHaveBeenCalledWith(['creative_product']);
  expect(screen.queryByRole('button', { name: /Customer story/ })).toBeNull();
});

test('an approved post whose save failed can still be finished', () => {
  show(
    run((slots) => {
      const slot = slots.creative_hybrid;
      slots.creative_hybrid = { ...slot, status: 'failed', attempts: 2, quality: APPROVED };
    }),
  );
  expect(screen.getByRole('button', { name: 'Try again: Customer story' })).toBeTruthy();
});

const SECOND = '00000000-0000-4000-8000-0000000000c3';
const post = (slots: OnboardingStarterRun['slots'], assetId: string) => ({
  ...slots.creative_product,
  status: 'ready' as const,
  assetId,
  quality: APPROVED,
});

/** The kit as a page holds it: from the query cache, so an answer that is stored shows. */
function showStored(value: OnboardingStarterRun) {
  spyOn(elements, 'useSignedAssetUrls').mockImplementation((_brandId, ids) =>
    Object.fromEntries(ids.map((id) => [id, `https://cdn.test/${id}.png`])),
  );
  const client = new QueryClient();
  client.setQueryData(starterKitQueryKey(ID), value);
  function Page() {
    const { data } = useQuery<OnboardingStarterRun>({
      queryKey: starterKitQueryKey(ID),
      staleTime: Number.POSITIVE_INFINITY,
      queryFn: async () => value,
    });
    return data ? <StarterKitResults run={data} onRetry={async () => {}} /> : null;
  }
  render(
    <QueryClientProvider client={client}>
      <Page />
    </QueryClientProvider>,
  );
  return client;
}

const names = () =>
  screen.getAllByRole('listitem').map((item) => item.querySelector(':scope > p')?.textContent);

test('the first post that is there takes the large place and keeps it', () => {
  showStored(
    run((slots) => {
      slots.creative_product = post(slots, ID);
      slots.creative_hybrid = post(slots, SECOND);
    }),
  );
  expect(names()).toEqual(['Promo', 'Brand values', 'Customer story']);
  const picture = screen.getByRole('img', { name: 'Customer story' });
  fireEvent.load(picture);
  expect(names()).toEqual(['Customer story', 'Promo', 'Brand values']);
  // The same element moved, so the picture is not loaded a second time.
  expect(screen.getByRole('img', { name: 'Customer story' })).toBe(picture);
  fireEvent.load(screen.getByRole('img', { name: 'Promo' }));
  expect(names()).toEqual(['Customer story', 'Promo', 'Brand values']);
});

test('a post opens at full size with its caption and what it was made from', async () => {
  showStored(
    run((slots) => {
      slots.creative_product = {
        ...post(slots, ID),
        caption: { text: 'Roasted this morning.', basis: 'customer' },
        provenance: [
          {
            source: 'instagram',
            referenceId: 'instagram:1',
            assetId: null,
            sourceUrl: 'https://www.instagram.com/p/1/',
            title: 'Beans',
          },
        ],
      };
    }),
  );
  const open = screen.getByRole('button', { name: 'Open Promo' }) as HTMLButtonElement;
  expect(open.disabled).toBe(true);
  fireEvent.load(screen.getByRole('img', { name: 'Promo' }));
  fireEvent.click(open);
  const dialog = within(await screen.findByRole('dialog', { name: 'Promo' }));
  expect(dialog.getByRole('img', { name: 'Promo' }).getAttribute('src')).toContain(ID);
  expect(dialog.getByText('Roasted this morning.')).toBeTruthy();
  expect(dialog.getByText('In your own words.')).toBeTruthy();
  expect(
    dialog.getByRole('link', { name: 'See the original: Instagram' }).getAttribute('href'),
  ).toBe('https://www.instagram.com/p/1/');
  expect(dialog.getByRole('link', { name: 'Open full size' })).toBeTruthy();
});

test('a post whose sources were never recorded claims nothing about them', async () => {
  showStored(
    run((slots) => {
      slots.creative_product = post(slots, ID);
    }),
  );
  fireEvent.load(screen.getByRole('img', { name: 'Promo' }));
  fireEvent.click(screen.getByRole('button', { name: 'Open Promo' }));
  const dialog = within(await screen.findByRole('dialog', { name: 'Promo' }));
  expect(dialog.queryByText('Made from')).toBeNull();
  expect(dialog.queryByText('Suggested caption')).toBeNull();
});

test('an unsaved caption stays editable and a retry updates the stored post', async () => {
  const value = ready();
  value.slots.creative_product.caption = { text: 'Draft', basis: 'ai_draft' };
  const saved = ready();
  saved.slots.creative_product.caption = { text: 'Our sunrise walk', basis: 'customer' };
  const request = spyOn(http, 'request')
    .mockRejectedValueOnce(new Error('offline'))
    .mockResolvedValueOnce(saved);
  showStored(value);
  fireEvent.load(screen.getByRole('img', { name: 'Promo' }));
  fireEvent.click(screen.getByRole('button', { name: 'Open Promo' }));
  const dialog = within(await screen.findByRole('dialog', { name: 'Promo' }));
  fireEvent.click(dialog.getByRole('button', { name: 'Edit caption' }));
  fireEvent.change(dialog.getByRole('textbox'), { target: { value: ' Our sunrise walk ' } });
  const save = dialog.getByRole('button', { name: 'Save caption' });
  fireEvent.click(save);
  await dialog.findByRole('alert');
  expect((dialog.getByRole('textbox') as HTMLTextAreaElement).value).toBe(' Our sunrise walk ');
  fireEvent.click(save);
  await dialog.findByText('Our sunrise walk');
  expect(request.mock.calls[1]?.[0]).toMatchObject({
    method: 'PUT',
    path: `/api/onboarding/starter-kit/${ID}/caption`,
    body: {
      slot: 'creative_product',
      assetId: ID,
      runId: ID,
      previousText: 'Draft',
      text: 'Our sunrise walk',
    },
  });
  expect(dialog.queryByRole('alert')).toBeNull();
});

test('a favorite shows as saved only once the brand has it, and a refusal says so', async () => {
  const value = run((slots) => {
    slots.creative_product = post(slots, ID);
  });
  const request = spyOn(http, 'request')
    .mockRejectedValueOnce(new Error('offline'))
    .mockResolvedValueOnce({ ...value, favorite: 'creative_product' });
  showStored(value);
  fireEvent.load(screen.getByRole('img', { name: 'Promo' }));
  fireEvent.click(screen.getByRole('button', { name: 'Open Promo' }));
  const dialog = within(await screen.findByRole('dialog', { name: 'Promo' }));
  await act(async () => {
    fireEvent.click(dialog.getByRole('button', { name: 'Save as favorite' }));
  });
  await waitFor(() => expect(dialog.getByRole('alert').textContent).toContain('wasn’t saved'));
  expect(
    dialog.getByRole('button', { name: 'Save as favorite' }).getAttribute('aria-pressed'),
  ).toBe('false');
  fireEvent.click(dialog.getByRole('button', { name: 'Save as favorite' }));
  const saved = await dialog.findByRole('button', { name: 'Your favorite' });
  expect(saved.getAttribute('aria-pressed')).toBe('true');
  expect(dialog.queryByRole('alert')).toBeNull();
  expect(request.mock.calls[1]?.[0]).toMatchObject({
    method: 'PUT',
    path: `/api/onboarding/starter-kit/${ID}/favorite`,
    body: { slot: 'creative_product' },
  });
});

test('on a later visit the saved favorite has the large place', () => {
  showStored({
    ...run((slots) => {
      slots.creative_product = post(slots, ID);
      slots.creative_hybrid = post(slots, SECOND);
    }),
    favorite: 'creative_hybrid',
  });
  fireEvent.load(screen.getByRole('img', { name: 'Promo' }));
  expect(names()[0]).toContain('Customer story');
});

test('a provider request, its review and its save are distinct from an available image', () => {
  show(
    run(({ creative_product: first, creative_brand_awareness: second, creative_hybrid: third }) => {
      for (const slot of [first, second, third]) {
        slot.status = 'running';
        slot.attempts = 1;
        slot.providerReservations = { image: 1, quality: 0 };
      }
      second.providerReservations.quality = 1;
      third.quality = APPROVED;
    }),
  );
  for (const status of [
    'Creating the image',
    'Reviewing the image and caption',
    'Saving to your library',
    '0 of 3 ready',
  ])
    expect(screen.getByText(status)).toBeTruthy();
  expect(screen.queryByRole('img')).toBeNull();
});
