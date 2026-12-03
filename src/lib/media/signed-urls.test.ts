import { afterEach, describe, expect, it, mock, spyOn } from 'bun:test';

type TestHooks = {
  __testCreateSupabaseServerClient?: () => unknown;
};

const hooks = globalThis as TestHooks;

mock.module('@/lib/supabase/server', () => ({
  createSupabaseServerClient: () => hooks.__testCreateSupabaseServerClient?.(),
}));

import { displayDerivativeKey } from './mapper';
import {
  assetSignablePaths,
  classifyStorageError,
  mintSignedUrls,
  normaliseStoragePath,
  rememberSignedUrl,
  reusableSignedUrl,
  signStorageObject,
  stillSignable,
} from './signed-urls';

const ORIGIN = 'https://proj.supabase.co/storage/v1';

type SignCall = { bucket: string; path: string; transform?: unknown };

let users = 0;

// What storage-js hands back for a missing object, as logged in production.
const OBJECT_NOT_FOUND = Object.assign(new Error('Object not found'), {
  __isStorageError: true,
  status: 400,
  statusCode: '404',
});

// Each fake is a different person unless one is passed, so the module's reuse memo never
// carries a URL from one test into another.
function fakeStorage(
  options: {
    failPaths?: string[];
    failBatchBucket?: string;
    userId?: string;
    /** Paths storage has no object for: per-item batch errors, and a StorageApiError single. */
    missingPaths?: string[];
    /** The error a single sign of any path answers with. */
    singleError?: unknown;
  } = {},
) {
  const single: SignCall[] = [];
  const batches: { bucket: string; paths: string[] }[] = [];
  const sub = options.userId ?? `user-${++users}`;
  hooks.__testCreateSupabaseServerClient = () => ({
    auth: { getClaims: async () => ({ data: { claims: { sub } }, error: null }) },
    storage: {
      from: (bucket: string) => ({
        createSignedUrls: async (paths: string[]) => {
          batches.push({ bucket, paths });
          if (bucket === options.failBatchBucket) return { data: null, error: { message: 'boom' } };
          return {
            data: paths.map((path) =>
              options.missingPaths?.includes(path)
                ? {
                    path,
                    signedUrl: null,
                    error: 'Either the object does not exist or you do not have access to it',
                  }
                : { path, signedUrl: `${ORIGIN}/object/sign/${bucket}/${path}`, error: null },
            ),
            error: null,
          };
        },
        createSignedUrl: async (path: string, _ttl: number, opts?: { transform?: unknown }) => {
          single.push({ bucket, path, transform: opts?.transform });
          if (options.failPaths?.includes(path)) return { data: null, error: { message: 'boom' } };
          if (options.singleError) return { data: null, error: options.singleError };
          if (options.missingPaths?.includes(path)) return { data: null, error: OBJECT_NOT_FOUND };
          return {
            data: { signedUrl: `${ORIGIN}/render/image/sign/${bucket}/${path}` },
            error: null,
          };
        },
      }),
    },
  });
  return { single, batches };
}

afterEach(() => {
  hooks.__testCreateSupabaseServerClient = undefined;
});

describe('assetSignablePaths', () => {
  it('asks for a display derivative only for resizable images with no poster', () => {
    const items = assetSignablePaths([
      { bucket: 'b', storage_path: 'photo.jpg', mime_type: 'image/jpeg' },
      { bucket: 'b', storage_path: 'anim.gif', mime_type: 'image/gif' },
      {
        bucket: 'b',
        storage_path: 'clip.mp4',
        mime_type: 'video/mp4',
        thumbnail_path: 'poster.jpg',
      },
      {
        bucket: 'b',
        storage_path: 'postered.png',
        mime_type: 'image/png',
        thumbnail_path: 'p.png',
      },
    ]);
    expect(items.filter((item) => item.displayDerivative).map((item) => item.path)).toEqual([
      'photo.jpg',
    ]);
    expect(items.filter((item) => !item.displayDerivative).map((item) => item.path)).toEqual([
      'photo.jpg',
      'anim.gif',
      'clip.mp4',
      'poster.jpg',
      'postered.png',
      'p.png',
    ]);
  });
});

