import type { ResumableUploadProgress } from './resumableStorageUpload';

// Supabase Storage's S3 endpoint takes the pieces of one object in any order and joins them
// itself, so a large file can go up several pieces at a time; TUS takes them one by one.
// Requests are signed with the caller's own session (project ref as the key, the access token
// as the S3 session token), so the bucket's row policies decide, as they do for TUS.
const MIB = 1024 * 1024;
export const PART_SIZE_BYTES = 8 * MIB;
export const MULTIPART_MIN_BYTES = 4 * PART_SIZE_BYTES;
const MAX_LANES = 4;
// One piece goes up first; each piece that lands this fast opens another lane. A slow line
// stays at one, where more lanes would only make the progress bar stand still for longer.
const FAST_PART_MS = 6_000;
const RETRY_DELAYS_MS = [250, 1_000, 3_000] as const;
const S3_PATH = '/storage/v1/s3/';
// Storage takes this name for any project, so the project's own region need not be known.
const REGION = 'us-east-1';

export type S3Target = { origin: string; accessKey: string };

export type MultipartStorageUploadParams = {
  file: File;
  bucket: string;
  objectPath: string;
  target: S3Target;
  /** Asked before every request: a 5 GB upload outlives one access token. */
  accessToken: () => Promise<string>;
  /** From an earlier run of the same file; its finished pieces are not sent again. */
  uploadUrl?: string | null;
  signal?: AbortSignal;
  onUploadUrl?: (url: string) => void;
  onProgress?: (progress: ResumableUploadProgress) => void;
  fetchImpl?: typeof fetch;
};

/** The S3 endpoint of a hosted project, or null where there is none to derive (local, custom domain). */
export function s3Target(supabaseUrl: string): S3Target | null {
  const ref = /^https:\/\/([a-z0-9]{20})\.supabase\.co\/*$/.exec(supabaseUrl)?.[1];
  return ref ? { origin: `https://${ref}.storage.supabase.co`, accessKey: ref } : null;
}

export function isMultipartUploadUrl(url: string): boolean {
  return url.includes(S3_PATH);
}

class StorageRefusal extends Error {
  constructor(
    what: string,
    readonly status: number,
  ) {
    super(`${what} failed (${status})`);
  }
}

const utf8 = new TextEncoder();
const hex = (bytes: ArrayBuffer) =>
  Array.from(new Uint8Array(bytes), (byte) => byte.toString(16).padStart(2, '0')).join('');
const encode = (value: string) =>
  encodeURIComponent(value).replace(
    /[!'()*]/g,
    (char) => `%${char.charCodeAt(0).toString(16).toUpperCase()}`,
  );

async function hmac(key: BufferSource, text: string): Promise<ArrayBuffer> {
  const imported = await crypto.subtle.importKey(
    'raw',
    key,
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  return crypto.subtle.sign('HMAC', imported, utf8.encode(text));
}

/** AWS Signature V4 over the headers; the body is left out (it is a slice of a large file). */
async function signedHeaders(
  method: string,
  url: URL,
  accessKey: string,
  token: string,
  extra: Record<string, string>,
): Promise<Record<string, string>> {
  const stamp = new Date().toISOString().replace(/[-:]|\.\d{3}/g, '');
  const scope = `${stamp.slice(0, 8)}/${REGION}/s3/aws4_request`;
  const sent: Record<string, string> = {
    ...extra,
    'x-amz-content-sha256': 'UNSIGNED-PAYLOAD',
    'x-amz-date': stamp,
    'x-amz-security-token': token,
  };
  const signed = Object.entries({ ...sent, host: url.host }).sort(([a], [b]) => (a < b ? -1 : 1));
  const names = signed.map(([name]) => name).join(';');
  const canonical = [
    method,
    url.pathname,
    url.search.slice(1),
    ...signed.map(([name, value]) => `${name}:${value}`),
    '',
    names,
    'UNSIGNED-PAYLOAD',
  ].join('\n');
  const digest = hex(await crypto.subtle.digest('SHA-256', utf8.encode(canonical)));
  let key: BufferSource = utf8.encode(`AWS4${accessKey}`);
  for (const step of [stamp.slice(0, 8), REGION, 's3', 'aws4_request']) key = await hmac(key, step);
  const signature = hex(await hmac(key, `AWS4-HMAC-SHA256\n${stamp}\n${scope}\n${digest}`));
  return {
    ...sent,
    Authorization: `AWS4-HMAC-SHA256 Credential=${accessKey}/${scope}, SignedHeaders=${names}, Signature=${signature}`,
  };
}

const tag = (xml: string, name: string) =>
  new RegExp(`<${name}>([^<]*)</${name}>`).exec(xml)?.[1] ?? null;

function pause(delayMs: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    const stop = () => {
      clearTimeout(timer);
      reject(new DOMException('Upload paused', 'AbortError'));
    };
    const timer = setTimeout(() => {
      signal.removeEventListener('abort', stop);
      resolve();
    }, delayMs);
    if (signal.aborted) stop();
    else signal.addEventListener('abort', stop, { once: true });
  });
}

