import { afterEach, describe, expect, it } from 'bun:test';
import {
  CLEAN_COPY_EXPORT_ROUTE,
  type LibraryPlayback,
  type MediaAsset,
  PSD_STATIC_EXPORT_ROUTE,
  PUBLISH_PROVENANCE_RELEASED,
} from '@continuum/contracts';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useDeliveryExports } from '@/components/delivery/useDeliveryExports';
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@/components/library/__tests__/renderWithCreativeI18n';
import { clearLibraryPlaybackCache } from '@/lib/library/libraryPlayback';
import { registerStageVideo } from '@/lib/library/videoPoster';
import { AssetDownloadButton } from './AssetDownloadButton';

const realFetch = globalThis.fetch;
const realCreateElement = document.createElement.bind(document);

afterEach(() => {
  cleanup();
  globalThis.fetch = realFetch;
  document.createElement = realCreateElement;
  clearLibraryPlaybackCache();
  registerStageVideo(null);
});

function libraryAsset(overrides: Partial<MediaAsset> = {}): MediaAsset {
  return {
    id: 'asset-1',
    brandId: 'brand-1',
    kind: 'image',
    bucket: 'media-library',
    storagePath: 'brand-1/asset-1/hero.jpg',
    fileName: 'hero.jpg',
    mimeType: 'image/jpeg',
    source: 'upload',
    status: 'ready',
    reviewStatus: 'none',
    tags: [],
    detectedObjects: [],
    hasImageEmbedding: false,
    createdAt: '2026-08-01T00:00:00Z',
    updatedAt: '2026-08-01T00:00:00Z',
    signedUrl: 'https://cdn.test/hero.jpg',
    ...overrides,
  } as MediaAsset;
}

const videoAsset = () =>
  libraryAsset({ kind: 'video', fileName: 'hero.mov', mimeType: 'video/quicktime' });

const PLAYBACK: LibraryPlayback = {
  assetId: '9a1bb67e-5c2a-4c0f-9f26-3f9b2f9a9a22',
  assetVersionId: '1c1bb67e-5c2a-4c0f-9f26-3f9b2f9a9a33',
  rungs: [
    {
      role: 'proxy_1080',
      label: '1080p',
      width: 1920,
      height: 1080,
      sizeBytes: 1000,
      mimeType: 'video/mp4',
      hdr: false,
      signedUrl: 'https://cdn.test/proxy_1080.mp4',
    },
  ],
  sprite: null,
  audioProxy: {
    signedUrl: 'https://cdn.test/audio_proxy.m4a',
    mimeType: 'audio/mp4',
    sizeBytes: 100,
  },
  masters: [],
};

// The sign route answers `signedUrl`; the playback route answers PLAYBACK.
function stubRoutes(signedUrl: string, playback: object = PLAYBACK) {
  const signBodies: unknown[] = [];
  const playbackUrls: string[] = [];
  globalThis.fetch = (async (url: unknown, init?: { body?: string }) => {
    if (String(url).startsWith('/api/library/playback')) {
      playbackUrls.push(String(url));
      return Response.json(playback);
    }
    signBodies.push(JSON.parse(init?.body ?? 'null'));
    return { ok: true, status: 200, json: async () => ({ signedUrl }) };
  }) as unknown as typeof fetch;
  return { signBodies, playbackUrls };
}

function captureAnchor() {
  const clicked: { href: string; download: string }[] = [];
  document.createElement = ((tag: string) => {
    const element = realCreateElement(tag);
    if (tag === 'a') {
      const anchor = element as HTMLAnchorElement;
      anchor.click = () => clicked.push({ href: anchor.href, download: anchor.download });
    }
    return element;
  }) as typeof document.createElement;
  return clicked;
}

async function openMenu() {
  const trigger = screen.getByTestId('download-menu');
  await act(async () => {
    fireEvent.click(trigger);
  });
  await waitFor(() => expect(screen.queryByTestId('download-original')).not.toBeNull());
}