describe('stillSignable', () => {
  const row = { bucket: 'b', storage_path: 'render.png', mime_type: 'image/png', updated_at: 'v1' };

  it('is the poster when the row has one (resized when it can be), else the image resized', () => {
    expect(stillSignable({ ...row, thumbnail_path: 'poster.webp' }, 96)).toEqual({
      path: 'poster.webp',
      bucket: 'b',
      displayDerivative: true,
      version: 'v1',
      edge: 96,
    });
    expect(stillSignable({ ...row, thumbnail_path: 'poster.avif' }, 96)).toEqual({
      path: 'poster.avif',
      bucket: 'b',
      version: 'v1',
    });
    expect(stillSignable(row, 96)).toEqual({
      path: 'render.png',
      bucket: 'b',
      displayDerivative: true,
      version: 'v1',
      edge: 96,
    });
  });

  it('is never the original: no still for a video with no poster or a file Supabase cannot resize', () => {
    expect(
      stillSignable({ ...row, storage_path: 'clip.mp4', mime_type: 'video/mp4' }, 96),
    ).toBeNull();
    expect(
      stillSignable({ ...row, storage_path: 'anim.gif', mime_type: 'image/gif' }, 96),
    ).toBeNull();
    expect(stillSignable({ ...row, bucket: 'gs://films' }, 96)).toBeNull();
  });
});

describe('mintSignedUrls', () => {
  it('signs originals in one batch and each derivative on its own call with a transform', async () => {
    const calls = fakeStorage();
    const map = await mintSignedUrls([
      { bucket: 'b', path: 'a.jpg' },
      { bucket: 'b', path: 'a.jpg', displayDerivative: true },
      { bucket: 'b', path: 'c.jpg' },
    ]);

    expect(calls.batches).toEqual([{ bucket: 'b', paths: ['a.jpg', 'c.jpg'] }]);
    expect(calls.single).toHaveLength(1);
    expect(calls.single[0]?.path).toBe('a.jpg');
    expect(calls.single[0]?.transform).toMatchObject({ width: 480, height: 480 });
    expect(map.get('a.jpg')).toBe(`${ORIGIN}/object/sign/b/a.jpg`);
    expect(map.get(displayDerivativeKey('a.jpg'))).toBe(`${ORIGIN}/render/image/sign/b/a.jpg`);
  });

  it('drops only the item that failed to sign', async () => {
    fakeStorage({ failPaths: ['bad.jpg'], failBatchBucket: 'down' });
    const map = await mintSignedUrls([
      { bucket: 'b', path: 'ok.jpg' },
      { bucket: 'b', path: 'ok.jpg', displayDerivative: true },
      { bucket: 'b', path: 'bad.jpg', displayDerivative: true },
      { bucket: 'down', path: 'lost.jpg' },
      { bucket: 'down', path: 'lost.jpg', displayDerivative: true },
    ]);

    expect(map.get('ok.jpg')).toBeString();
    expect(map.get(displayDerivativeKey('ok.jpg'))).toBeString();
    expect(map.has(displayDerivativeKey('bad.jpg'))).toBe(false);
    expect(map.has('lost.jpg')).toBe(false);
    expect(map.get(displayDerivativeKey('lost.jpg'))).toBeString();
  });

  it('hands the same person the URL it already minted, until the row changes', async () => {
    const first = fakeStorage({ userId: 'reuser' });
    const items = [
      { bucket: 'b', path: 'r.jpg', version: 'v1' },
      { bucket: 'b', path: 'r.jpg', displayDerivative: true, version: 'v1' },
    ];
    const minted = await mintSignedUrls(items);
    expect(first.batches).toHaveLength(1);
    expect(first.single).toHaveLength(1);

    const again = fakeStorage({ userId: 'reuser' });
    const reused = await mintSignedUrls(items);
    expect(again.batches).toHaveLength(0);
    expect(again.single).toHaveLength(0);
    expect(reused).toEqual(minted);

    const changed = fakeStorage({ userId: 'reuser' });
    await mintSignedUrls(items.map((item) => ({ ...item, version: 'v2' })));
    expect(changed.batches).toHaveLength(1);
    expect(changed.single).toHaveLength(1);

    const someoneElse = fakeStorage({ userId: 'someone-else' });
    await mintSignedUrls(items);
    expect(someoneElse.batches).toHaveLength(1);
  });

  it('stops handing a URL back once less than half its life is left', () => {
    const start = Date.now();
    const clock = spyOn(Date, 'now').mockReturnValue(start);
    try {
      rememberSignedUrl('half-life', 'https://storage.test/h.jpg', 100);
      clock.mockReturnValue(start + 49_000);
      expect(reusableSignedUrl('half-life')).toBe('https://storage.test/h.jpg');
      clock.mockReturnValue(start + 51_000);
      expect(reusableSignedUrl('half-life')).toBeUndefined();
    } finally {
      clock.mockRestore();
    }
  });
});

