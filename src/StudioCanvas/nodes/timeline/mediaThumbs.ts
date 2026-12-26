// Filmstrip thumbnails + audio waveforms for timeline clips (Wave 2 UX). Decodes
// media via mediabunny (CanvasSink frames, AudioBufferSink samples) and caches
// thumbnails and waveforms by retained source range. Audio decodes only
// that range, without retaining a whole PCM recording. The decode needs WebCodecs
// and runs on the main thread lazily (dynamic import keeps it out of the bundle).
// Remote media is read by HTTP range, never downloaded whole up front. Limits, retries and
// cache rules: monorepo docs/studio-media-cache.md.

import type { Input } from 'mediabunny';
import { PreviewCache, type PreviewLease, PreviewQueue } from './previewCache';

const MIB = 2 ** 20;

/** Decodes running at once, thumbnails and waveforms together. */
const MAX_CONCURRENT_READS = 2;
/** Requests one decode may hold open. */
const REQUESTS_PER_READ = 2;
/** File bytes one decode keeps in memory while it runs. */
const SOURCE_CACHE_BYTES = 32 * MIB;

const readQueue = new PreviewQueue(MAX_CONCURRENT_READS);
// Data URLs are ASCII, one byte a character. The key counts too: a data: source is its own key.
const thumbCache = new PreviewCache<string[]>(16 * MIB, (key, frames) =>
  frames.reduce((bytes, frame) => bytes + frame.length, key.length),
);
const waveCache = new PreviewCache<number[]>(
  4 * MIB,
  (key, peaks) => key.length + peaks.length * 8,
);

async function loadMediabunny() {
  return import('mediabunny');
}

type Mediabunny = Awaited<ReturnType<typeof loadMediabunny>>;

// Downsample a channel to `buckets` normalized peak values (max |amplitude| per
// bucket, clamped 0..1) — the waveform silhouette.
export function computePeaks(channel: Float32Array, buckets: number): number[] {
  const length = channel.length;
  if (length === 0 || buckets <= 0) return [];
  const peaks = new Array<number>(buckets).fill(0);
  const perBucket = length / buckets;
  for (let bucket = 0; bucket < buckets; bucket += 1) {
    const start = Math.floor(bucket * perBucket);
    const end = Math.min(length, Math.floor((bucket + 1) * perBucket));
    let max = 0;
    for (let i = start; i < end; i += 1) {
      const amplitude = Math.abs(channel[i]);
      if (amplitude > max) max = amplitude;
    }
    peaks[bucket] = max > 1 ? 1 : max;
  }
  return peaks;
}

/** Accumulate only samples inside the retained source interval; gaps stay silent. */
export function addWaveformChunk(
  peaks: number[],
  channel: Float32Array,
  sampleRate: number,
  timestamp: number,
  startSec: number,
  endSec: number,
): void {
  if (sampleRate <= 0 || !Number.isFinite(sampleRate) || endSec <= startSec) return;
  const start = Math.max(0, Math.ceil((startSec - timestamp) * sampleRate - 1e-6));
  const end = Math.min(channel.length, Math.ceil((endSec - timestamp) * sampleRate - 1e-6));
  for (let i = start; i < end; i++) {
    const bucket = Math.floor(
      ((timestamp + i / sampleRate - startSec) / (endSec - startSec)) * peaks.length,
    );
    if (bucket >= 0 && bucket < peaks.length)
      peaks[bucket] = Math.max(peaks[bucket]!, Math.min(1, Math.abs(channel[i]!)));
  }
}

const THUMB_HEIGHT = 64;

function downscaleToDataUrl(source: HTMLCanvasElement | OffscreenCanvas): string {
  const aspect = source.width > 0 ? source.width / source.height : 16 / 9;
  const height = THUMB_HEIGHT;
  const width = Math.max(1, Math.round(height * aspect));
  const scratch = document.createElement('canvas');
  scratch.width = width;
  scratch.height = height;
  const ctx = scratch.getContext('2d');
  if (!ctx) return '';
  ctx.drawImage(source, 0, 0, width, height);
  return scratch.toDataURL('image/jpeg', 0.6);
}

class PreviewHttpError extends Error {
  readonly retryable: boolean;

  constructor(status: number) {
    super(`Preview source answered HTTP ${status}`);
    this.name = 'PreviewHttpError';
    this.retryable = status === 408 || status === 425 || status === 429 || status >= 500;
  }
}

// Mediabunny retries a rejected fetch but not an error status, so a status becomes a rejection.
async function fetchMedia(url: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  const response = await fetch(url, init);
  if (response.ok) return response;
  void response.body?.cancel().catch(() => {});
  throw new PreviewHttpError(response.status);
}

