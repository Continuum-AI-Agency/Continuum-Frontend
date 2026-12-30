import { afterEach, expect, mock, spyOn, test } from 'bun:test';
import type { StarterDirection, StarterReferences } from '@continuum/contracts';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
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
}: {
  initial?: StarterDirection | null;
  waiting?: boolean;
  onDecide?: ReturnType<typeof mock<(decision: StarterDecision) => Promise<void>>>;
} = {}) {
  function Page() {
    const [value, setValue] = useState<StarterDirection | null>(initial);
    return (
      <StarterDirectionPicker
        brandId={BRAND}
        waiting={waiting}
        value={value}
        onChange={setValue}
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
const pick = (n: number) =>
  fireEvent.click(screen.getByRole('button', { name: `Instagram: Photo ${n}` }));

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
  await act(async () => {
    fireEvent.click(screen.getByRole('button', { name: 'Use these 3 photos' }));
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
    fireEvent.click(screen.getByRole('button', { name: 'Skip photos' }));
  });
  expect(onDecide).toHaveBeenCalledWith({ direction: { kind: 'skipped' } });
});

test('a saved choice comes back, without a photo that is no longer offered', async () => {
  spyOn(http, 'request').mockResolvedValue(answer());
  show({ initial: { kind: 'references', referenceIds: ['instagram:2', 'instagram:gone'] } });
  const chosen = await screen.findByRole('button', { name: 'Instagram: Photo 2' });
  expect(chosen.getAttribute('aria-pressed')).toBe('true');
  expect(screen.getByRole('button', { name: 'Use this photo' })).toBeTruthy();
});

test('a brand without photos chooses what its posts show', async () => {
  spyOn(http, 'request').mockResolvedValue(
    answer({ references: [], styles: [{ style: 'people', basis: 'Families in Mérida' }] }),
  );
  const onDecide = show();
  fireEvent.click(await screen.findByRole('radio', { name: /People/ }));
  expect(screen.getByText('From your brand: “Families in Mérida”')).toBeTruthy();
  await act(async () => {
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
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
  fireEvent.click(screen.getByRole('button', { name: 'Use this photo' }));
  await waitFor(() => expect(screen.getByRole('alert').textContent).toContain('confirm it again'));
  expect(screen.getByText('1 of 4 chosen')).toBeTruthy();
});

test('a photo that does not load cannot be chosen', async () => {
  spyOn(http, 'request').mockResolvedValue(answer({ references: [photo(1)] }));
  show();
  const tile = await screen.findByRole('button', { name: 'Instagram: Photo 1' });
  fireEvent.error(tile.querySelector('img') as HTMLImageElement);
  expect((tile as HTMLButtonElement).disabled).toBe(true);
});

test('photos remain selectable while material is read but neither action can start posts', async () => {
  spyOn(http, 'request').mockResolvedValue(answer());
  const onDecide = show({ waiting: true });
  await screen.findByRole('button', { name: 'Instagram: Photo 1' });
  pick(1);
  const use = screen.getByRole('button', { name: 'Use this photo' }) as HTMLButtonElement;
  const skip = screen.getByRole('button', { name: 'Skip photos' }) as HTMLButtonElement;
  expect(use.disabled).toBe(true);
  expect(skip.disabled).toBe(true);
  fireEvent.click(use);
  fireEvent.click(skip);
  expect(onDecide).not.toHaveBeenCalled();
});
