import { afterEach, describe, expect, it } from 'bun:test';
import { CLEAN_COPY_EXPORT_ROUTE } from '@continuum/contracts';
import { ApiError } from '@/lib/api/errors';
import { downloadCleanCopy, downloadLibraryAsset } from './assetDownload';

// The unit under test is the SEQUENCE — sign the stored original, force
// Content-Disposition, click — because that sequence is what four Airtable filings
// kept re-deriving per screen.

type Captured = { url: string; body: unknown };

const realFetch = globalThis.fetch;
const realCreateElement = document.createElement.bind(document);

afterEach(() => {
  globalThis.fetch = realFetch;
  document.createElement = realCreateElement;
});

function stubFetch(response: { ok: boolean; status?: number; json?: unknown }) {
  const calls: Captured[] = [];
  globalThis.fetch = (async (url: unknown, init?: { body?: string }) => ({
    ok: response.ok,
    status: response.status ?? (response.ok ? 200 : 500),
    json: async () => response.json ?? {},
    // Recording happens in the factory body so a caller can read `calls` after await.
    ...(calls.push({ url: String(url), body: JSON.parse(init?.body ?? 'null') }) ? {} : {}),
  })) as unknown as typeof fetch;
  return calls;
}

/** Captures the anchor the helper builds instead of letting jsdom navigate. */
function captureAnchor() {
  const clicked: { href: string; download: string }[] = [];
  document.createElement = ((tag: string) => {
    const element = realCreateElement(tag);
    if (tag === 'a') {
      element.click = () => {
        clicked.push({
          href: (element as HTMLAnchorElement).href,
          download: (element as HTMLAnchorElement).download,
        });
      };
    }
    return element;
  }) as typeof document.createElement;
  return clicked;
}

describe('downloadLibraryAsset', () => {
  it('signs the asset head and saves it under its own file name', async () => {
    const calls = stubFetch({ ok: true, json: { signedUrl: 'https://cdn.test/o/abc?token=t' } });
    const clicked = captureAnchor();

    await downloadLibraryAsset({
      brandId: 'brand-1',
      assetId: 'asset-1',
      fileName: 'hero shot.jpg',
    });

    expect(calls).toHaveLength(1);
    expect(calls[0]?.url).toBe('/api/library/sign');
    // The name travels to the signer: a GCS URL carries it inside its signature.
    expect(calls[0]?.body).toEqual({
      brandId: 'brand-1',
      assetId: 'asset-1',
      download: 'hero shot.jpg',
    });
    expect(clicked).toHaveLength(1);
    // The forced param is the whole reason a cross-origin signed URL saves at all.
    expect(clicked[0]?.href).toBe('https://cdn.test/o/abc?token=t&download=hero%20shot.jpg');
    expect(clicked[0]?.download).toBe('hero shot.jpg');
  });

  it('pins an exact version when the reviewer is looking at one', async () => {
    const calls = stubFetch({ ok: true, json: { signedUrl: 'https://cdn.test/v2' } });
    captureAnchor();

    await downloadLibraryAsset({
      brandId: 'brand-1',
      assetId: 'asset-1',
      fileName: 'v2.jpg',
      versionId: 'ver-2',
    });

    expect(calls[0]?.body).toEqual({
      brandId: 'brand-1',
      download: 'v2.jpg',
      assetId: 'asset-1',
      versionId: 'ver-2',
    });
  });

  it('throws rather than silently doing nothing when the sign fails', async () => {
    stubFetch({ ok: false, status: 403 });
    const clicked = captureAnchor();

    await expect(
      downloadLibraryAsset({ brandId: 'b', assetId: 'a', fileName: 'x.jpg' }),
    ).rejects.toThrow('403');
    expect(clicked).toHaveLength(0);
  });

  it('throws when the route answers 200 with no url', async () => {
    stubFetch({ ok: true, json: {} });
    const clicked = captureAnchor();

    await expect(
      downloadLibraryAsset({ brandId: 'b', assetId: 'a', fileName: 'x.jpg' }),
    ).rejects.toThrow('Could not mint a download link.');
    expect(clicked).toHaveLength(0);
  });
});

describe('downloadCleanCopy', () => {
  const brandId = '6a49e1a8-0ee8-4101-bed7-1bdc8fd5e088';
  const assetId = '4ab235c6-33df-4b63-9380-7e0b1f32f871';
  const versionId = '1c1bb67e-5c2a-4c0f-9f26-3f9b2f9a9a33';

  function stubCleanCopyRoute(answer: () => Response) {
    const calls: { url: string; method?: string; body: unknown }[] = [];
    globalThis.fetch = (async (url: unknown, init?: { method?: string; body?: string }) => {
      calls.push({
        url: String(url),
        method: init?.method,
        body: JSON.parse(init?.body ?? 'null'),
      });
      return answer();
    }) as unknown as typeof fetch;
    return calls;
  }

  it('asks the Backend for the clean copy of the viewed version and saves it by its name', async () => {
    const calls = stubCleanCopyRoute(() =>
      Response.json({
        assetId,
        versionId,
        fileName: 'hero.clean.jpg',
        mimeType: 'image/jpeg',
        signedUrl: 'https://cdn.test/clean?token=t',
      }),
    );
    const clicked = captureAnchor();

    const exported = await downloadCleanCopy({ brandId, assetId, versionId });

    expect(calls).toHaveLength(1);
    expect(calls[0]?.url.endsWith(CLEAN_COPY_EXPORT_ROUTE)).toBe(true);
    expect(calls[0]?.method).toBe('POST');
    expect(calls[0]?.body).toEqual({ brandId, assetId, versionId });
    expect(exported.fileName).toBe('hero.clean.jpg');
    expect(clicked).toEqual([
      {
        href: 'https://cdn.test/clean?token=t&download=hero.clean.jpg',
        download: 'hero.clean.jpg',
      },
    ]);
  });

  it('cleans the head when no version is pinned', async () => {
    const calls = stubCleanCopyRoute(() =>
      Response.json({
        assetId,
        versionId,
        fileName: 'hero.png',
        mimeType: 'image/png',
        signedUrl: 'https://cdn.test/clean',
      }),
    );
    captureAnchor();

    await downloadCleanCopy({ brandId, assetId });

    expect(calls[0]?.body).toEqual({ brandId, assetId });
  });

  it('surfaces a 403 with its status and message and saves nothing', async () => {
    stubCleanCopyRoute(() =>
      Response.json({ error: 'forbidden', message: 'No access to this brand' }, { status: 403 }),
    );
    const clicked = captureAnchor();

    const failure = await downloadCleanCopy({ brandId, assetId }).catch((error: unknown) => error);

    expect(failure).toBeInstanceOf(ApiError);
    expect((failure as ApiError).status).toBe(403);
    expect((failure as ApiError).message).toBe('No access to this brand');
    expect(clicked).toHaveLength(0);
  });

  it('refuses an answer that is not the contract shape rather than saving a bad link', async () => {
    stubCleanCopyRoute(() => Response.json({ assetId, signedUrl: 'not a url' }));
    const clicked = captureAnchor();

    await expect(downloadCleanCopy({ brandId, assetId })).rejects.toThrow();
    expect(clicked).toHaveLength(0);
  });
});
