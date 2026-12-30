import { describe, expect, it, spyOn } from 'bun:test';
import {
  isMultipartUploadUrl,
  multipartStorageUpload,
  PART_SIZE_BYTES,
  s3Target,
} from './multipartStorageUpload';

const TARGET = { origin: 'https://storage.test', accessKey: 'project' };
const file = new File([new Uint8Array(PART_SIZE_BYTES * 6 + 5)], 'clip.mp4', { type: 'video/mp4' });

/** Just enough of S3: pieces by number, joined only from a list that names every one. */
function storage() {
  const parts = new Map<number, number>();
  const state = {
    calls: [] as string[],
    joined: false,
    open: true,
    busiest: 0,
    tokens: [] as string[],
  };
  let busy = 0;
  let fail: ((call: string) => Response | null) | null = null;
  const fetchImpl = (async (input: string, init: RequestInit) => {
    const url = new URL(input);
    const part = url.searchParams.get('partNumber');
    const call = part
      ? `PUT ${part}`
      : `${init.method}${url.searchParams.has('uploads') ? ' open' : ''}`;
    state.calls.push(call);
    state.tokens.push(new Headers(init.headers).get('x-amz-security-token') ?? '');
    const refused = fail?.(call);
    if (refused) return refused;
    if (call === 'POST open') return new Response('<R><UploadId>up/1</UploadId></R>');
    if (init.method === 'HEAD')
      return state.joined
        ? new Response(null, { headers: { 'content-length': String(file.size) } })
        : new Response(null, { status: 404 });
    if (!state.open) return new Response(null, { status: 404 });
    if (part) {
      busy += 1;
      state.busiest = Math.max(state.busiest, busy);
      await new Promise((resolve) => setTimeout(resolve, 2));
      busy -= 1;
      init.signal?.throwIfAborted();
      parts.set(Number(part), (init.body as Blob).size);
      return new Response(null, { headers: { etag: `"e${part}"` } });
    }
    state.joined =
      [...String(init.body).matchAll(/<PartNumber>(\d+)<\/PartNumber><ETag>"e\1"/g)].length === 7;
    state.open = false;
    return new Response('<R/>');
  }) as unknown as typeof fetch;
  return { state, parts, fetchImpl, failWith: (next: typeof fail) => (fail = next) };
}

const params = { file, bucket: 'media-source', objectPath: 'brand/asset/clip.mp4', target: TARGET };
const accessToken = async () => 'token';

