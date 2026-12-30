import { afterEach, expect, mock, spyOn, test } from 'bun:test';
import type { StarterDirection, StarterReferences } from '@continuum/contracts';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { useState } from 'react';
import { render } from '@/i18n/__tests__/render';
import { ApiError } from '@/lib/api/errors';
import { http } from '@/lib/api/http';
import { type StarterDecision, StarterDirectionPicker } from '.';

const BRAND = '00000000-0000-4000-8000-0000000000b2';
afterEach(() => {
  cleanup();
  mock.restore();
});

const photo = (n: number): StarterReferences['references'][number] => ({
  id: `instagram:${n}`,
  source: 'instagram',
  imageUrl: `https://cdn.test/${n}.jpg`,
  sourceUrl: null,
  title: `Photo ${n}`,
  publishedAt: null,
});
const answer = (patch: Partial<StarterReferences> = {}): StarterReferences => ({
  brandId: BRAND,
  previewRunId: null,
  revision: 'r1',
  references: [1, 2, 3, 4, 5].map(photo),
  unavailable: [],
  styles: [],
  ...patch,
});

function show({
  initial = null,
  waiting = false,
  onDecide = mock(async (_decision: StarterDecision) => {}),
  onChange = mock((_value: StarterDirection | null) => {}),
}: {
  initial?: StarterDirection | null;
  waiting?: boolean;
  onDecide?: ReturnType<typeof mock<(decision: StarterDecision) => Promise<void>>>;
  onChange?: ReturnType<typeof mock<(value: StarterDirection | null) => void>>;
} = {}) {
  function Page() {
    const [value, setValue] = useState<StarterDirection | null>(initial);
    return (
      <StarterDirectionPicker
        brandId={BRAND}
        waiting={waiting}
        value={value}
        onChange={(next) => {
          onChange(next);
          setValue(next);
        }}
        onDecide={onDecide}
      />
    );
  }
  render(
    <QueryClientProvider client={new QueryClient()}>
      <Page />
    </QueryClientProvider>,
  );
  return onDecide;
}
const tile = (n: number) =>
  screen.getByRole('button', { name: `Instagram: Photo ${n}` }) as HTMLButtonElement;
const pick = (n: number) => fireEvent.click(tile(n));
const picture = (n: number) => tile(n).querySelector('img') as HTMLImageElement;
const load = (...photos: number[]) => {
  for (const n of photos) fireEvent.load(picture(n));
};
const button = (name: string) => screen.getByRole('button', { name }) as HTMLButtonElement;
const suggestedTiles = () =>
  [1, 2, 3, 4, 5].filter((n) => within(tile(n)).queryByText('Suggested') !== null);

test('chosen photos are counted, stop at the limit and are sent with their revision', async () => {
  spyOn(http, 'request').mockResolvedValue(answer());
  const onDecide = show();
  await screen.findByRole('list', { name: 'Your photos' });
  expect(screen.getByText('0 of 4 chosen')).toBeTruthy();
  for (const n of [1, 2, 3, 4]) pick(n);
  const fifth = screen.getByRole('button', { name: 'Instagram: Photo 5' });
  expect(fifth.getAttribute('aria-disabled')).toBe('true');
  pick(5);
  expect(fifth.getAttribute('aria-pressed')).toBe('false');
  pick(1);
  expect(screen.getByText('3 of 4 chosen')).toBeTruthy();
  load(2, 3, 4);
  await act(async () => {
    fireEvent.click(screen.getByRole('button', { name: 'Create 3 posts with these 3 photos' }));
  });
  expect(onDecide).toHaveBeenCalledWith({
    direction: {
      kind: 'references',
      referenceIds: ['instagram:2', 'instagram:3', 'instagram:4'],
    },
    directionRevision: 'r1',
  });
});

test('photos can be skipped while they are still being looked for', async () => {
  spyOn(http, 'request').mockReturnValue(new Promise(() => {}));
  const onDecide = show();
  await act(async () => {
    fireEvent.click(button('Create 3 posts without photos'));
  });
  expect(onDecide).toHaveBeenCalledWith({ direction: { kind: 'skipped' } });
});

