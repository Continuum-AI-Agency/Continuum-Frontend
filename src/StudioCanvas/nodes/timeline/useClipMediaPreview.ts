import { useEffect, useMemo, useRef, useState } from 'react';
import {
  leaseThumbnails,
  leaseWaveform,
  type MediaPreviewRequest,
  mediaPreviewKey,
} from './mediaThumbs';
import type { PreviewLease } from './previewCache';

// A trim drag asks for a new range on every pointer move; only the range it rests on is read.
const RANGE_SETTLE_MS = 120;

const NONE: never[] = [];

// A frame the source could not give is an empty string.
function leaseFrames(request: MediaPreviewRequest): PreviewLease<string[]> {
  const lease = leaseThumbnails(request);
  return { ...lease, value: lease.value.then((frames) => frames.filter(Boolean)) };
}

/** Holds the preview while the clip shows it, and lets go when the clip changes or unmounts. */
function useLeasedPreview<T>(
  request: MediaPreviewRequest | null,
  lease: (request: MediaPreviewRequest) => PreviewLease<T[]>,
): T[] {
  // Tagged with its key, so another range's result is never shown, and a re-signed URL for the
  // same media keeps what is on screen.
  const [landed, setLanded] = useState<{ key: string; values: T[] } | null>(null);
  const key = useMemo(() => (request ? mediaPreviewKey(request) : null), [request]);
  const lastKey = useRef<string | null>(null);

  useEffect(() => {
    if (!request || key === null) return;
    let active = true;
    let held: PreviewLease<T[]> | undefined;
    const start = () => {
      held = lease(request);
      void held.value.then((values) => {
        if (active) setLanded({ key, values });
      });
    };
    const settling = lastKey.current !== null && lastKey.current !== key;
    lastKey.current = key;
    const timer = settling ? setTimeout(start, RANGE_SETTLE_MS) : undefined;
    if (!settling) start();
    return () => {
      active = false;
      clearTimeout(timer);
      held?.release();
    };
  }, [request, key, lease]);

  return landed && landed.key === key ? landed.values : NONE;
}

// Async filmstrip + waveform for one clip, resolved from its source URL and
// cached in mediaThumbs. Returns empty arrays until decoded (or if the source has
// no video/audio), so the clip renders its label immediately and enriches when
// ready.
export function useClipMediaPreview(params: {
  url: string | undefined;
  isVideo: boolean;
  hasAudio: boolean;
  thumbnailCount?: number;
  waveformBuckets?: number;
  sourceStartSec?: number;
  sourceEndSec?: number;
  reverse?: boolean;
}): { thumbnails: string[]; peaks: number[] } {
  const {
    url,
    isVideo,
    hasAudio,
    thumbnailCount = 6,
    waveformBuckets = 60,
    sourceStartSec: startSec = 0,
    sourceEndSec: endSec,
    reverse = false,
  } = params;
  const frames = useMemo(
    () => (url && isVideo ? { url, count: thumbnailCount, startSec, endSec, reverse } : null),
    [url, isVideo, thumbnailCount, startSec, endSec, reverse],
  );
  const audio = useMemo(
    () => (url && hasAudio ? { url, count: waveformBuckets, startSec, endSec, reverse } : null),
    [url, hasAudio, waveformBuckets, startSec, endSec, reverse],
  );

  return {
    thumbnails: useLeasedPreview(frames, leaseFrames),
    peaks: useLeasedPreview(audio, leaseWaveform),
  };
}
