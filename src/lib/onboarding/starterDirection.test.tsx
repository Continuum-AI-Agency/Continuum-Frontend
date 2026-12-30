import { afterEach, expect, mock, spyOn, test } from 'bun:test';
import { emptyStarterSlots } from '@continuum/contracts';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, renderHook } from '@testing-library/react';
import type { ReactNode } from 'react';
import { ApiError } from '@/lib/api/errors';
import { http } from '@/lib/api/http';
import { starterReferencesQueryKey, starterRefusalCode } from './starterDirection';
import { useOnboardingStarter } from './starterKit';

const BRAND = '00000000-0000-4000-8000-0000000000b2';
const RUN = {
  id: BRAND,
  brandId: BRAND,
  status: 'queued',
  slots: emptyStarterSlots(),
  updatedAt: '2026-12-29T00:00:00Z',
  fundedBy: 'continuum',
};
afterEach(() => {
  cleanup();
  mock.restore();
});

test('only a refusal the server named counts as one', () => {
  expect(starterRefusalCode(new ApiError('x', 409, 'reference_unavailable'))).toBe(
    'reference_unavailable',
  );
  expect(starterRefusalCode(new ApiError('x', 409, 'something_else'))).toBeNull();
  expect(starterRefusalCode(new ApiError('x', 503, 'direction_stale'))).toBeNull();
  expect(starterRefusalCode(new Error('x'))).toBeNull();
});

test('the decision is sent as made, and an outdated one reads the photos again', async () => {
  const client = new QueryClient();
  const request = spyOn(http, 'request').mockResolvedValue(RUN);
  const { result } = renderHook(() => useOnboardingStarter(BRAND), {
    wrapper: ({ children }: { children: ReactNode }) => (
      <QueryClientProvider client={client}>{children}</QueryClientProvider>
    ),
  });
  const decision = {
    direction: { kind: 'references' as const, referenceIds: ['library:1'] },
    directionRevision: 'r1',
  };
  await result.current.startWithDirection(null, decision);
  const sent = request.mock.calls.map(([options]) => options).filter((o) => o.method === 'POST');
  expect(sent[0]?.body).toEqual({ brandId: BRAND, inspiration: null, ...decision });

  client.setQueryData(starterReferencesQueryKey(BRAND), {});
  request.mockRejectedValue(new ApiError('x', 409, 'direction_stale'));
  await expect(result.current.startWithDirection(null, decision)).rejects.toThrow('x');
  expect(client.getQueryState(starterReferencesQueryKey(BRAND))?.isInvalidated).toBe(true);
});