describe('AssetDownloadButton — labelled menu', () => {
  it('saves the stored original from the menu', async () => {
    const { signBodies } = stubRoutes('https://cdn.test/signed');
    const clicked = captureAnchor();
    render(<AssetDownloadButton brandId="brand-1" asset={libraryAsset()} />);

    expect(screen.getByRole('button', { name: 'Download' })).toBeDefined();
    await openMenu();
    fireEvent.click(screen.getByTestId('download-original'));

    await waitFor(() => expect(clicked).toHaveLength(1));
    expect(signBodies[0]).toEqual({ brandId: 'brand-1', assetId: 'asset-1', download: 'hero.jpg' });
    expect(clicked[0]?.href).toBe('https://cdn.test/signed?download=hero.jpg');
  });

  it('downloads the version the reviewer is looking at, not the head', async () => {
    const { signBodies } = stubRoutes('https://cdn.test/v2');
    captureAnchor();
    render(<AssetDownloadButton brandId="brand-1" asset={libraryAsset()} versionId="ver-2" />);

    // The name changes too: a control that would hand back different bytes than the
    // one beside it must not be called the same thing.
    expect(screen.getByRole('button', { name: 'Download this version' })).toBeDefined();
    await openMenu();
    fireEvent.click(screen.getByTestId('download-original'));

    await waitFor(() => expect(signBodies).toHaveLength(1));
    expect(signBodies[0]).toEqual({
      brandId: 'brand-1',
      assetId: 'asset-1',
      versionId: 'ver-2',
      download: 'hero.jpg',
    });
  });

  it('looks playback up only when the menu opens, then offers each proxy by name', async () => {
    const { playbackUrls } = stubRoutes('https://cdn.test/signed');
    const clicked = captureAnchor();
    render(<AssetDownloadButton brandId="brand-1" asset={videoAsset()} versionId="ver-2" />);
    await act(async () => {});
    expect(playbackUrls).toEqual([]);

    await openMenu();
    await waitFor(() => expect(screen.queryByTestId('download-proxy-proxy_1080')).not.toBeNull());
    expect(playbackUrls[0]).toContain('versionId=ver-2');

    fireEvent.click(screen.getByTestId('download-proxy-proxy_1080'));
    expect(clicked.at(-1)).toEqual({
      href: 'https://cdn.test/proxy_1080.mp4?download=hero-1080p.mp4',
      download: 'hero-1080p.mp4',
    });
  });

  it('offers the audio proxy as an .m4a', async () => {
    stubRoutes('https://cdn.test/signed');
    const clicked = captureAnchor();
    render(
      <AssetDownloadButton
        brandId="brand-1"
        asset={libraryAsset({ kind: 'audio', fileName: 'vo.aiff', mimeType: 'audio/aiff' })}
      />,
    );

    await openMenu();
    await waitFor(() => expect(screen.queryByTestId('download-proxy-audio_proxy')).not.toBeNull());
    fireEvent.click(screen.getByTestId('download-proxy-audio_proxy'));
    expect(clicked.at(-1)?.download).toBe('vo-proxy.m4a');
    // A still is a video's frame; audio has none to offer.
    expect(screen.queryByTestId('download-still')).toBeNull();
  });

  it('offers an image its delivery masters by profile, with the QC line, and no still', async () => {
    const { playbackUrls } = stubRoutes('https://cdn.test/signed', {
      ...PLAYBACK,
      rungs: [],
      audioProxy: null,
      masters: [
        {
          role: 'master_tiktok_9x16',
          profileId: 'tiktok-9x16',
          label: 'TikTok 9:16',
          extension: 'mp4',
          mimeType: 'video/mp4',
          sizeBytes: 1000,
          width: 1080,
          height: 1920,
          signedUrl: 'https://cdn.test/master_tiktok_9x16.mp4',
          loudnessLufs: -14.04,
          qcPassed: true,
        },
      ],
    });
    const clicked = captureAnchor();
    render(<AssetDownloadButton brandId="brand-1" asset={libraryAsset()} />);
    await act(async () => {});
    expect(playbackUrls).toEqual([]);

    await openMenu();
    await waitFor(() => expect(screen.queryByTestId('download-master_tiktok_9x16')).not.toBeNull());
    const item = screen.getByTestId('download-master_tiktok_9x16');
    expect(item.textContent).toBe('Master · TikTok 9:16');
    expect(item.getAttribute('title')).toBe('-14.0 LUFS, QC passed');
    expect(screen.queryByTestId('download-still')).toBeNull();

    fireEvent.click(item);
    expect(clicked.at(-1)).toEqual({
      href: 'https://cdn.test/master_tiktok_9x16.mp4?download=hero.tiktok-9x16.mp4',
      download: 'hero.tiktok-9x16.mp4',
    });
  });

  it('saves and downloads both PSD formats for the exact viewed version', async () => {
    const brandId = '6a49e1a8-0ee8-4101-bed7-1bdc8fd5e088';
    const assetId = '4ab235c6-33df-4b63-9380-7e0b1f32f871';
    const versionId = '1c1bb67e-5c2a-4c0f-9f26-3f9b2f9a9a33';
    const requests: unknown[] = [];
    globalThis.fetch = (async (url: unknown, init?: { body?: string }) => {
      // The menu's playback lookup (masters) answers empty.
      if (String(url).startsWith('/api/library/playback')) return Response.json(PLAYBACK);
      expect(String(url).endsWith(PSD_STATIC_EXPORT_ROUTE)).toBe(true);
      const body = JSON.parse(init?.body ?? '{}');
      requests.push(body);
      return Response.json({
        assetId,
        versionId,
        fileName: `art.${body.format === 'jpeg' ? 'jpg' : 'png'}`,
        mimeType: `image/${body.format}`,
        signedUrl: 'https://cdn.test/psd-export',
      });
    }) as typeof fetch;
    const clicked = captureAnchor();
    render(
      <AssetDownloadButton
        brandId={brandId}
        asset={libraryAsset({ id: assetId, kind: 'file', fileName: 'art.PSD' })}
        versionId={versionId}
      />,
    );
    for (const format of ['png', 'jpeg']) {
      await openMenu();
      fireEvent.click(screen.getByTestId(`download-psd-${format}`));
      await waitFor(() => expect(clicked).toHaveLength(format === 'png' ? 1 : 2));
      expect(requests.at(-1)).toEqual({ brandId, assetId, versionId, format });
      expect(clicked.at(-1)?.download).toBe(`art.${format === 'jpeg' ? 'jpg' : 'png'}`);
    }
  });

  it('offers a still only while a video is on stage', async () => {
    stubRoutes('https://cdn.test/signed');
    const { unmount } = render(<AssetDownloadButton brandId="brand-1" asset={videoAsset()} />);
    await openMenu();
    expect(screen.getByTestId('download-still').hasAttribute('data-disabled')).toBe(true);
    unmount();

    registerStageVideo(document.createElement('video'));
    render(<AssetDownloadButton brandId="brand-1" asset={videoAsset()} />);
    await openMenu();
    expect(screen.getByTestId('download-still').hasAttribute('data-disabled')).toBe(false);
  });
});