describe('multipartStorageUpload', () => {
  it('finds the S3 endpoint of a hosted project only', () => {
    expect(s3Target('https://abcdefghijklmnopqrst.supabase.co')).toEqual({
      origin: 'https://abcdefghijklmnopqrst.storage.supabase.co',
      accessKey: 'abcdefghijklmnopqrst',
    });
    expect(s3Target('http://127.0.0.1:54321')).toBeNull();
    expect(s3Target('https://db.example.com')).toBeNull();
  });

  it('sends pieces side by side, joins them all, and asks for a token each time', async () => {
    const s3 = storage();
    const progress: number[] = [];
    let issued = 0;
    const done = await multipartStorageUpload({
      ...params,
      accessToken: async () => `token-${++issued}`,
      fetchImpl: s3.fetchImpl,
      onProgress: ({ uploadedBytes }) => progress.push(uploadedBytes),
    });
    expect(isMultipartUploadUrl(done?.uploadUrl ?? '')).toBe(true);
    expect(s3.state.joined).toBe(true);
    expect([...s3.parts.values()].reduce((a, b) => a + b)).toBe(file.size);
    expect(s3.state.busiest).toBeGreaterThan(1);
    expect(s3.state.busiest).toBeLessThanOrEqual(4);
    expect(new Set(s3.state.tokens).size).toBe(s3.state.calls.length);
    expect(progress).toEqual([...progress].sort((a, b) => a - b));
    expect(progress.at(-1)).toBe(file.size);
  });

  it('continues after a pause without sending a finished piece again', async () => {
    const s3 = storage();
    const pause = new AbortController();
    let uploadUrl = '';
    const first = multipartStorageUpload({
      ...params,
      accessToken,
      fetchImpl: s3.fetchImpl,
      signal: pause.signal,
      onUploadUrl: (url) => {
        uploadUrl = url;
      },
      onProgress: ({ uploadedBytes }) => {
        if (uploadedBytes >= PART_SIZE_BYTES * 2) pause.abort();
      },
    });
    await expect(first).rejects.toMatchObject({ name: 'AbortError' });
    const held = [...s3.parts.keys()];
    expect(held.length).toBeGreaterThan(0);
    s3.state.calls.length = 0;
    await multipartStorageUpload({ ...params, accessToken, fetchImpl: s3.fetchImpl, uploadUrl });
    expect(s3.state.joined).toBe(true);
    for (const part of held) expect(s3.state.calls).not.toContain(`PUT ${part}`);
  });

  it('retries a piece the server dropped, and gives up at once on a refusal', async () => {
    const s3 = storage();
    let dropped = false;
    s3.failWith((call) => {
      if (call !== 'PUT 3' || dropped) return null;
      dropped = true;
      return new Response(null, { status: 503 });
    });
    await multipartStorageUpload({ ...params, accessToken, fetchImpl: s3.fetchImpl });
    expect(s3.state.joined).toBe(true);

    const refusing = storage();
    refusing.failWith((call) => (call === 'PUT 2' ? new Response(null, { status: 413 }) : null));
    await expect(
      multipartStorageUpload({ ...params, accessToken, fetchImpl: refusing.fetchImpl }),
    ).rejects.toThrow('(413)');
    expect(refusing.state.calls.filter((call) => call === 'PUT 2')).toHaveLength(1);
    expect(refusing.state.joined).toBe(false);
  });

  it('knows a file that was already joined, and starts over when the upload has expired', async () => {
    const s3 = storage();
    const done = await multipartStorageUpload({ ...params, accessToken, fetchImpl: s3.fetchImpl });
    s3.state.calls.length = 0;
    const uploadUrl = done?.uploadUrl;
    await multipartStorageUpload({ ...params, accessToken, fetchImpl: s3.fetchImpl, uploadUrl });
    expect(s3.state.calls).toEqual(['POST', 'HEAD']);

    const fresh = storage();
    let known = false;
    fresh.failWith((call) => {
      if (call === 'POST open') known = true;
      return known ? null : new Response(null, { status: 404 });
    });
    const progress: number[] = [];
    await multipartStorageUpload({
      ...params,
      accessToken,
      fetchImpl: fresh.fetchImpl,
      uploadUrl,
      onProgress: ({ uploadedBytes }) => progress.push(uploadedBytes),
    });
    expect(fresh.state.joined).toBe(true);
    // Nothing from the expired upload was shown as stored.
    expect(progress[0]).toBe(0);
    expect(progress).toEqual([...progress].sort((a, b) => a - b));
  });

  it('answers null when Storage will not open the upload, so TUS can take it', async () => {
    const s3 = storage();
    s3.failWith(() => new Response(null, { status: 403 }));
    expect(
      await multipartStorageUpload({ ...params, accessToken, fetchImpl: s3.fetchImpl }),
    ).toBeNull();
    expect(s3.state.calls).toEqual(['POST open']);
  });

  it('answers null when Storage cannot be reached, but not when the caller paused', async () => {
    const s3 = storage();
    s3.failWith(() => {
      throw new TypeError('Failed to fetch');
    });
    const timers = spyOn(globalThis, 'setTimeout').mockImplementation(((run: () => void) => {
      queueMicrotask(run);
      return 0;
    }) as unknown as typeof setTimeout);
    try {
      expect(
        await multipartStorageUpload({ ...params, accessToken, fetchImpl: s3.fetchImpl }),
      ).toBeNull();
    } finally {
      timers.mockRestore();
    }
    expect(s3.state.calls).toHaveLength(4);

    const pause = new AbortController();
    s3.failWith(() => {
      pause.abort();
      throw new TypeError('Failed to fetch');
    });
    await expect(
      multipartStorageUpload({
        ...params,
        accessToken,
        fetchImpl: s3.fetchImpl,
        signal: pause.signal,
      }),
    ).rejects.toMatchObject({ name: 'AbortError' });
  });
});
