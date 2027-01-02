// Media-library context grabbing for the organic agent's @-mention menu.
//
// Surfaces the unified media library (media.assets) as nested mention
// subfolders — source folders (All / Uploads / AI creations / Canvas) plus the
// brand's smart and manual collections — so a creative can be grabbed as agent
// context the same way it is browsed in the Library. The pure mappers/builders
// are unit-tested; the fetch helpers speak to the same /api/library endpoints
// the Library page uses.

import type {
  AgentMentionReference,
  MediaAsset,
  MediaCollection,
  MediaSearchResultItem,
} from '@continuum/contracts';
import type { useTranslations } from 'next-intl';
import type { AgentMentionSuggestion } from '@/lib/agent-references';
import { fetchLibraryCollections } from '@/lib/library/collections';
import { displayCollectionName } from '@/lib/library/seededLabels';
import {
  buildLibraryQuery,
  MEDIA_SOURCES,
  type SourceFilterValue,
  toContractSource,
} from '@/lib/media/filters';

const MEDIA_GROUP = 'Media library';
const MIN_SEMANTIC_QUERY = 2;

export type MediaSourceFolder = { value: SourceFilterValue; label: string };
type MentionSource = AgentMentionReference['source'];
export type MediaMentionText = ReturnType<typeof useTranslations<'library'>>;

const sourceKeys = {
  all: 'mentionAllMedia',
  upload: 'sourceUpload',
  ai_generated: 'sourceAiGenerated',
  canvas: 'sourceCanvas',
  inspiration: 'sourceInspiration',
  meta_ad: 'sourceMetaAd',
  hyperframe: 'sourceHyperframe',
  chat_upload: 'sourceChatUpload',
  clip: 'sourceClip',
  reel: 'sourceReel',
  backfill: 'sourceBackfill',
  figma: 'sourceFigma',
  forge: 'sourceForge',
  goal_artifact: 'sourceGoalArtifact',
} as const satisfies Record<SourceFilterValue, string>;

const kindKeys = {
  image: 'image_1aa4cb0b',
  video: 'video_d534be82',
  audio: 'audio_bc1b8890',
  file: 'file_50009ce1',
} as const satisfies Record<MediaAsset['kind'], string>;

// The browsable source folders shown when the user opens "Media library" with
// no query. Derived from the canonical MEDIA_SOURCES so every composited bucket
// gets a folder automatically. "backfill" is folded into All media — it has no
// first-class folder (same as the Library sidebar Browse group).
export const MEDIA_SOURCE_FOLDERS: MediaSourceFolder[] = [
  { value: 'all', label: 'All media' },
  ...MEDIA_SOURCES.filter((s) => s.value !== 'backfill'),
];

export const MEDIA_SOURCE_FOLDER_PREFIX = 'media-source:';
export const MEDIA_COLLECTION_FOLDER_PREFIX = 'media-collection:';

export function mediaAssetToMentionSuggestion(
  asset: MediaAsset,
  referenceSource: MentionSource = 'organic',
  uiText?: MediaMentionText,
): AgentMentionSuggestion {
  const label = asset.title ?? asset.storagePath.split('/').pop() ?? asset.id;
  const previewUrl = asset.signedUrl ?? asset.thumbnailUrl ?? null;
  const reference: AgentMentionReference = {
    id: asset.id,
    type: 'media_asset',
    label,
    source: referenceSource,
    metadata: {
      assetId: asset.id,
      kind: asset.kind,
      title: asset.title,
      description: asset.description,
      tags: asset.tags,
      mimeType: asset.mimeType,
      source: asset.source,
      // Durable storage coordinates — signed previewUrl can expire; re-sign
      // from bucket+storagePath when hydrating long-lived chat history.
      bucket: asset.bucket,
      storagePath: asset.storagePath,
      // Transient signed URL for immediate inline thumbs + hover previews.
      previewUrl,
      previewKind: asset.kind,
    },
  };
  return {
    key: `media:${asset.id}`,
    label,
    type: 'media_asset',
    source: referenceSource,
    group: uiText ? uiText('mentionMediaLibrary') : MEDIA_GROUP,
    description: [uiText ? uiText(kindKeys[asset.kind]) : asset.kind, asset.description]
      .filter(Boolean)
      .join(' · '),
    badge: uiText ? uiText(kindKeys[asset.kind]) : asset.kind,
    reference,
    preview: {
      url: previewUrl,
      // 'file' (.aep etc.) and 'audio' assets have no renderable inline preview.
      kind: asset.kind === 'file' || asset.kind === 'audio' ? undefined : asset.kind,
      label,
    },
  };
}