test('a saved choice comes back, without a photo that is no longer offered', async () => {
  spyOn(http, 'request').mockResolvedValue(answer());
  show({ initial: { kind: 'references', referenceIds: ['instagram:2', 'instagram:gone'] } });
  const chosen = await screen.findByRole('button', { name: 'Instagram: Photo 2' });
  expect(chosen.getAttribute('aria-pressed')).toBe('true');
  expect(button('Create 3 posts with this photo').disabled).toBe(true);
  expect(screen.getByText('Waiting for the photos you chose to load.')).toBeTruthy();
  load(1, 2, 3);
  expect(button('Create 3 posts with this photo').disabled).toBe(false);
  expect(suggestedTiles()).toEqual([]);
});

test('the first photos that can be seen are suggested, and sent only when confirmed', async () => {
  spyOn(http, 'request').mockResolvedValue(answer());
  const onChange = mock((_value: StarterDirection | null) => {});
  const onDecide = show({ onChange });
  await screen.findByRole('list', { name: 'Your photos' });
  load(2, 3, 4);
  // The first one may still arrive, and the suggestion must not change once it is there.
  expect(suggestedTiles()).toEqual([]);
  expect(button('Create 3 posts').disabled).toBe(true);
  fireEvent.error(picture(1));

  expect(suggestedTiles()).toEqual([2, 3, 4]);
  expect(tile(2).getAttribute('aria-pressed')).toBe('false');
  const use = button('Create 3 posts with these 3 photos');
  const sentence = document.getElementById(use.getAttribute('aria-describedby') ?? '');
  expect(sentence?.textContent).toBe(
    'Let’s build your first 3 posts around these 3 photos from your Instagram, so they look like you.',
  );
  expect(onChange).not.toHaveBeenCalled();
  expect(onDecide).not.toHaveBeenCalled();
  await act(async () => {
    fireEvent.click(use);
  });
  expect(onDecide).toHaveBeenCalledTimes(1);
  expect(onDecide).toHaveBeenCalledWith({
    direction: {
      kind: 'references',
      referenceIds: ['instagram:2', 'instagram:3', 'instagram:4'],
    },
    directionRevision: 'r1',
  });
});

test('a suggestion can be adjusted, and is not made again after that', async () => {
  spyOn(http, 'request').mockResolvedValue(answer());
  const onDecide = show();
  await screen.findByRole('list', { name: 'Your photos' });
  load(1, 2, 3);
  fireEvent.click(button('Change photos'));
  expect(screen.getByText('3 of 4 chosen')).toBeTruthy();
  expect(suggestedTiles()).toEqual([]);
  expect(document.activeElement).toBe(tile(1));
  for (const n of [1, 2, 3]) pick(n);
  expect(suggestedTiles()).toEqual([]);
  expect(button('Create 3 posts').disabled).toBe(true);
  expect(onDecide).not.toHaveBeenCalled();
});

test('picking a photo replaces the suggestion with that photo alone', async () => {
  spyOn(http, 'request').mockResolvedValue(answer());
  show();
  await screen.findByRole('list', { name: 'Your photos' });
  load(1, 2, 3, 5);
  pick(5);
  expect(suggestedTiles()).toEqual([]);
  expect(screen.getByText('1 of 4 chosen')).toBeTruthy();
  expect(button('Create 3 posts with this photo').disabled).toBe(false);
});

test('nothing is suggested while the photos may still change', async () => {
  spyOn(http, 'request').mockResolvedValue(answer());
  show({ waiting: true });
  await screen.findByRole('list', { name: 'Your photos' });
  load(1, 2, 3);
  expect(suggestedTiles()).toEqual([]);
  expect(button('Create 3 posts').disabled).toBe(true);
});

test('a style the brand’s own words support is suggested when there are no photos', async () => {
  spyOn(http, 'request').mockResolvedValue(
    answer({
      references: [],
      styles: [
        { style: 'graphic', basis: null },
        { style: 'people', basis: 'Families in Mérida' },
      ],
    }),
  );
  const onDecide = show();
  await screen.findByText('Let’s fill your first 3 posts with people like your customers.');
  expect(screen.getAllByText('Suggested')).toHaveLength(1);
  expect(screen.getByRole('radio', { name: /People/ }).getAttribute('aria-checked')).toBe('false');
  await act(async () => {
    fireEvent.click(button('Create 3 posts'));
  });
  expect(onDecide).toHaveBeenCalledWith({
    direction: { kind: 'style', style: 'people' },
    directionRevision: 'r1',
  });
});