export type PreviewReadLimits = {
  /** Network bytes one read may receive, refetches included. Local blobs are not counted. */
  maxNetworkBytes: number;
  /** One entry per retry, shared by every request of the read. */
  retryDelaysSec: readonly number[];
  /** A read that receives and decodes nothing for this long is abandoned. */
  stallMs: number;
};

const THUMBNAIL_LIMITS: PreviewReadLimits = {
  maxNetworkBytes: 128 * MIB,
  retryDelaysSec: [0.5, 1, 2],
  stallMs: 30_000,
};
const WAVEFORM_LIMITS: PreviewReadLimits = { ...THUMBNAIL_LIMITS, maxNetworkBytes: 256 * MIB };

/**
 * Opens `url`, runs `read` on it and always disposes it. Media that cannot give a preview (no
 * decoder, broken file, over the byte limit) resolves to `empty`, which the cache remembers.
 * A cancelled read, or a source that could not be reached, rejects, so it can be tried again.
 */
export async function readPreviewMedia<T>(
  url: string,
  signal: AbortSignal,
  limits: PreviewReadLimits,
  empty: T,
  read: (mb: Mediabunny, input: Input, onProgress: () => void) => Promise<T>,
): Promise<T> {
  const run = new AbortController();
  const cancel = () => run.abort(signal.reason);
  let input: Input | undefined;
  let sourceFailed = false;
  let stallTimer: ReturnType<typeof setTimeout> | undefined;
  const onProgress = () => {
    clearTimeout(stallTimer);
    if (run.signal.aborted) return;
    stallTimer = setTimeout(() => {
      sourceFailed = true;
      run.abort(new Error('Preview source stalled'));
    }, limits.stallMs);
  };

  let retries = 0;
  const getRetryDelay = (_attempts: number, error: unknown) => {
    const delay = limits.retryDelaysSec[retries];
    if (delay === undefined || (error instanceof PreviewHttpError && !error.retryable)) {
      sourceFailed = true;
      return null;
    }
    retries += 1;
    return delay;
  };

  const openSource = async (mb: Mediabunny) => {
    // A local object URL is already a Blob, which mediabunny reads lazily by slice.
    if (/^(blob|data):/i.test(url)) {
      const response = await fetch(url, { signal: run.signal }).catch((error: unknown) => {
        sourceFailed = true;
        throw error;
      });
      const source = new mb.BlobSource(await response.blob());
      source.on('read', onProgress);
      return source;
    }
    const source = new mb.UrlSource(url, {
      fetchFn: fetchMedia as typeof fetch,
      getRetryDelay,
      maxCacheSize: SOURCE_CACHE_BYTES,
      parallelism: REQUESTS_PER_READ,
      // Only a failed prefetch lands here; a read that needs those bytes asks for them again.
      handleUnhandledError: () => {},
    });
    let received = 0;
    source.on('read', ({ start, end }) => {
      onProgress();
      received += end - start;
      // Deferred: disposing inside the callback would pull the source from under its own read.
      if (received > limits.maxNetworkBytes)
        queueMicrotask(() => run.abort(new Error('Preview source is over its byte limit')));
    });
    return source;
  };

  const work = async () => {
    const mb = await loadMediabunny();
    const source = await openSource(mb);
    run.signal.throwIfAborted();
    input = new mb.Input({ source, formats: mb.ALL_FORMATS });
    return read(mb, input, onProgress);
  };
  // Racing the abort frees the queue slot even when a decoder never answers.
  const aborted = new Promise<never>((_, reject) => {
    run.signal.addEventListener(
      'abort',
      () => {
        input?.dispose();
        reject(run.signal.reason);
      },
      { once: true },
    );
  });
  signal.addEventListener('abort', cancel, { once: true });
  onProgress();
  try {
    return await Promise.race([work(), aborted]);
  } catch (error) {
    if (signal.aborted || sourceFailed) throw error;
    return empty;
  } finally {
    clearTimeout(stallTimer);
    signal.removeEventListener('abort', cancel);
    input?.dispose();
  }
}

export type MediaPreviewRequest = {
  url: string;
  /** Thumbnails, or waveform buckets. */
  count: number;
  startSec?: number;
  endSec?: number;
  reverse?: boolean;
};

/**
 * A Supabase signed URL gets a new token about every hour while its object stays the same, so the
 * token is left out: a re-signed clip finds the preview it already has. Other URLs are their own
 * identity.
 */
