import type {
  EditorAudioClip,
  EditorOverlayClip,
  EditorProjectV2,
  EditorVideoClip,
} from '@continuum/contracts';
import { useEffect, useMemo, useState } from 'react';
import { listAssetVersions } from '@/lib/library/versions';
import type { TimelineInputSource } from '../../types';
import { exactVersionPreviewUrl } from './editorProjectV2AssemblyModel';

// Library signed URLs live 1 h; an entry is dropped 10 min sooner, so a clip is never handed one
// that dies mid-playback.
export const PREVIEW_URL_TTL_MS = 50 * 60 * 1000;
const resolvedPreviewUrls = new Map<string, { url: string; expiresAt: number }>();

export const libraryVersionKey = (assetId: string, versionId: string) => `${assetId}:${versionId}`;

/** Seeds the exact-version cache so a just-uploaded clip previews without a round trip. */
export function rememberPreviewUrl(
  assetId: string,
  versionId: string,
  url: string,
  now = Date.now(),
): void {
  resolvedPreviewUrls.set(libraryVersionKey(assetId, versionId), {
    url,
    expiresAt: now + PREVIEW_URL_TTL_MS,
  });
}

/** A cached URL still safe to play, or undefined (an expired one is evicted). */
export function cachedPreviewUrl(
  assetId: string,
  versionId: string,
  now = Date.now(),
): { url: string; expiresAt: number } | undefined {
  const key = libraryVersionKey(assetId, versionId);
  const entry = resolvedPreviewUrls.get(key);
  if (entry && entry.expiresAt <= now) resolvedPreviewUrls.delete(key);
  return entry && entry.expiresAt > now ? entry : undefined;
}

type ClipCoordinate = { clipId: string; assetId: string; versionId: string };

/**
 * Looks each asset up on its own and reports its clips as soon as they resolve, so one failed or
 * slow lookup leaves only that asset's clips without a preview.
 */
export async function resolveExactPreviewUrls(
  brandId: string,
  unresolved: readonly ClipCoordinate[],
  onResolved: (urls: Map<string, string>) => void,
): Promise<void> {
  const assets = [...new Set(unresolved.map((coordinate) => coordinate.assetId))];
  await Promise.all(
    assets.map(async (assetId) => {
      const versions = await listAssetVersions({ brandId, assetId }).catch(() => null);
      if (!versions) return;
      const resolved = new Map<string, string>();
      for (const coordinate of unresolved) {
        if (coordinate.assetId !== assetId) continue;
        const url = exactVersionPreviewUrl(versions, coordinate.versionId);
        if (!url) continue;
        rememberPreviewUrl(coordinate.assetId, coordinate.versionId, url);
        resolved.set(coordinate.clipId, url);
      }
      if (resolved.size) onResolved(resolved);
    }),
  );
}

function sourceCoordinates(clip: EditorVideoClip | EditorAudioClip | EditorOverlayClip) {
  const source = clip.source;
  if (source.sourceType !== 'library_asset' || !source.renditionId) return null;
  return { assetId: source.assetId, versionId: source.renditionId };
}

/** Clips placed straight off the canvas preview through the media bin's own URL. */
function allProjectTracks(project: EditorProjectV2): EditorProjectV2['tracks'] {
  return [...project.tracks, ...project.nestedSequences.flatMap((sequence) => sequence.tracks)];
}

function canvasNodeClipIds(project: EditorProjectV2): Array<{ clipId: string; nodeId: string }> {
  return allProjectTracks(project).flatMap((track) =>
    track.clips.flatMap((clip) =>
      'source' in clip && clip.source.sourceType === 'canvas_node'
        ? [{ clipId: clip.id, nodeId: clip.source.nodeId }]
        : [],
    ),
  );
}

export function useExactPreviewUrls(
  project: EditorProjectV2,
  brandId: string,
  pool: TimelineInputSource[],
): ReadonlyMap<string, string> {
  const [urls, setUrls] = useState<Map<string, string>>(new Map());
  // Bumped just before a cached URL expires, so the effect re-signs it.
  const [refreshTick, setRefreshTick] = useState(0);
  const coordinates = useMemo(() => {
    const values = allProjectTracks(project).flatMap((track) =>
      track.clips.flatMap((clip) => {
        if (clip.kind !== 'video' && clip.kind !== 'audio' && clip.kind !== 'overlay') return [];
        const source = sourceCoordinates(clip);
        return source ? [{ clipId: clip.id, ...source }] : [];
      }),
    );
    return values;
  }, [project]);
  const canvasClips = useMemo(() => canvasNodeClipIds(project), [project]);

  // biome-ignore lint/correctness/useExhaustiveDependencies: refreshTick only re-runs the effect.
  useEffect(() => {
    let cancelled = false;
    const now = Date.now();
    let refreshAt = now + PREVIEW_URL_TTL_MS;
    const poolUrls = new Map<string, string>();
    for (const canvasClip of canvasClips) {
      const url = pool.find((candidate) => candidate.nodeId === canvasClip.nodeId)?.previewUrl;
      if (url) poolUrls.set(canvasClip.clipId, url);
    }
    for (const coordinate of coordinates) {
      const source = pool.find(
        (candidate) =>
          candidate.sourceAssetId === coordinate.assetId &&
          candidate.sourceVersionId === coordinate.versionId &&
          candidate.previewUrl,
      );
      if (source?.previewUrl) poolUrls.set(coordinate.clipId, source.previewUrl);
      const cached = cachedPreviewUrl(coordinate.assetId, coordinate.versionId, now);
      if (cached) {
        poolUrls.set(coordinate.clipId, cached.url);
        refreshAt = Math.min(refreshAt, cached.expiresAt);
      }
    }
    setUrls(poolUrls);

    const unresolved = coordinates.filter(
      (coordinate) => !cachedPreviewUrl(coordinate.assetId, coordinate.versionId, now),
    );
    void resolveExactPreviewUrls(brandId, unresolved, (resolved) => {
      if (!cancelled) setUrls((current) => new Map([...current, ...resolved]));
    });
    const refresh = coordinates.length
      ? window.setTimeout(() => setRefreshTick((tick) => tick + 1), refreshAt - now)
      : undefined;
    return () => {
      cancelled = true;
      window.clearTimeout(refresh);
    };
  }, [brandId, canvasClips, coordinates, pool, refreshTick]);

  return urls;
}