describe('normaliseStoragePath', () => {
  it('strips leading slashes and the bucket repeated in front of the key', () => {
    expect(normaliseStoragePath('/brand/a.jpg', 'media-library')).toBe('brand/a.jpg');
    expect(normaliseStoragePath('//brand/a.jpg', 'media-library')).toBe('brand/a.jpg');
    expect(normaliseStoragePath('media-library/brand/a.jpg', 'media-library')).toBe('brand/a.jpg');
    expect(normaliseStoragePath('/media-library/brand/a.jpg', 'media-library')).toBe('brand/a.jpg');
  });

  it('leaves a clean key, a lookalike prefix and percent signs alone', () => {
    expect(normaliseStoragePath('brand/a.jpg', 'media-library')).toBe('brand/a.jpg');
    expect(normaliseStoragePath('media-library-old/a.jpg', 'media-library')).toBe(
      'media-library-old/a.jpg',
    );
    expect(normaliseStoragePath('brand/50%25 off.jpg', 'media-library')).toBe(
      'brand/50%25 off.jpg',
    );
  });
});

describe('classifyStorageError', () => {
  it('reads storage-js errors the way production logs them', () => {
    expect(classifyStorageError(OBJECT_NOT_FOUND)).toBe('not_found');
    expect(classifyStorageError({ message: 'new row violates row-level security policy' })).toBe(
      'forbidden',
    );
    expect(classifyStorageError({ status: 403, message: 'nope' })).toBe('forbidden');
    expect(classifyStorageError({ statusCode: '401', message: 'Invalid JWT' })).toBe('forbidden');
    expect(classifyStorageError({ status: 500, message: 'boom' })).toBe('other');
    expect(classifyStorageError(undefined)).toBe('other');
  });
});

describe('signStorageObject', () => {
  it('signs the normalised key', async () => {
    const calls = fakeStorage();
    const result = await signStorageObject('/media-library/brand/a.jpg', 'media-library');
    expect(calls.single[0]?.path).toBe('brand/a.jpg');
    expect(result).toEqual({ url: `${ORIGIN}/render/image/sign/media-library/brand/a.jpg` });
  });

  it.each([
    [OBJECT_NOT_FOUND, 'not_found'],
    [{ status: 403, statusCode: '403', message: 'Forbidden' }, 'forbidden'],
    [{ status: 500, statusCode: '500', message: 'Internal' }, 'other'],
  ] as const)('maps a storage error to its class (%#)', async (error, failure) => {
    fakeStorage({ singleError: error });
    const warn = spyOn(console, 'warn').mockImplementation(() => {});
    const logError = spyOn(console, 'error').mockImplementation(() => {});
    try {
      expect(await signStorageObject(`brand/${failure}.jpg`, 'media-library')).toEqual({ failure });
    } finally {
      warn.mockRestore();
      logError.mockRestore();
    }
  });

  it('warns about a missing object once an hour per person, never at error level', async () => {
    const start = Date.now();
    const clock = spyOn(Date, 'now').mockReturnValue(start);
    const warn = spyOn(console, 'warn').mockImplementation(() => {});
    const logError = spyOn(console, 'error').mockImplementation(() => {});
    try {
      fakeStorage({ userId: 'warned', missingPaths: ['brand/gone.jpg'] });
      await signStorageObject('brand/gone.jpg', 'media-library');
      await signStorageObject('/brand/gone.jpg', 'media-library');
      expect(warn).toHaveBeenCalledTimes(1);

      fakeStorage({ userId: 'someone-else', missingPaths: ['brand/gone.jpg'] });
      await signStorageObject('brand/gone.jpg', 'media-library');
      expect(warn).toHaveBeenCalledTimes(2);

      clock.mockReturnValue(start + 61 * 60 * 1000);
      fakeStorage({ userId: 'warned', missingPaths: ['brand/gone.jpg'] });
      await signStorageObject('brand/gone.jpg', 'media-library');
      expect(warn).toHaveBeenCalledTimes(3);
      expect(logError).not.toHaveBeenCalled();
    } finally {
      clock.mockRestore();
      warn.mockRestore();
      logError.mockRestore();
    }
  });
});

describe('mintSignedUrls with missing objects', () => {
  it('skips the missing items and signs the rest of the batch', async () => {
    const calls = fakeStorage({ missingPaths: ['brand/gone.jpg'] });
    const map = await mintSignedUrls([
      { bucket: 'media-library', path: 'brand/here.jpg' },
      { bucket: 'media-library', path: 'brand/gone.jpg' },
      { bucket: 'media-library', path: '/brand/slashed.jpg' },
    ]);

    expect(calls.batches).toEqual([
      { bucket: 'media-library', paths: ['brand/here.jpg', 'brand/gone.jpg', 'brand/slashed.jpg'] },
    ]);
    expect(map.get('brand/here.jpg')).toBeString();
    expect(map.has('brand/gone.jpg')).toBe(false);
    // Handed back under the caller's own path, which is what it looks the URL up by.
    expect(map.get('/brand/slashed.jpg')).toBeString();
  });
});
