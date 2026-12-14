import { afterEach, describe, expect, it, mock } from 'bun:test';
import { LIBRARY_API, type ListReviewEventsResponse, type MediaAsset } from '@continuum/contracts';
import {
  act,
  cleanup,
  render,
  waitFor,
} from '@/components/library/__tests__/renderWithCreativeI18n';

type BackendRead = (path: string) => Promise<unknown>;
let readBackend: BackendRead = async () => ({});
mock.module('@/lib/api/http', () => ({
  http: { request: ({ path }: { path: string }) => readBackend(path) },
}));

const { ReviewStatusControl } = await import('./ReviewStatusControl');

// Reads that land out of order: the read started when v1 came on stage is still in
// flight when the asset refreshes (as it does after every change) and a second read
// answers first with v1's decision. When the first, older read finally lands, the
// pill must keep the decision rather than put the stale state back.
const BRAND = '11111111-1111-4111-8111-111111111111';
const ASSET = '22222222-2222-4222-8222-222222222222';
const V1 = '33333333-3333-4333-8333-333333333333';
const V2 = '44444444-4444-4444-8444-444444444444';

const history = (v1Status: 'approved' | null): ListReviewEventsResponse => ({
  events: [],
  versions: [
    { versionId: V2, versionNumber: 2, isHead: true, reviewStatus: 'draft', reviewStateId: null },
    { versionId: V1, versionNumber: 1, isHead: false, reviewStatus: v1Status, reviewStateId: null },
  ],
});

afterEach(cleanup);

describe('ReviewStatusControl on an older version, reads out of order', () => {
  it('keeps the newer answer when an older read lands last', async () => {
    let releaseFirst: (answer: ListReviewEventsResponse) => void = () => {};
    let reads = 0;
    readBackend = (path) => {
      if (path.startsWith(LIBRARY_API.reviewLabels)) {
        return Promise.resolve({ labels: [], customStates: [] });
      }
      reads += 1;
      if (reads === 1) {
        return new Promise<ListReviewEventsResponse>((resolve) => {
          releaseFirst = resolve;
        });
      }
      return Promise.resolve(history('approved'));
    };

    const asset = { id: ASSET, brandId: BRAND, reviewStatus: 'draft' } as unknown as MediaAsset;
    const { container, rerender } = render(
      <ReviewStatusControl brandId={BRAND} asset={asset} version={{ id: V1, versionNumber: 1 }} />,
    );
    const pill = () => container.querySelector('[data-review-status]') as HTMLElement;
    // The modal hands a fresh asset object after a change: a second read starts.
    rerender(
      <ReviewStatusControl
        brandId={BRAND}
        asset={{ ...asset }}
        version={{ id: V1, versionNumber: 1 }}
      />,
    );
    await waitFor(() => expect(pill().getAttribute('data-review-status')).toBe('approved'));

    await act(async () => releaseFirst(history(null)));
    expect(pill().getAttribute('data-review-status')).toBe('approved');
    expect(pill().textContent).toContain('v1 · Approved');
  });
});
