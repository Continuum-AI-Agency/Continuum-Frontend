import { afterEach, beforeEach, describe, expect, it, mock } from 'bun:test';
import { act, cleanup, fireEvent, screen } from '@testing-library/react';
import { render } from '@/i18n/__tests__/render';
import { createCalendarStoreStub } from '@/lib/organic/testing/calendarStoreStub';

// happy-dom does not expose SyntaxError on its window object; @testing-library/dom needs it.
(globalThis as unknown as { window: { SyntaxError: typeof SyntaxError } }).window.SyntaxError =
  SyntaxError;

// A plain <img> that keeps the onError the component wires, so a load failure can be fired.
mock.module('next/image', () => ({
  default: ({
    src,
    alt,
    onError,
    onLoad,
  }: {
    src: string;
    alt: string;
    onError?: () => void;
    onLoad?: () => void;
  }) => <img src={src} alt={alt} onError={onError} onLoad={onLoad} />,
}));

// The re-sign is the test's to answer: each sign POST waits until the test settles it. The
// HTTP client is the seam (as in useDraftWithFreshMedia.test.tsx): a module mock of the sign
// helper itself would outlive this file and replace it for every file run after it.
type PendingSign = { answer: (url: string | null) => void };
const pendingSigns: PendingSign[] = [];
const requestMock = mock(
  (_args: { path: string; method?: string; body?: unknown }) =>
    new Promise<unknown>((resolve, reject) => {
      pendingSigns.push({
        answer: (url) =>
          url
            ? resolve({ signedUrl: url, expiresAt: new Date(Date.now() + 3_600_000).toISOString() })
            : reject(new Error('404 sign_failed')),
      });
    }),
);
mock.module('@/lib/api/http', () => ({
  request: requestMock,
  http: { request: requestMock },
}));

const store = {
  beginEditingDraft: mock((_id: string) => undefined),
  accountContext: { brandId: 'b1' },
};
mock.module('@/lib/organic/store', () => createCalendarStoreStub(store));

const { DraftCardMedia, draftMediaIdentity } = await import('./DraftCardMedia');
const { resetSignedUrlCache } = await import('@/lib/organic/hyperframeSign');
const { resetDraftMediaMissing, useDraftMediaMissing } = await import(
  '@/components/organic/hooks/useDraftMediaMissing'
);

import type { OrganicCalendarDraft } from './types';

function draftWithImage(storagePath: string, id = 'draft-1'): OrganicCalendarDraft {
  return {
    id,
    title: 'Launch post',
    summary: '',
    timeLabel: '9:00 AM',
    dateLabel: 'Mon, Jan 1',
    status: 'draft',
    platforms: ['instagram'],
    format: 'Post',
    objective: 'Engagement',
    captionPreview: '',
    tags: [],
    mediaCount: 1,
    // No bucket and no assetId: nothing to re-sign, so the test makes no request.
    publishingAssets: [
      {
        role: 'primary',
        kind: 'image',
        storagePath,
        storageUrl: `https://storage.test/${storagePath}?token=abc`,
      },
    ],
  };
}

function storedDraft(storagePath: string, id = 'draft-1'): OrganicCalendarDraft {
  const draft = draftWithImage(storagePath, id);
  return {
    ...draft,
    publishingAssets: (draft.publishingAssets ?? []).map((asset) => ({
      ...asset,
      bucket: 'brand-profile-assets',
      storageUrl: `https://storage.test/${storagePath}?token=expired`,
    })),
  };
}

// What the week card reads: the shared record, by durable identity.
function CardBadge({ draft }: { draft: OrganicCalendarDraft }) {
  return useDraftMediaMissing(draft.id, draftMediaIdentity(draft)) ? (
    <span data-testid="card-badge" />
  ) : null;
}

async function answerSign(url: string | null) {
  await act(async () => {
    for (const pending of pendingSigns.splice(0)) pending.answer(url);
  });
}

beforeEach(() => {
  store.beginEditingDraft.mockClear();
  requestMock.mockClear();
  pendingSigns.length = 0;
  resetSignedUrlCache();
  resetDraftMediaMissing();
});

afterEach(() => {
  cleanup();
});

describe('DraftCardMedia', () => {
  it('renders the image while it loads', () => {
    render(<DraftCardMedia draft={draftWithImage('b1/a.png')} />);
    expect(screen.getByRole('img', { name: 'Launch post' })).toBeTruthy();
    expect(screen.queryByTestId('draft-media-missing')).toBeNull();
  });

  it('an image that fails to load becomes a media-missing state, not a blank tile', () => {
    render(<DraftCardMedia draft={draftWithImage('b1/gone.png')} />);
    act(() => {
      fireEvent.error(screen.getByRole('img', { name: 'Launch post' }));
    });
    expect(screen.getByTestId('draft-media-missing')).toBeTruthy();
    expect(screen.getByText('Media missing')).toBeTruthy();
    expect(screen.queryByRole('img', { name: 'Launch post' })).toBeNull();
  });

  it('Reattach opens the draft in the editor by default', () => {
    render(<DraftCardMedia draft={draftWithImage('b1/gone.png')} />);
    act(() => {
      fireEvent.error(screen.getByRole('img', { name: 'Launch post' }));
    });
    fireEvent.click(screen.getByRole('button', { name: 'Reattach' }));
    expect(store.beginEditingDraft).toHaveBeenCalledWith('draft-1');
  });

  it('Reattach goes where the surface says when it says', () => {
    const onReattach = mock(() => undefined);
    render(<DraftCardMedia draft={draftWithImage('b1/gone.png')} onReattach={onReattach} />);
    act(() => {
      fireEvent.error(screen.getByRole('img', { name: 'Launch post' }));
    });
    fireEvent.click(screen.getByRole('button', { name: 'Reattach' }));
    expect(onReattach).toHaveBeenCalledTimes(1);
    expect(store.beginEditingDraft).not.toHaveBeenCalled();
  });

  it('new media on the same draft clears the state: the failure belonged to the old object', () => {
    const { rerender } = render(<DraftCardMedia draft={draftWithImage('b1/gone.png')} />);
    act(() => {
      fireEvent.error(screen.getByRole('img', { name: 'Launch post' }));
    });
    expect(screen.getByTestId('draft-media-missing')).toBeTruthy();
    rerender(<DraftCardMedia draft={draftWithImage('b1/replacement.png')} />);
    expect(screen.queryByTestId('draft-media-missing')).toBeNull();
    expect(screen.getByRole('img', { name: 'Launch post' })).toBeTruthy();
  });
});