describe('AssetDownloadButton — clean copy (no AI metadata)', () => {
  const brandId = '6a49e1a8-0ee8-4101-bed7-1bdc8fd5e088';
  const assetId = '4ab235c6-33df-4b63-9380-7e0b1f32f871';
  const versionId = '1c1bb67e-5c2a-4c0f-9f26-3f9b2f9a9a33';

  // Playback answers empty, the sign route answers a signed original, and the clean-copy
  // route answers `cleanCopy` — so one stub tells the three routes apart.
  function stubCleanCopyRoutes(cleanCopy: () => Response | Promise<Response>) {
    const cleanBodies: unknown[] = [];
    const signBodies: unknown[] = [];
    globalThis.fetch = (async (url: unknown, init?: { body?: string }) => {
      const target = String(url);
      if (target.startsWith('/api/library/playback')) {
        return Response.json({ ...PLAYBACK, rungs: [], audioProxy: null, masters: [] });
      }
      const body = JSON.parse(init?.body ?? 'null');
      if (target.endsWith(CLEAN_COPY_EXPORT_ROUTE)) {
        cleanBodies.push(body);
        return cleanCopy();
      }
      signBodies.push(body);
      return Response.json({ signedUrl: 'https://cdn.test/original' });
    }) as typeof fetch;
    return { cleanBodies, signBodies };
  }

  it('is not offered while PUBLISH_PROVENANCE_RELEASED is false (the shipped default)', async () => {
    expect(PUBLISH_PROVENANCE_RELEASED).toBe(false);
    const { cleanBodies } = stubCleanCopyRoutes(() => Response.json({}));
    render(<AssetDownloadButton brandId={brandId} asset={libraryAsset({ id: assetId })} />);

    await openMenu();
    expect(screen.queryByTestId('download-original')).not.toBeNull();
    expect(screen.queryByTestId('download-clean-copy')).toBeNull();
    expect(cleanBodies).toEqual([]);
  });

  const cleanAnswer = () =>
    Response.json({
      assetId,
      versionId,
      fileName: 'hero.clean.jpg',
      mimeType: 'image/jpeg',
      signedUrl: 'https://cdn.test/clean',
    });

  for (const [fileName, mimeType] of [
    ['hero.jpg', 'image/jpeg'],
    ['hero.png', 'image/png'],
  ] as const) {
    it(`offers a ${mimeType} a clean copy and saves the re-encoded file`, async () => {
      const { cleanBodies, signBodies } = stubCleanCopyRoutes(cleanAnswer);
      const clicked = captureAnchor();
      render(
        <AssetDownloadButton
          brandId={brandId}
          asset={libraryAsset({ id: assetId, fileName, mimeType })}
          versionId={versionId}
          cleanCopyReleased
        />,
      );

      await openMenu();
      const item = screen.getByTestId('download-clean-copy');
      expect(item.textContent).toContain('Download clean copy (no AI metadata)');
      expect(item.textContent).toContain('Invisible watermarks such as SynthID remain.');
      fireEvent.click(item);

      await waitFor(() => expect(clicked).toHaveLength(1));
      expect(cleanBodies).toEqual([{ brandId, assetId, versionId }]);
      // The clean copy never goes through the original's sign route.
      expect(signBodies).toEqual([]);
      expect(clicked[0]).toEqual({
        href: 'https://cdn.test/clean?download=hero.clean.jpg',
        download: 'hero.clean.jpg',
      });
    });
  }

  it('leaves the default download the byte-identical original beside it', async () => {
    const { cleanBodies, signBodies } = stubCleanCopyRoutes(cleanAnswer);
    const clicked = captureAnchor();
    render(
      <AssetDownloadButton
        brandId={brandId}
        asset={libraryAsset({ id: assetId })}
        cleanCopyReleased
      />,
    );

    await openMenu();
    expect(screen.queryByTestId('download-clean-copy')).not.toBeNull();
    fireEvent.click(screen.getByTestId('download-original'));

    await waitFor(() => expect(clicked).toHaveLength(1));
    expect(signBodies).toEqual([{ brandId, assetId, download: 'hero.jpg' }]);
    expect(cleanBodies).toEqual([]);
    expect(clicked[0]?.href).toBe('https://cdn.test/original?download=hero.jpg');
  });

  it('does not offer a clean copy for a video, an SVG or a PSD', async () => {
    stubCleanCopyRoutes(cleanAnswer);
    const assets = [
      videoAsset(),
      libraryAsset({ fileName: 'logo.svg', mimeType: 'image/svg+xml' }),
      libraryAsset({ kind: 'file', fileName: 'art.psd', mimeType: 'image/vnd.adobe.photoshop' }),
      libraryAsset({ fileName: 'art.psd', mimeType: 'image/vnd.adobe.photoshop' }),
    ];
    for (const asset of assets) {
      const { unmount } = render(
        <AssetDownloadButton brandId={brandId} asset={asset} cleanCopyReleased />,
      );
      await openMenu();
      expect(screen.queryByTestId('download-clean-copy')).toBeNull();
      unmount();
    }
  });

  it('is never in the grid card icon, which stays the one-click original', () => {
    render(
      <AssetDownloadButton
        brandId={brandId}
        asset={libraryAsset()}
        variant="icon"
        cleanCopyReleased
      />,
    );
    expect(screen.queryByTestId('download-clean-copy')).toBeNull();
  });

  it('shows the pending state while the copy is made and recovers after a refusal', async () => {
    let answer: ((response: Response) => void) | null = null;
    const { cleanBodies } = stubCleanCopyRoutes(
      () =>
        new Promise<Response>((resolve) => {
          answer = resolve;
        }),
    );
    const clicked = captureAnchor();
    render(
      <AssetDownloadButton
        brandId={brandId}
        asset={libraryAsset({ id: assetId })}
        cleanCopyReleased
      />,
    );

    await openMenu();
    fireEvent.click(screen.getByTestId('download-clean-copy'));

    const trigger = screen.getByTestId('download-menu');
    await waitFor(() => expect(answer).not.toBeNull());
    expect(trigger.textContent).toContain('Preparing clean copy…');
    expect(trigger.getAttribute('aria-label')).toBe('Preparing clean copy…');

    await act(async () => {
      answer?.(
        Response.json(
          { error: 'not_an_image', message: 'This file is not an image' },
          { status: 422 },
        ),
      );
    });

    await waitFor(() => expect(trigger.getAttribute('aria-label')).toBe('Download'));
    expect(trigger.textContent).not.toContain('Preparing clean copy…');
    expect(cleanBodies).toEqual([{ brandId, assetId }]);
    expect(clicked).toHaveLength(0);
  });
});