export function sourceFolderToSuggestion(
  folder: MediaSourceFolder,
  referenceSource: MentionSource = 'organic',
  uiText?: MediaMentionText,
): AgentMentionSuggestion {
  return {
    key: `${MEDIA_SOURCE_FOLDER_PREFIX}${folder.value}`,
    label: uiText ? uiText(sourceKeys[folder.value]) : folder.label,
    type: 'media_asset',
    source: referenceSource,
    group: uiText ? uiText('mentionMediaLibrary') : MEDIA_GROUP,
    childrenLabel: uiText ? uiText('mentionBrowseCreatives') : 'Browse creatives',
    isFolder: true,
  };
}

export function collectionToSuggestion(
  collection: MediaCollection,
  referenceSource: MentionSource = 'organic',
  uiText?: MediaMentionText,
): AgentMentionSuggestion {
  return {
    key: `${MEDIA_COLLECTION_FOLDER_PREFIX}${collection.id}`,
    label: uiText ? displayCollectionName(collection, uiText) : collection.name,
    type: 'media_asset',
    source: referenceSource,
    group: uiText ? uiText('mentionMediaLibrary') : MEDIA_GROUP,
    childrenLabel: uiText
      ? uiText(collection.kind === 'smart' ? 'mentionSmartCollection' : 'mentionCollection')
      : collection.kind === 'smart'
        ? 'Smart collection'
        : 'Collection',
    isFolder: true,
  };
}

export function filterSuggestionsByQuery(
  suggestions: AgentMentionSuggestion[],
  query: string,
): AgentMentionSuggestion[] {
  const normalized = query.trim().toLowerCase();
  if (!normalized) return suggestions;
  return suggestions.filter((s) =>
    [s.label, s.description].some((value) => value?.toLowerCase().includes(normalized)),
  );
}

// Maps a mention-menu folder key back to the source/collection it scopes to.
// Returns null for keys that are not media subfolders.
export function parseMediaFolderKey(
  key: string,
): { source: SourceFilterValue } | { collectionId: string } | null {
  if (key.startsWith(MEDIA_SOURCE_FOLDER_PREFIX)) {
    return { source: key.slice(MEDIA_SOURCE_FOLDER_PREFIX.length) as SourceFilterValue };
  }
  if (key.startsWith(MEDIA_COLLECTION_FOLDER_PREFIX)) {
    return { collectionId: key.slice(MEDIA_COLLECTION_FOLDER_PREFIX.length) };
  }
  return null;
}

export type FetchMediaMentionAssetsInput = {
  brandId: string;
  source?: SourceFilterValue;
  collectionId?: string;
  query?: string;
  limit?: number;
  referenceSource?: MentionSource;
  uiText?: MediaMentionText;
  signal?: AbortSignal;
};

// Lists library assets as mention suggestions. A query runs semantic search
// (POST /api/library/search) honoring the source filter; an empty query — or
// any collection browse, since the search endpoint has no collection filter —
// lists via GET /api/library/assets and client-filters by the typed query.
export async function fetchMediaMentionAssets(
  input: FetchMediaMentionAssetsInput,
): Promise<AgentMentionSuggestion[]> {
  const {
    brandId,
    source,
    collectionId,
    query,
    limit = 24,
    referenceSource = 'organic',
    uiText,
    signal,
  } = input;
  const trimmed = (query ?? '').trim();

  if (trimmed.length >= MIN_SEMANTIC_QUERY && !collectionId) {
    const contractSource = toContractSource(source);
    const response = await fetch('/api/library/search', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal,
      body: JSON.stringify({
        brandId,
        mode: 'text',
        query: trimmed,
        limit,
        ...(contractSource ? { filters: { source: contractSource } } : {}),
      }),
    });
    if (!response.ok) return [];
    const payload = (await response.json()) as { items?: MediaSearchResultItem[] };
    return (payload.items ?? []).map((item) =>
      mediaAssetToMentionSuggestion(item.asset, referenceSource, uiText),
    );
  }

  const params = buildLibraryQuery({ brandId, source: source ?? 'all', collectionId, limit });
  const response = await fetch(`/api/library/assets?${params.toString()}`, { signal });
  if (!response.ok) return [];
  const payload = (await response.json()) as { items?: MediaAsset[] };
  const suggestions = (payload.items ?? []).map((asset) =>
    mediaAssetToMentionSuggestion(asset, referenceSource, uiText),
  );
  return filterSuggestionsByQuery(suggestions, trimmed);
}

// The subfolders shown when "Media library" is opened with no query: the source
// folders followed by the brand's collections. Fail-open on the collections
// fetch so a miss still yields the source folders.
export async function fetchMediaLibraryFolders(
  brandId: string,
  referenceSource: MentionSource = 'organic',
  uiText?: MediaMentionText,
): Promise<AgentMentionSuggestion[]> {
  const collections = await fetchLibraryCollections(brandId).catch(() => []);
  return [
    ...MEDIA_SOURCE_FOLDERS.map((folder) =>
      sourceFolderToSuggestion(folder, referenceSource, uiText),
    ),
    ...collections.map((collection) => collectionToSuggestion(collection, referenceSource, uiText)),
  ];
}