describe('DraftCardMedia with a stored (expired) signed URL', () => {
  it('an expired stored URL on an object that exists recovers through the re-sign: image, no badge', async () => {
    const draft = storedDraft('b1/present.png');
    render(
      <>
        <DraftCardMedia draft={draft} />
        <CardBadge draft={draft} />
      </>,
    );
    // The stored URL fails before the re-sign answers: held, never reported.
    act(() => {
      fireEvent.error(screen.getByRole('img', { name: 'Launch post' }));
    });
    expect(screen.queryByTestId('draft-media-missing')).toBeNull();
    expect(screen.queryByTestId('card-badge')).toBeNull();

    await answerSign('https://storage.test/b1/present.png?token=fresh');
    const image = screen.getByRole('img', { name: 'Launch post' });
    expect(image.getAttribute('src')).toBe('https://storage.test/b1/present.png?token=fresh');
    act(() => {
      fireEvent.load(image);
    });
    expect(screen.queryByTestId('draft-media-missing')).toBeNull();
    expect(screen.queryByTestId('card-badge')).toBeNull();
  });

  it('a freshly signed URL that fails to load is media missing, on every surface', async () => {
    const draft = storedDraft('b1/gone.png');
    render(
      <>
        <DraftCardMedia draft={draft} />
        <CardBadge draft={draft} />
      </>,
    );
    await answerSign('https://storage.test/b1/gone.png?token=fresh');
    act(() => {
      fireEvent.error(screen.getByRole('img', { name: 'Launch post' }));
    });
    expect(screen.getByTestId('draft-media-missing')).toBeTruthy();
    expect(screen.getByTestId('card-badge')).toBeTruthy();
  });

  it('a re-sign the server refuses, with a stored URL that fails too, is media missing', async () => {
    const draft = storedDraft('b1/gone.png');
    render(<DraftCardMedia draft={draft} />);
    act(() => {
      fireEvent.error(screen.getByRole('img', { name: 'Launch post' }));
    });
    expect(screen.queryByTestId('draft-media-missing')).toBeNull();
    await answerSign(null);
    expect(screen.getByTestId('draft-media-missing')).toBeTruthy();
  });

  it('a transient failure does not stick: the tile retries the URL and clears when it loads', async () => {
    const probes: Array<{ src: string; onload: (() => void) | null }> = [];
    const RealImage = window.Image;
    (window as unknown as { Image: unknown }).Image = class {
      src = '';
      onload: (() => void) | null = null;
      constructor() {
        probes.push(this);
      }
    };
    try {
      const draft = storedDraft('b1/flaky.png');
      render(
        <>
          <DraftCardMedia draft={draft} />
          <CardBadge draft={draft} />
        </>,
      );
      await answerSign('https://storage.test/b1/flaky.png?token=fresh');
      act(() => {
        fireEvent.error(screen.getByRole('img', { name: 'Launch post' }));
      });
      expect(screen.getByTestId('draft-media-missing')).toBeTruthy();
      const probe = probes.find((item) => item.src.includes('flaky.png'));
      expect(probe?.src).toBe('https://storage.test/b1/flaky.png?token=fresh');

      act(() => {
        probe?.onload?.();
      });
      expect(screen.queryByTestId('draft-media-missing')).toBeNull();
      expect(screen.queryByTestId('card-badge')).toBeNull();
      expect(screen.getByRole('img', { name: 'Launch post' })).toBeTruthy();
    } finally {
      (window as unknown as { Image: unknown }).Image = RealImage;
    }
  });
});

describe('draftMediaIdentity', () => {
  it('is the storage path, so a re-signed URL is the same media', () => {
    expect(draftMediaIdentity(draftWithImage('b1/a.png'))).toBe('path:b1/a.png');
  });

  it('is the URL without its signature when there is no stored path', () => {
    const draft: OrganicCalendarDraft = {
      ...draftWithImage('b1/a.png'),
      publishingAssets: [],
      mediaSuggestion: { url: 'https://cdn.test/img.png?sig=1' } as never,
    };
    expect(draftMediaIdentity(draft)).toBe('url:https://cdn.test/img.png');
  });

  it('is null for a draft with no media', () => {
    expect(draftMediaIdentity({ ...draftWithImage('x'), publishingAssets: [] })).toBeNull();
  });
});