describe('AssetDownloadButton — grid card icon', () => {
  it('keeps the one-click original download', async () => {
    const { signBodies, playbackUrls } = stubRoutes('https://cdn.test/signed');
    const clicked = captureAnchor();
    render(<AssetDownloadButton brandId="brand-1" asset={videoAsset()} variant="icon" />);

    fireEvent.click(screen.getByRole('button', { name: 'Download' }));

    await waitFor(() => expect(clicked).toHaveLength(1));
    expect(signBodies[0]).toEqual({ brandId: 'brand-1', assetId: 'asset-1', download: 'hero.mov' });
    expect(playbackUrls).toEqual([]);
    expect(screen.queryByTestId('download-menu')).toBeNull();
  });

  it('renders without a ToastProvider — a card outside the app shell still offers the save', () => {
    render(<AssetDownloadButton brandId="brand-1" asset={libraryAsset()} variant="icon" />);
    expect(screen.getByRole('button', { name: 'Download' })).toBeDefined();
  });

  it('survives a failed sign without leaving the control stuck', async () => {
    globalThis.fetch = (async () => ({
      ok: false,
      status: 403,
      json: async () => ({}),
    })) as unknown as typeof fetch;
    const clicked = captureAnchor();
    render(<AssetDownloadButton brandId="brand-1" asset={libraryAsset()} variant="icon" />);
    const button = screen.getByRole('button', { name: 'Download' }) as HTMLButtonElement;

    fireEvent.click(button);

    await waitFor(() => expect(button.disabled).toBe(false));
    expect(clicked).toHaveLength(0);
  });
});

describe('AssetDownloadButton — Download as…', () => {
  function WithExports({ asset }: { asset: MediaAsset }) {
    const exports = useDeliveryExports({
      kind: 'version',
      brandId: 'brand-1',
      assetId: asset.id,
      versionId: 'ver-2',
    });
    return (
      <AssetDownloadButton brandId="brand-1" asset={asset} versionId="ver-2" exports={exports} />
    );
  }

  it('offers the version in any delivery format when the detail view hands it its exports', async () => {
    stubRoutes('https://cdn.test/signed');
    render(
      <QueryClientProvider client={new QueryClient()}>
        <WithExports asset={videoAsset()} />
      </QueryClientProvider>,
    );
    await openMenu();
    expect(screen.getByTestId('download-as').textContent).toContain('Download as…');
  });

  it('has no Download as… without them', async () => {
    stubRoutes('https://cdn.test/signed');
    render(<AssetDownloadButton brandId="brand-1" asset={videoAsset()} />);
    await openMenu();
    expect(screen.queryByTestId('download-as')).toBeNull();
  });
});
