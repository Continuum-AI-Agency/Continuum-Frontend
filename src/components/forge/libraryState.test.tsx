/**
 * Reviewing a Forge output in place.
 *
 * What this guards: Review reads the asset only when someone asks, opens the Library's own asset
 * detail over the Forge, refreshes the Forge's Library state when it closes, and says so (instead
 * of opening nothing) when the asset cannot be read. Open in Library stays beside it.
 */

import { afterEach, beforeEach, describe, expect, mock, test } from 'bun:test';
import type { MediaAsset } from '@continuum/contracts';

const ASSET = '33333333-3333-4333-8333-333333333333';
const BRAND = '22222222-2222-4222-8222-222222222222';
const lookupMock = mock(
  async (_brandId: string, _assetId: string): Promise<MediaAsset | null> =>
    ({ id: ASSET }) as MediaAsset,
);
mock.module('@/components/forge/RenderRowsImport', () => ({ lookupLibraryAsset: lookupMock }));
mock.module('@/components/library/detail/AssetDetailMessages', () => ({
  default: ({ asset, onClose }: { asset: MediaAsset; onClose: () => void }) => (
    <div data-testid="asset-detail">
      {asset.id}
      <button type="button" onClick={onClose}>
        close
      </button>
    </div>
  ),
}));

import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import {
  cleanup,
  fireEvent,
  screen,
  render as testingRender,
  waitFor,
} from '@/components/library/__tests__/renderWithCreativeI18n';
import { registerToastSink } from '@/components/ui/toast-imperative';
import { LibraryStateLine, ReviewInForge } from './libraryState';

function render(client: QueryClient) {
  return testingRender(
    <QueryClientProvider client={client}>
      <LibraryStateLine
        brandId={BRAND}
        assetId={ASSET}
        state={{
          assetId: ASSET,
          reviewStatus: 'in_review',
          versionNumber: 2,
          versionCount: 2,
          commentCount: 3,
        }}
      />
    </QueryClientProvider>,
  );
}

describe('ReviewInForge', () => {
  let toasts: string[] = [];
  let unregister: () => void = () => {};
  beforeEach(() => {
    toasts = [];
    lookupMock.mockClear();
    unregister = registerToastSink(({ title }) => toasts.push(String(title)));
  });
  afterEach(() => {
    unregister();
    cleanup();
  });

  test('reads the asset only on Review, opens the Library detail, refreshes state on close', async () => {
    const client = new QueryClient();
    const invalidated: unknown[] = [];
    const original = client.invalidateQueries.bind(client);
    client.invalidateQueries = ((filters?: { queryKey?: unknown }) => {
      invalidated.push(filters?.queryKey);
      return original(filters);
    }) as typeof client.invalidateQueries;
    render(client);
    expect(screen.getByText('Open in Library')).toBeTruthy();
    expect(lookupMock).not.toHaveBeenCalled();

    fireEvent.click(screen.getByTestId('forge-review-in-place'));
    await waitFor(() => expect(screen.getByTestId('asset-detail').textContent).toContain(ASSET));
    expect(lookupMock).toHaveBeenCalledWith(BRAND, ASSET);

    fireEvent.click(screen.getByText('close'));
    await waitFor(() => expect(screen.queryByTestId('asset-detail')).toBeNull());
    expect(invalidated).toContainEqual(['forge', BRAND, 'library-state']);
  });

  test('a click on Review or inside the review never reaches a clickable row around it', async () => {
    const rowClicks: string[] = [];
    testingRender(
      <QueryClientProvider client={new QueryClient()}>
        {/* biome-ignore lint/a11y/noStaticElementInteractions: stands in for a clickable ledger row */}
        {/* biome-ignore lint/a11y/useKeyWithClickEvents: same */}
        <div onClick={() => rowClicks.push('row')}>
          <ReviewInForge brandId={BRAND} assetId={ASSET}>
            pill
          </ReviewInForge>
        </div>
      </QueryClientProvider>,
    );
    fireEvent.click(screen.getByText('pill'));
    await waitFor(() => expect(screen.getByTestId('asset-detail')).toBeTruthy());
    fireEvent.click(screen.getByTestId('asset-detail'));
    expect(rowClicks).toEqual([]);
  });

  test('an asset the Library cannot return says so and opens nothing', async () => {
    lookupMock.mockImplementationOnce(async () => null);
    render(new QueryClient());
    fireEvent.click(screen.getByTestId('forge-review-in-place'));
    await waitFor(() => expect(toasts).toHaveLength(1));
    expect(toasts[0]).toContain('could not be opened');
    expect(screen.queryByTestId('asset-detail')).toBeNull();
  });
});