test('a style saved earlier is not sent unseen once there are photos', async () => {
  spyOn(http, 'request').mockResolvedValue(
    answer({ styles: [{ style: 'people', basis: 'Families in Mérida' }] }),
  );
  show({ initial: { kind: 'style', style: 'people' } });
  await screen.findByRole('list', { name: 'Your photos' });
  expect(screen.queryByRole('radio')).toBeNull();
  expect(button('Create 3 posts').disabled).toBe(true);
});

test('a brand without photos chooses what its posts show', async () => {
  spyOn(http, 'request').mockResolvedValue(
    answer({ references: [], styles: [{ style: 'people', basis: 'Families in Mérida' }] }),
  );
  const onDecide = show();
  fireEvent.click(await screen.findByRole('radio', { name: /People/ }));
  expect(screen.getByText('From your brand: “Families in Mérida”')).toBeTruthy();
  await act(async () => {
    fireEvent.click(screen.getByRole('button', { name: 'Create 3 posts' }));
  });
  expect(onDecide).toHaveBeenCalledWith({
    direction: { kind: 'style', style: 'people' },
    directionRevision: 'r1',
  });
});

test('a source that could not be read is named, not reported as empty', async () => {
  spyOn(http, 'request').mockResolvedValue(answer({ unavailable: ['website'] }));
  show();
  expect(await screen.findByText('We couldn’t read: Your website.')).toBeTruthy();
});

test('a read that fails can be repeated', async () => {
  const request = spyOn(http, 'request')
    .mockRejectedValueOnce(new Error('offline'))
    .mockResolvedValueOnce(answer());
  show();
  fireEvent.click(await screen.findByRole('button', { name: 'Look for photos again' }));
  expect(await screen.findByRole('list', { name: 'Your photos' })).toBeTruthy();
  expect(request).toHaveBeenCalledTimes(2);
});

test('an outdated choice is explained and stays on screen', async () => {
  spyOn(http, 'request').mockResolvedValue(answer());
  const onDecide = mock(async (_decision: StarterDecision) => {
    throw new ApiError('Changed.', 409, 'direction_stale');
  });
  show({ onDecide });
  await screen.findByRole('list', { name: 'Your photos' });
  pick(1);
  load(1);
  fireEvent.click(button('Create 3 posts with this photo'));
  await waitFor(() => expect(screen.getByRole('alert').textContent).toContain('confirm it again'));
  expect(screen.getByText('1 of 4 chosen')).toBeTruthy();
});

test('a photo that does not load cannot be chosen or sent', async () => {
  spyOn(http, 'request').mockResolvedValue(answer());
  const onDecide = show({
    initial: { kind: 'references', referenceIds: ['instagram:1', 'instagram:2'] },
  });
  await screen.findByRole('list', { name: 'Your photos' });
  load(2);
  fireEvent.error(picture(1));
  expect(tile(1).disabled).toBe(true);
  expect(screen.getByText('1 of 4 chosen')).toBeTruthy();
  await act(async () => {
    fireEvent.click(button('Create 3 posts with this photo'));
  });
  expect(onDecide.mock.calls[0]?.[0].direction).toEqual({
    kind: 'references',
    referenceIds: ['instagram:2'],
  });
});

test('when no photo loads, they can be read again or replaced by a style', async () => {
  const request = spyOn(http, 'request').mockResolvedValue(
    answer({ references: [photo(1)], styles: [{ style: 'people', basis: 'Families in Mérida' }] }),
  );
  show();
  await screen.findByRole('list', { name: 'Your photos' });
  fireEvent.error(picture(1));
  expect(screen.getByRole('radio', { name: /People/ })).toBeTruthy();
  await act(async () => {
    fireEvent.click(button('Look for photos again'));
  });
  expect(request).toHaveBeenCalledTimes(2);
  // The same address is tried again.
  await waitFor(() => expect(picture(1)).toBeTruthy());
  load(1);
  expect(screen.queryByRole('radio')).toBeNull();
  expect(button('Create 3 posts with this photo').disabled).toBe(false);
});

test('photos remain selectable while material is read but neither action can start posts', async () => {
  spyOn(http, 'request').mockResolvedValue(answer());
  const onDecide = show({ waiting: true });
  await screen.findByRole('button', { name: 'Instagram: Photo 1' });
  pick(1);
  load(1);
  const use = button('Create 3 posts with this photo');
  const skip = button('Create 3 posts without photos');
  expect(use.disabled).toBe(true);
  expect(skip.disabled).toBe(true);
  fireEvent.click(use);
  fireEvent.click(skip);
  expect(onDecide).not.toHaveBeenCalled();
});