export function previewSourceIdentity(url: string): string {
  const query = url.indexOf('?');
  if (query < 0 || !/^https?:[^?]*\/storage\/v1\/(object|render\/image)\/sign\//i.test(url))
    return url;
  const params = new URLSearchParams(url.slice(query + 1));
  params.delete('token');
  const rest = params.toString();
  return url.slice(0, query) + (rest ? `?${rest}` : '');
}

/** Equal for requests that show the same preview. */
export function mediaPreviewKey(request: MediaPreviewRequest): string {
  return `${cacheKey(request)}${request.reverse ? ':reverse' : ''}`;
}

// Direction is left out: a reversed clip shows the same frames in the other order.
function cacheKey({ url, count, startSec = 0, endSec }: MediaPreviewRequest): string {
  return JSON.stringify([previewSourceIdentity(url), count, startSec, endSec]);
}

function isReadable({ count, startSec = 0, endSec }: MediaPreviewRequest): boolean {
  return (
    Number.isInteger(count) &&
    count > 0 &&
    Number.isFinite(startSec) &&
    startSec >= 0 &&
    (endSec === undefined || (Number.isFinite(endSec) && endSec > startSec))
  );
}

function decodeThumbnails(request: MediaPreviewRequest, signal: AbortSignal): Promise<string[]> {
  const { url, count, startSec = 0, endSec } = request;
  return readPreviewMedia<string[]>(
    url,
    signal,
    THUMBNAIL_LIMITS,
    [],
    async (mb, input, onProgress) => {
      const track = await input.getPrimaryVideoTrack();
      if (!track) return [];
      const end = endSec ?? (await input.computeDuration());
      if (end <= startSec) return [];
      // Each canvas is copied to a data URL before the next one is asked for, so one is enough.
      const sink = new mb.CanvasSink(track, { height: THUMB_HEIGHT, poolSize: 1 });
      const timestamps = Array.from(
        { length: count },
        (_, i) => startSec + ((end - startSec) * (i + 0.5)) / count,
      );
      const frames: string[] = [];
      for await (const wrapped of sink.canvasesAtTimestamps(timestamps)) {
        onProgress();
        frames.push(wrapped ? downscaleToDataUrl(wrapped.canvas) : '');
      }
      return frames;
    },
  );
}

function decodeWaveform(request: MediaPreviewRequest, signal: AbortSignal): Promise<number[]> {
  const { url, count: buckets, startSec = 0, endSec } = request;
  return readPreviewMedia<number[]>(
    url,
    signal,
    WAVEFORM_LIMITS,
    [],
    async (mb, input, onProgress) => {
      const track = await input.getPrimaryAudioTrack();
      if (!track) return [];
      const sink = new mb.AudioBufferSink(track);
      const end = endSec ?? (await input.computeDuration());
      if (end <= startSec) return [];
      const peaks = new Array<number>(buckets).fill(0);
      // AAC needs the previous packet's overlap state even when peaks start inside this packet.
      const packets = new mb.EncodedPacketSink(track);
      const first = await packets.getPacket(startSec, { metadataOnly: true });
      const previous = first
        ? await packets.getPacket(first.timestamp - 1 / (await track.getTimeResolution()), {
            metadataOnly: true,
          })
        : null;
      for await (const wrapped of sink.buffers(previous?.timestamp ?? startSec, end)) {
        onProgress();
        addWaveformChunk(
          peaks,
          wrapped.buffer.getChannelData(0),
          wrapped.buffer.sampleRate,
          wrapped.timestamp,
          startSec,
          end,
        );
      }
      return peaks;
    },
  );
}

function leasePreview<T>(
  cache: PreviewCache<T[]>,
  request: MediaPreviewRequest,
  decode: (request: MediaPreviewRequest, signal: AbortSignal) => Promise<T[]>,
): PreviewLease<T[]> {
  if (!isReadable(request)) return { value: Promise.resolve([]), release: () => {} };
  const lease = cache.acquire(cacheKey(request), (signal) =>
    readQueue.run(signal, () => decode(request, signal)),
  );
  return {
    value: lease.value.then(
      (values) => (request.reverse ? values.toReversed() : values),
      () => [],
    ),
    release: lease.release,
  };
}

/** Thumbnails held for as long as the lease is. `value` never rejects; no preview is `[]`. */
export function leaseThumbnails(request: MediaPreviewRequest): PreviewLease<string[]> {
  return leasePreview(thumbCache, request, decodeThumbnails);
}

/** Waveform peaks held for as long as the lease is. `value` never rejects; no preview is `[]`. */
export function leaseWaveform(request: MediaPreviewRequest): PreviewLease<number[]> {
  return leasePreview(waveCache, request, decodeWaveform);
}

// One-shot accessors for callers with nothing to cancel.
export function getThumbnails(
  url: string,
  count = 6,
  startSec = 0,
  endSec?: number,
  reverse = false,
): Promise<string[]> {
  const lease = leaseThumbnails({ url, count, startSec, endSec, reverse });
  return lease.value.finally(lease.release);
}

export function getWaveform(
  url: string,
  buckets = 60,
  startSec = 0,
  endSec?: number,
  reverse = false,
): Promise<number[]> {
  const lease = leaseWaveform({ url, count: buckets, startSec, endSec, reverse });
  return lease.value.finally(lease.release);
}
