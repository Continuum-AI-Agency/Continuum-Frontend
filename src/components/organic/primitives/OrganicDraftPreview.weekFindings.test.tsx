import { afterAll, beforeEach, describe, expect, it, mock } from 'bun:test';
import type { MediaAsset } from '@continuum/contracts';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { type ReactNode, useState } from 'react';
import { render as rtlRender } from '@/i18n/__tests__/render';
import { createCalendarStoreStub } from '@/lib/organic/testing/calendarStoreStub';
import type { OrganicCalendarDraft } from './types';

(globalThis as unknown as { window: { SyntaxError: typeof SyntaxError } }).window.SyntaxError =
  SyntaxError;

const apiCalls: { path: string; method?: string }[] = [];
const request = mock((options: { path: string; method?: string }) => {
  apiCalls.push(options);
  if (options.path.includes('/publish-accounts')) return Promise.resolve({ accounts: [] });
  if (options.path.includes('/publish-plan')) return new Promise(() => {});
  return Promise.resolve({ updated_at: 'T1' });
});
mock.module('@/lib/api/http', () => ({ request, http: { request } }));

const updateDraft = mock();
mock.module('@/lib/organic/store', () =>
  createCalendarStoreStub({
    updateDraft,
    accountContext: { accountIds: {}, accountOptions: {}, brandId: null },
    editingDraftId: null,
  }),
);
mock.module('./AiStudioHandoffContext', () => ({ useOpenDraftInAiStudio: () => undefined }));
mock.module('./MediaSelectPopover', () => ({
  MediaSelectPopover: ({ anchor }: { anchor: ReactNode }) => <>{anchor}</>,
}));

let role: 'owner' | 'viewer' | undefined = 'owner';
mock.module('@/lib/library/useBrandRole', () => ({
  useBrandRole: () => role,
  canEditLibrary: (held: string | undefined) => held !== undefined && held !== 'viewer',
}));

const BRAND = '00000000-0000-4000-8000-0000000000b1';
const ASSET: MediaAsset = {
  id: '00000000-0000-4000-8000-000000000001',
  brandId: BRAND,
  kind: 'image',
  bucket: 'media-library',
  storagePath: 'rain.jpg',
  fileName: 'rain.jpg',
  mimeType: 'image/jpeg',
  source: 'upload',
  status: 'ready',
  tags: [],
  detectedObjects: [],
  hasImageEmbedding: false,
  createdAt: '2027-01-01T00:00:00Z',
  updatedAt: '2027-01-01T00:00:00Z',
  signedUrl: 'https://cdn.example/rain-full.jpg',
};

// The Library as its own routes answer it: a signed URL by asset id, and the asset itself.
let signable = true;
let inLibrary = true;
const libraryCalls: string[] = [];
const realFetch = globalThis.fetch;
globalThis.fetch = mock(async (input: RequestInfo | URL) => {
  const url = String(input);
  libraryCalls.push(url);
  if (url.startsWith('/api/library/sign')) {
    return signable
      ? Response.json({ signedUrl: 'https://cdn.example/rain-thumb.jpg' })
      : Response.json({ error: 'Asset not found' }, { status: 404 });
  }
  if (url.startsWith('/api/library/assets')) {
    return Response.json({ items: inLibrary ? [ASSET] : [], nextOffset: null });
  }
  return Response.json({}, { status: 404 });
}) as unknown as typeof fetch;

afterAll(() => {
  globalThis.fetch = realFetch;
  mock.restore();
});

import { ToastProvider } from '@/components/ui/ToastProvider';
import { OrganicDraftPreview } from './OrganicDraftPreview';

function Providers({ children }: { children: ReactNode }) {
  const [client] = useState(
    () => new QueryClient({ defaultOptions: { queries: { retry: false } } }),
  );
  return (
    <QueryClientProvider client={client}>
      <ToastProvider>{children}</ToastProvider>
    </QueryClientProvider>
  );
}

const suggestion = {
  assetId: ASSET.id,
  versionId: null,
  title: 'Rainy street',
  width: 1080,
  height: 1350,
  similarity: 0.82,
};
const draftWith = (
  mediaSuggestion: OrganicCalendarDraft['mediaSuggestion'],
  over: Partial<OrganicCalendarDraft> = {},
): OrganicCalendarDraft => ({
  id: 'draft-1',
  backendDraftId: 'row-1',
  clientKey: 'draft-1',
  title: 'Rain',
  summary: '',
  captionPreview: 'Rainy afternoons taste better together.',
  platforms: ['instagram'],
  format: 'post',
  objective: '',
  timeLabel: '3:00 PM',
  dateLabel: '2027-01-05',
  status: 'draft',
  mediaCount: 0,
  tags: [],
  mediaSuggestion: { mediaStatus: 'pending', ...mediaSuggestion },
  ...over,
});
const show = (draft: OrganicCalendarDraft) =>
  rtlRender(<OrganicDraftPreview draft={draft} brandProfileId={BRAND} />, { wrapper: Providers });
const useButton = () => screen.queryByRole('button', { name: 'Use this image' });
const settle = () => new Promise((resolve) => setTimeout(resolve, 30));
const writes = () => apiCalls.filter((call) => call.method && call.method !== 'GET');

beforeEach(() => {
  cleanup();
  localStorage.clear();
  role = 'owner';
  signable = true;
  inLibrary = true;
  apiCalls.length = 0;
  libraryCalls.length = 0;
  updateDraft.mockClear();
});