/**
 * Upload a File to Supabase Storage several pieces at a time. Null when Storage would not open
 * the upload: nothing was sent, and the caller can still use TUS.
 */
export async function multipartStorageUpload(
  params: MultipartStorageUploadParams,
): Promise<{ uploadUrl: string } | null> {
  const { file, target } = params;
  const fetchImpl = params.fetchImpl ?? fetch;
  const objectUrl = `${target.origin}${S3_PATH}${encode(params.bucket)}/${params.objectPath
    .split('/')
    .map(encode)
    .join('/')}`;

  // Ends every lane when one gives up or the caller pauses.
  let halt = new AbortController();
  const onAbort = () => halt.abort();
  if (params.signal?.aborted) halt.abort();
  params.signal?.addEventListener('abort', onAbort, { once: true });

  async function call(
    what: string,
    method: string,
    query: Record<string, string>,
    body?: Blob | string,
    headers: Record<string, string> = {},
  ): Promise<Response> {
    const search = Object.entries(query)
      .sort(([a], [b]) => (a < b ? -1 : 1))
      .map(([name, value]) => `${encode(name)}=${encode(value)}`)
      .join('&');
    const url = new URL(search ? `${objectUrl}?${search}` : objectUrl);
    for (let attempt = 0; ; attempt += 1) {
      try {
        halt.signal.throwIfAborted();
        const token = await params.accessToken();
        const response = await fetchImpl(url.toString(), {
          method,
          headers: await signedHeaders(method, url, target.accessKey, token, headers),
          body,
          signal: halt.signal,
        });
        if (!response.ok) throw new StorageRefusal(what, response.status);
        return response;
      } catch (error) {
        if (halt.signal.aborted) throw new DOMException('Upload paused', 'AbortError');
        const status = error instanceof StorageRefusal ? error.status : 0;
        const delay = RETRY_DELAYS_MS[attempt];
        const passing = status === 0 || status === 408 || status === 429 || status >= 500;
        if (!passing || delay === undefined) throw error;
        await pause(delay, halt.signal);
      }
    }
  }

  const partCount = Math.ceil(file.size / PART_SIZE_BYTES);
  const slice = (part: number) =>
    file.slice((part - 1) * PART_SIZE_BYTES, Math.min(part * PART_SIZE_BYTES, file.size));

  async function alreadyJoined(): Promise<boolean> {
    try {
      const response = await call('reading the uploaded file', 'HEAD', {});
      return Number(response.headers.get('content-length')) === file.size;
    } catch (error) {
      if (error instanceof StorageRefusal && error.status === 404) return false;
      throw error;
    }
  }

  function report(uploadedBytes: number): void {
    params.onProgress?.({
      uploadedBytes,
      totalBytes: file.size,
      percentage: Math.round((uploadedBytes / file.size) * 100),
    });
  }

  // Storage tells only the service role which pieces it holds, so their receipts (ETags) travel
  // in the saved URL's fragment, and the join names each one.
  const saved = params.uploadUrl ? new URL(params.uploadUrl) : null;
  const held = new Map<number, string>(
    (saved?.hash.slice(1).split(',') ?? [])
      .map((entry) => entry.split('='))
      .filter(([part, etag]) => etag && Number(part) >= 1 && Number(part) <= partCount)
      .map(([part, etag]) => [Number(part), etag] as const),
  );

  let uploadId = saved?.searchParams.get('uploadId') ?? null;
  const uploadUrl = () =>
    `${objectUrl}?uploadId=${encode(uploadId ?? '')}#${[...held].map((entry) => entry.join('=')).join(',')}`;

  try {
    if (!uploadId) {
      try {
        const response = await call('opening the upload', 'POST', { uploads: '' }, undefined, {
          'cache-control': 'max-age=3600',
          'content-type': file.type || 'application/octet-stream',
        });
        uploadId = tag(await response.text(), 'UploadId');
      } catch (error) {
        // Refused or out of reach: TUS may still get through. A file too large is too large there too.
        const tooLarge = error instanceof StorageRefusal && error.status === 413;
        if (halt.signal.aborted || tooLarge) throw error;
      }
      if (!uploadId) return null;
      params.onUploadUrl?.(uploadUrl());
    }
    const id = uploadId;

    let sent = 0;
    for (const part of held.keys()) sent += slice(part).size;
    // Pieces from an earlier run count once Storage answers for the upload: it may have expired.
    if (!saved) report(0);
    const waiting = Array.from({ length: partCount }, (_, index) => index + 1).filter(
      (part) => !held.has(part),
    );

    const lanes: Promise<void>[] = [];
    let failure: unknown;
    const openLane = () =>
      lanes.push(
        lane().catch((error) => {
          failure ??= error;
          halt.abort();
        }),
      );
    async function lane(): Promise<void> {
      for (let part = waiting.shift(); part !== undefined; part = waiting.shift()) {
        const started = performance.now();
        const body = slice(part);
        const query = { partNumber: String(part), uploadId: id };
        const response = await call('uploading a part', 'PUT', query, body);
        const etag = response.headers.get('etag')?.replaceAll('"', '');
        if (!etag) throw new Error('uploading a part returned no receipt');
        held.set(part, etag);
        params.onUploadUrl?.(uploadUrl());
        sent += body.size;
        report(sent);
        const quick = performance.now() - started < FAST_PART_MS;
        if (quick && lanes.length < MAX_LANES && waiting.length > 0) openLane();
      }
    }
    openLane();
    // Lanes open while earlier ones run, always before those end, so this sees every one.
    for (let index = 0; index < lanes.length; index += 1) await lanes[index];
    if (failure) throw failure;

    const parts = [...held]
      .sort(([a], [b]) => a - b)
      .map(([part, etag]) => `<Part><PartNumber>${part}</PartNumber><ETag>"${etag}"</ETag></Part>`);
    const response = await call(
      'joining the parts',
      'POST',
      { uploadId: id },
      `<CompleteMultipartUpload>${parts.join('')}</CompleteMultipartUpload>`,
      { 'content-type': 'application/xml' },
    );
    // S3 can answer 200 and then report a failure in the body.
    if ((await response.text()).includes('<Error>'))
      throw new Error('joining the parts failed; try again');
    report(file.size);
    return { uploadUrl: uploadUrl() };
  } catch (error) {
    // Storage no longer knows the upload: it was joined and the answer was lost, or it expired.
    if (!(error instanceof StorageRefusal && error.status === 404)) throw error;
    halt = new AbortController();
    if (params.signal?.aborted) halt.abort();
    if (await alreadyJoined()) {
      report(file.size);
      return { uploadUrl: uploadUrl() };
    }
    if (!saved) throw error;
    return await multipartStorageUpload({ ...params, uploadUrl: null });
  } finally {
    halt.abort();
    params.signal?.removeEventListener('abort', onAbort);
  }
}