describe('the Library image suggested for a draft', () => {
  it('is shown with its picture and title, and changes nothing by itself', async () => {
    show(draftWith({ librarySuggestion: suggestion }));
    expect(await screen.findByRole('button', { name: 'Use this image' })).toBeTruthy();
    expect(screen.getByText('Rainy street')).toBeTruthy();
    expect(screen.getByAltText('Rainy street').getAttribute('src')).toContain('rain-thumb.jpg');
    expect(updateDraft).not.toHaveBeenCalled();
    expect(writes()).toEqual([]);
  });

  // What planning really leaves: rough storyboard frames, which are a sketch and not the media.
  it('is shown beside the storyboard of a planned post', async () => {
    show(
      draftWith({
        librarySuggestion: suggestion,
        blueprintReady: true,
        textReady: true,
        storyboard: [
          {
            role: 'primary',
            bucket: 'brand-profile-assets',
            storagePath: 'brand/organic/draft-1/preview/frame.png',
            storageUrl: 'https://cdn.example/frame.png',
            format: 'post',
          },
        ],
      }),
    );
    expect(await screen.findByRole('button', { name: 'Use this image' })).toBeTruthy();
  });

  it('is attached through the same write as a Library pick, once a person asks', async () => {
    const draft = draftWith({ librarySuggestion: suggestion });
    show(draft);
    fireEvent.click(await screen.findByRole('button', { name: 'Use this image' }));
    await waitFor(() => expect(updateDraft).toHaveBeenCalled());

    const mutate = updateDraft.mock.calls[0]?.[1] as (
      d: OrganicCalendarDraft,
    ) => OrganicCalendarDraft;
    const after = mutate(draft);
    expect(after.publishingAssets).toMatchObject([{ assetId: ASSET.id, storagePath: 'rain.jpg' }]);
    expect(after.mediaSuggestion?.mediaStatus).toBe('user_supplied');
  });

  it('says so when the image left the Library, and attaches nothing', async () => {
    show(draftWith({ librarySuggestion: suggestion }));
    const button = await screen.findByRole('button', { name: 'Use this image' });
    inLibrary = false;
    fireEvent.click(button);
    expect(await screen.findByText('This image is no longer in your Library.')).toBeTruthy();
    expect(updateDraft).not.toHaveBeenCalled();
  });

  it('stays dismissed, with no request sent', async () => {
    const draft = draftWith({ librarySuggestion: suggestion });
    show(draft);
    fireEvent.click(await screen.findByRole('button', { name: 'Dismiss suggestion' }));
    expect(useButton()).toBeNull();
    expect(updateDraft).not.toHaveBeenCalled();
    expect(writes()).toEqual([]);

    cleanup();
    show(draft);
    await settle();
    expect(useButton()).toBeNull();
    // Another image for the same draft is a new offer.
    cleanup();
    show(draftWith({ librarySuggestion: { ...suggestion, assetId: `${ASSET.id.slice(0, -1)}2` } }));
    expect(await screen.findByRole('button', { name: 'Use this image' })).toBeTruthy();
  });

  it.each([
    [
      'has media',
      draftWith(
        { librarySuggestion: suggestion, mediaStatus: 'user_supplied' },
        {
          publishingAssets: [
            {
              role: 'primary',
              kind: 'image',
              slideIndex: 0,
              storagePath: 'own.jpg',
              storageUrl: 'https://cdn.example/own.jpg',
            },
          ],
        },
      ),
    ],
    [
      'has media on the way',
      draftWith({ librarySuggestion: suggestion, mediaStatus: 'generating' }),
    ],
    ['is scheduled', draftWith({ librarySuggestion: suggestion }, { status: 'scheduled' })],
    ['is published', draftWith({ librarySuggestion: suggestion }, { status: 'published' })],
    ['became a carousel', draftWith({ librarySuggestion: suggestion }, { format: 'carousel' })],
    ['has none', draftWith({ librarySuggestion: null })],
  ])('is not offered when the post %s', async (_when, draft) => {
    show(draft);
    await settle();
    expect(useButton()).toBeNull();
    expect(libraryCalls.filter((url) => url.startsWith('/api/library/sign'))).toEqual([]);
  });

  it('is not offered when the image can no longer be signed', async () => {
    signable = false;
    show(draftWith({ librarySuggestion: suggestion }));
    await waitFor(() => expect(libraryCalls.length).toBeGreaterThan(0));
    await settle();
    expect(useButton()).toBeNull();
    expect(screen.queryByText('Rainy street')).toBeNull();
  });

  it.each([
    'viewer',
    undefined,
  ] as const)('is not offered to a member whose role is %s', async (held) => {
    role = held;
    show(draftWith({ librarySuggestion: suggestion }));
    await settle();
    expect(useButton()).toBeNull();
  });
});

describe('the note about a repeated picture', () => {
  it('names the other post', () => {
    show(draftWith({ repeatedScene: { draftId: 'x', title: 'Rain special', similarity: 0.9 } }));
    expect(screen.getByText(/looks a lot like your post “Rain special”/)).toBeTruthy();
  });

  it('still says it when the other post has no title', () => {
    show(draftWith({ repeatedScene: { draftId: 'x', title: null, similarity: 0.9 } }));
    expect(screen.getByText(/looks a lot like another post/)).toBeTruthy();
  });

  it('is absent when nothing repeats, and once the post has its own media', () => {
    show(draftWith({ repeatedScene: null }));
    expect(screen.queryByText(/looks a lot like/)).toBeNull();
    cleanup();
    show(
      draftWith({
        mediaStatus: 'user_supplied',
        repeatedScene: { draftId: 'x', title: null, similarity: 0.9 },
      }),
    );
    expect(screen.queryByText(/looks a lot like/)).toBeNull();
  });
});
