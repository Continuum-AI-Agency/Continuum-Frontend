// Shared media-library filter vocabulary + query builder. Used by the library
// page filter chips, the useMediaLibrary pagination hook, and the ai-studio
// "Library" tab so every surface speaks the same source/type filter language.

import {
  AUDIO_CODEC_FAMILIES,
  type CustomField,
  DEFAULT_LIBRARY_SORT,
  formatLibraryThenBy,
  HDR_DYNAMIC_RANGES,
  LIBRARY_FORMAT_GROUP_LABELS,
  type LibraryBrowseQuery,
  type LibraryDateRange,
  type LibraryMediaType,
  type LibraryNumericRange,
  type LibraryRangeFilters,
  type LibrarySort,
  type LibrarySortKey,
  type LibraryTechnicalFilters,
  type MediaKind,
  type MediaSearchFilters,
  type MediaSource,
  VIDEO_CODEC_FAMILIES,
} from '@continuum/contracts';

export type SourceFilterValue = MediaSource | 'all';
export type KindFilterValue = MediaKind | 'all';

export type FilterOption<T extends string> = { value: T; label: string };

// Canonical, ordered creative-source vocabulary — the single source of truth.
// Every library/grabber surface (filter chips, sidebar Browse folders, the
// grabber's source subfolders, badge labels) derives from this list, so adding a
// source (with its contract enum value + migration) lights it up everywhere at
// once. Each value is a delineated folder; the bytes may live in different
// storage buckets but composite into the one media.assets registry.
export const MEDIA_SOURCES: FilterOption<MediaSource>[] = [
  { value: 'upload', label: 'Uploads' },
  { value: 'ai_generated', label: 'AI Creations' },
  { value: 'canvas', label: 'Canvas' },
  { value: 'inspiration', label: 'Inspiration' },
  // Our OWN ad creatives pulled back out of Meta (Creative DNA import), as
  // distinct from `inspiration`, which is a COMPETITOR's ad.
  { value: 'meta_ad', label: 'Ad Creatives' },
  { value: 'hyperframe', label: 'HyperFrames' },
  { value: 'chat_upload', label: 'Chat Uploads' },
  { value: 'clip', label: 'Clips' },
  { value: 'reel', label: 'Reels' },
  { value: 'backfill', label: 'Imported' },
  { value: 'figma', label: 'Figma' },
  { value: 'forge', label: 'Forge renders' },
  { value: 'goal_artifact', label: 'Goal artifacts' },
];

export const SOURCE_FILTERS: FilterOption<SourceFilterValue>[] = [
  { value: 'all', label: 'All' },
  ...MEDIA_SOURCES,
];

// Sources describe how an asset entered or was created in Continuum. They are
// deliberately an advanced facet, not top-level folders: a Reel is still a
// video and a HyperFrame may be an image or video.
export const CREATION_METHOD_GROUPS: FilterOption<MediaSource>[] = [
  { value: 'upload', label: 'Upload' },
  { value: 'ai_generated', label: 'AI generated' },
  { value: 'canvas', label: 'Canvas' },
  { value: 'inspiration', label: 'Inspiration' },
  { value: 'meta_ad', label: 'Ad import' },
  { value: 'hyperframe', label: 'HyperFrame' },
  { value: 'chat_upload', label: 'Chat upload' },
  { value: 'clip', label: 'Clip' },
  { value: 'reel', label: 'Reel' },
  { value: 'backfill', label: 'Imported' },
  { value: 'figma', label: 'Figma' },
  { value: 'forge', label: 'Forge' },
];

// Per-source display label keyed by source value. Derived from MEDIA_SOURCES so
// it can never drift out of completeness with the contract enum.
export const SOURCE_LABEL: Record<MediaSource, string> = Object.fromEntries(
  MEDIA_SOURCES.map((s) => [s.value, s.label]),
) as Record<MediaSource, string>;

export const KIND_FILTERS: FilterOption<KindFilterValue>[] = [
  { value: 'all', label: 'All' },
  { value: 'image', label: 'Images' },
  { value: 'video', label: 'Videos' },
  { value: 'file', label: 'Project files' },
  { value: 'audio', label: 'Audio' },
];

export const LIBRARY_SORT_OPTIONS: FilterOption<LibrarySort>[] = [
  { value: 'created_desc', label: 'Recently added' },
  { value: 'created_asc', label: 'Oldest first' },
  { value: 'updated_desc', label: 'Recently updated' },
  { value: 'name_asc', label: 'Name A–Z' },
  { value: 'name_desc', label: 'Name Z–A' },
  { value: 'size_desc', label: 'Largest first' },
  { value: 'size_asc', label: 'Smallest first' },
  { value: 'duration_desc', label: 'Longest first' },
  { value: 'duration_asc', label: 'Shortest first' },
  { value: 'resolution_desc', label: 'Highest resolution' },
  { value: 'frame_rate_desc', label: 'Highest frame rate' },
  { value: 'bit_rate_desc', label: 'Highest bit rate' },
  { value: 'most_used', label: 'Most used' },
  { value: 'best_performing', label: 'Best performing' },
  { value: 'manual', label: 'Manual collection order' },
];

/** Secondary sort choices ("then by"), each in either direction. */
export const LIBRARY_THEN_BY_KEYS: FilterOption<LibrarySortKey>[] = [
  { value: 'created', label: 'Date added' },
  { value: 'updated', label: 'Date updated' },
  { value: 'name', label: 'Name' },
  { value: 'size', label: 'File size' },
  { value: 'duration', label: 'Duration' },
  { value: 'resolution', label: 'Resolution' },
  { value: 'frame_rate', label: 'Frame rate' },
  { value: 'bit_rate', label: 'Bit rate' },
  { value: 'page_count', label: 'Pages' },
  { value: 'format', label: 'Format' },
  { value: 'review', label: 'Review status' },
  { value: 'comments', label: 'Comments' },
];

export type LibraryMessageKey = keyof typeof import('../../../messages/library/en.json');

// The library catalog key for each English label in the option lists above. The lists keep
// their English (tests, search matching, badges); a surface shows libraryLabel(label, t).
const LIBRARY_LABEL_KEYS: Readonly<Record<string, LibraryMessageKey>> = {
  'Recently added': 'recently_added_96ec5d33',
  'Oldest first': 'oldest_first_6e2ebdab',
  'Recently updated': 'recently_updated_474b2a86',
  'Name A–Z': 'name_a_z_7ed96629',
  'Name Z–A': 'name_z_a_a5b2d1d7',
  'Largest first': 'largest_first_251452cb',
  'Smallest first': 'smallest_first_4b15d87c',
  'Longest first': 'longest_first_3120900a',
  'Shortest first': 'shortest_first_3db1a0ff',
  'Highest resolution': 'highest_resolution_ef1e8d63',
  'Highest frame rate': 'highest_frame_rate_b80a821e',
  'Highest bit rate': 'highest_bit_rate_b80aa9e7',
  'Most used': 'most_used_d3365a6d',
  'Best performing': 'best_performing_534a5900',
  'Manual collection order': 'manual_collection_order_6ed5cffc',
  'Date added': 'date_added_3321b9f6',
  'Date updated': 'date_updated_759c2f4e',
  Name: 'name_dcd1d522',
  'File size': 'file_size_ff044294',
  Duration: 'duration_4fc52a3c',
  Resolution: 'resolution_d4055faf',
  'Frame rate': 'frame_rate_68e19e4c',
  'Bit rate': 'bit_rate_0087fbde',
  Pages: 'pages_9046da16',
  Format: 'format_2f343666',
  'Review status': 'review_status_a410d701',
  Comments: 'comments_355f79f2',
  All: 'all_a52ace42',
  Images: 'images_be7e2f20',
  Videos: 'videos_c9a96394',
  'Project files': 'project_files_2a3d9a24',
  Audio: 'audio_bc1b8890',
  Uploads: 'sourceUpload',
  Upload: 'sourceUpload',
  'AI Creations': 'ai_creations_257d4e8b',
  'AI generated': 'ai_generated_5ed40148',
  Canvas: 'canvas_3824a9f4',
  Inspiration: 'sourceInspiration',
  'Ad Creatives': 'sourceMetaAd',
  'Ad import': 'ad_import_28d8cc15',
  HyperFrames: 'sourceHyperframe',
  HyperFrame: 'hyperframe_955b29d6',
  'Chat Uploads': 'sourceChatUpload',
  'Chat upload': 'chat_upload_50a098f7',
  Clips: 'clips_4b782ddc',
  Clip: 'clip_82337888',
  Reels: 'sourceReel',
  Reel: 'reel_9cb145e8',
  Imported: 'sourceBackfill',
  Figma: 'figma_ce460410',
  'Forge renders': 'sourceForge',
  Forge: 'forge_8899ecd1',
  'Goal artifacts': 'sourceGoalArtifact',
};

/** An option label in the viewer's language; a label with no catalog key stays as it is. */
export function libraryLabel(label: string, translate: (key: LibraryMessageKey) => string): string {
  const key = LIBRARY_LABEL_KEYS[label];
  return key ? translate(key) : label;
}

const DESTINATION_TITLE_KEYS: Readonly<Record<string, LibraryMessageKey>> = {
  home: 'home_3a786953',
  canvas: 'canvas_3824a9f4',
  elements: 'elements_e1ff7a90',
  sources: 'source_files_fa125556',
  templates: 'templates_56b564b7',
  review: 'needs_review_07297fa9',
  everything: 'everything_75304cf7',
  images: 'images_be7e2f20',
  videos: 'videos_c9a96394',
};

/** The Library page heading for a destination, the carousel view or a kind filter, translated. */
export function libraryBrowseTitle(
  view: {
    destination?: LibraryBrowseQuery['destination'];
    mediaType?: LibraryMediaType | null;
    kind?: KindFilterValue | null;
  },
  translate: (key: LibraryMessageKey) => string,
): string | undefined {
  const destinationKey = DESTINATION_TITLE_KEYS[view.destination ?? ''];
  if (destinationKey) return translate(destinationKey);
  if (view.mediaType === 'carousel') return translate('carousels_0cfcbfc1');
  const kindLabel = KIND_FILTERS.find((option) => option.value === view.kind)?.label;
  return kindLabel ? libraryLabel(kindLabel, translate) : undefined;
}

/** A sort's label, including the ones only a List column header sets (`frame_rate_asc`). */
export function librarySortLabel(
  sort: LibrarySort,
  translate?: (key: LibraryMessageKey) => string,
): string {
  const shown = (label: string) => (translate ? libraryLabel(label, translate) : label);
  const named = LIBRARY_SORT_OPTIONS.find((option) => option.value === sort);
  if (named) return shown(named.label);
  const key = sort.slice(0, sort.lastIndexOf('_'));
  const words = key.replaceAll('_', ' ');
  const thenBy = LIBRARY_THEN_BY_KEYS.find((option) => option.value === key)?.label;
  const label = thenBy ? shown(thenBy) : words.charAt(0).toUpperCase() + words.slice(1);
  return `${label} ${sort.endsWith('_asc') ? '↑' : '↓'}`;
}

/** Short-edge presets, so a portrait 4K clip counts as 4K too. */
export const LIBRARY_RESOLUTION_PRESETS = [
  { min: 720, label: '720p+' },
  { min: 1080, label: '1080p+' },
  { min: 2160, label: '4K+' },
] as const;

/** The object-valued filters: format groups, row ranges, technical predicates, field ranges. */
export type StructuredLibraryFilters = Pick<
  MediaSearchFilters,
  'families' | 'ranges' | 'technical' | 'fieldRanges'
>;

/**
 * The brand's Rating field: a `rating` field first, else a select or status named "Rating" —
 * the seeded ★ select, whose 1-based option position is its star count.
 */
export function libraryRatingField(
  fields: readonly CustomField[] | null | undefined,
): CustomField | null {
  return (
    fields?.find((field) => field.type === 'rating') ??
    fields?.find(
      (field) =>
        (field.type === 'single_select' || field.type === 'status') &&
        field.name.trim().toLowerCase() === 'rating',
    ) ??
    null
  );
}

/** Drops unset and emptied keys, and answers undefined when nothing is left: an empty filter object must never reach a URL. */
export function compactFilters<T extends object>(value: T | undefined): T | undefined {
  if (!value) return undefined;
  const entries = Object.entries(value).filter(
    ([, entry]) => entry !== undefined && !(Array.isArray(entry) && entry.length === 0),
  );
  return entries.length > 0 ? (Object.fromEntries(entries) as T) : undefined;
}

const decimal = (value: number) => String(Math.round(value * 100) / 100);

type NumericRangeKey = Exclude<keyof LibraryRangeFilters, 'createdAt' | 'updatedAt'>;

const RANGE_UNITS: Readonly<Record<NumericRangeKey, (value: number) => string>> = {
  durationMs: (value) => `${decimal(value / 1000)} s`,
  resolution: (value) => `${decimal(value)}p`,
  frameRate: (value) => `${decimal(value)} fps`,
  bitRate: (value) => `${decimal(value / 1e6)} Mb/s`,
  sizeBytes: (value) => `${decimal(value / 1e6)} MB`,
  pageCount: (value) => `${decimal(value)} pages`,
  audioSampleRate: (value) => `${decimal(value / 1000)} kHz`,
  audioChannels: (value) => `${decimal(value)} ch`,
  bitDepth: (value) => `${decimal(value)}-bit`,
};

function rangeText<V>(range: { min?: V; max?: V }, format: (value: V) => string): string {
  if (range.min !== undefined && range.max !== undefined) {
    return `${format(range.min)}–${format(range.max)}`;
  }
  return range.min !== undefined ? `≥ ${format(range.min)}` : `≤ ${format(range.max as V)}`;
}

function dateRangeText(verb: string, range: LibraryDateRange): string {
  const day = (ms: number) =>
    new Date(ms).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
  // `before` is exclusive, so the last day shown is the one before it.
  const from = range.after ? day(Date.parse(range.after)) : null;
  const to = range.before ? day(Date.parse(range.before) - 1) : null;
  if (from && to) return `${verb} ${from} – ${to}`;
  return from ? `${verb} since ${from}` : `${verb} through ${to}`;
}

function codecLabel(families: Record<string, { label: string }>, codec: string): string {
  return families[codec]?.label ?? codec;
}

/**
 * One removable chip per active structured filter. The id names exactly what
 * withoutStructuredFilter removes: `families:video`, `ranges:durationMs`,
 * `technical:videoCodecs:prores`, `technical:hasAlpha`, `fieldRanges:<field id>`.
 */
export function structuredFilterChips(
  filters: StructuredLibraryFilters,
  fields: readonly CustomField[] = [],
): { id: string; label: string }[] {
  const chips: { id: string; label: string }[] = [];
  for (const family of filters.families ?? []) {
    chips.push({ id: `families:${family}`, label: LIBRARY_FORMAT_GROUP_LABELS[family] });
  }
  const ranges = filters.ranges ?? {};
  for (const key of Object.keys(RANGE_UNITS) as NumericRangeKey[]) {
    const range: LibraryNumericRange | undefined = ranges[key];
    if (!range) continue;
    const preset =
      key === 'resolution' && range.max === undefined
        ? LIBRARY_RESOLUTION_PRESETS.find((option) => option.min === range.min)
        : undefined;
    chips.push({ id: `ranges:${key}`, label: preset?.label ?? rangeText(range, RANGE_UNITS[key]) });
  }
  if (ranges.createdAt) {
    chips.push({ id: 'ranges:createdAt', label: dateRangeText('Added', ranges.createdAt) });
  }
  if (ranges.updatedAt) {
    chips.push({ id: 'ranges:updatedAt', label: dateRangeText('Updated', ranges.updatedAt) });
  }
  const technical = filters.technical ?? {};
  for (const codec of technical.videoCodecs ?? []) {
    chips.push({
      id: `technical:videoCodecs:${codec}`,
      label: codecLabel(VIDEO_CODEC_FAMILIES, codec),
    });
  }
  for (const codec of technical.audioCodecs ?? []) {
    chips.push({
      id: `technical:audioCodecs:${codec}`,
      label: codecLabel(AUDIO_CODEC_FAMILIES, codec),
    });
  }
  const dynamicRanges = technical.dynamicRanges ?? [];
  if (dynamicRanges.length > 0) {
    const allHdr =
      dynamicRanges.length === HDR_DYNAMIC_RANGES.length &&
      HDR_DYNAMIC_RANGES.every((range) => dynamicRanges.includes(range));
    chips.push({
      id: 'technical:dynamicRanges',
      label: allHdr
        ? 'HDR'
        : dynamicRanges.map((range) => range.replaceAll('_', ' ').toUpperCase()).join(' / '),
    });
  }
  if (technical.hasAlpha !== undefined) {
    chips.push({
      id: 'technical:hasAlpha',
      label: technical.hasAlpha ? 'Transparency' : 'No transparency',
    });
  }
  if (technical.hasLocation !== undefined) {
    chips.push({
      id: 'technical:hasLocation',
      label: technical.hasLocation ? 'Has location' : 'No location',
    });
  }
  const ratingFieldId = libraryRatingField(fields)?.id;
  for (const range of filters.fieldRanges ?? []) {
    const label =
      range.fieldId === ratingFieldId
        ? range.max === undefined
          ? `★ ${range.min}+`
          : `★ ${rangeText(range, String)}`
        : `${fields.find((field) => field.id === range.fieldId)?.name ?? 'Field'} ${rangeText(range, String)}`;
    chips.push({ id: `fieldRanges:${range.fieldId}`, label });
  }
  return chips;
}

/** The filters without the one a structuredFilterChips id names; emptied keys are dropped. */
export function withoutStructuredFilter<T extends StructuredLibraryFilters>(
  filters: T,
  id: string,
): T {
  const [group, key, value] = id.split(':');
  const next: T = { ...filters };
  if (group === 'families') {
    next.families = filters.families?.filter((family) => family !== key);
  } else if (group === 'ranges') {
    const ranges: LibraryRangeFilters = { ...filters.ranges };
    delete ranges[key as keyof LibraryRangeFilters];
    next.ranges = compactFilters(ranges);
  } else if (group === 'technical') {
    const technical: LibraryTechnicalFilters = { ...filters.technical };
    if (key === 'videoCodecs' || key === 'audioCodecs') {
      technical[key] = technical[key]?.filter((codec) => codec !== value);
    } else {
      delete technical[key as keyof LibraryTechnicalFilters];
    }
    next.technical = compactFilters(technical);
  } else if (group === 'fieldRanges') {
    next.fieldRanges = filters.fieldRanges?.filter((range) => range.fieldId !== key);
  }
  for (const name of ['families', 'ranges', 'technical', 'fieldRanges'] as const) {
    const entry = next[name];
    if (entry === undefined || (Array.isArray(entry) && entry.length === 0)) delete next[name];
  }
  return next;
}

export type LibraryQueryInput = {
  brandId: string;
  collectionId?: string | null;
  source?: SourceFilterValue | null;
  kind?: KindFilterValue | null;
  tags?: readonly string[] | null;
  sort?: LibrarySort | null;
  offset?: number;
  limit?: number;
};

export function mediaTypeToKind(mediaType: LibraryMediaType): MediaKind | null {
  if (mediaType === 'image' || mediaType === 'video' || mediaType === 'audio') return mediaType;
  if (mediaType === 'project_file') return 'file';
  return null;
}

export function kindToMediaType(kind: MediaKind | null | undefined): LibraryMediaType {
  if (kind === 'image' || kind === 'video' || kind === 'audio') return kind;
  if (kind === 'file') return 'project_file';
  return 'all';
}

function setList(params: URLSearchParams, key: string, values: readonly string[]): void {
  if (values.length > 0) params.set(key, values.join(','));
}

function setJson(params: URLSearchParams, key: string, value: object | undefined): void {
  if (value && Object.keys(value).length > 0) params.set(key, JSON.stringify(value));
}

/** Canonical URL/API representation shared by grid, board, and saved views. */
export function buildLibraryBrowseParams(
  query: LibraryBrowseQuery,
  options: { includeBrandId?: boolean; cursor?: string | null } = {},
): URLSearchParams {
  const params = new URLSearchParams();
  if (options.includeBrandId !== false) params.set('brandId', query.brandId);
  if (query.mediaType !== 'all') params.set('mediaType', query.mediaType);
  setList(params, 'createdWith', query.createdWith);
  setList(params, 'placements', query.placements);
  setList(params, 'tags', query.tags);
  setList(params, 'reviewStatuses', query.reviewStatuses);
  setList(params, 'ownerIds', query.ownerIds);
  setList(params, 'campaignIds', query.campaignIds);
  setList(params, 'projectIds', query.projectIds);
  setList(params, 'usageRights', query.usageRights);
  if (query.collectionId) params.set('collection', query.collectionId);
  if (query.used !== undefined && query.used !== null) params.set('used', String(query.used));
  if (query.shared !== undefined && query.shared !== null) {
    params.set('shared', String(query.shared));
  }
  if (query.leadingOnly) params.set('leadingOnly', 'true');
  if (query.templateOnly) params.set('templateOnly', 'true');
  if (query.destination) params.set('destination', query.destination);
  setList(params, 'aspectRatios', query.aspectRatios);
  if (query.previewFrame && query.previewFrame !== 'native') {
    params.set('frame', query.previewFrame);
  }
  setList(params, 'ratios', query.ratios);
  setList(params, 'fonts', query.fonts);
  if (query.search) params.set('search', query.search);
  setList(params, 'families', query.families);
  setJson(params, 'ranges', query.ranges);
  setJson(params, 'technical', query.technical);
  if (query.fieldRanges.length > 0) setJson(params, 'fieldRanges', query.fieldRanges);
  if (query.sort !== DEFAULT_LIBRARY_SORT) params.set('sort', query.sort);
  if (query.thenBy.length > 0) params.set('thenBy', formatLibraryThenBy(query.thenBy));
  if (query.sortFieldId) params.set('sortField', query.sortFieldId);
  if (query.performanceWindow !== 'd30') {
    params.set('performanceWindow', query.performanceWindow);
  }
  if (query.layout !== 'grid') params.set('layout', query.layout);
  if (query.boardGroupBy !== 'review_status') params.set('boardGroupBy', query.boardGroupBy);
  const cursor = options.cursor === undefined ? query.cursor : options.cursor;
  if (cursor) params.set('cursor', cursor);
  if (query.limit !== 48) params.set('limit', String(query.limit));
  return params;
}

// The query string for the Library's assets route. "all"/empty filters are omitted
// so the route treats them as unset (no .eq applied server-side).
export function buildLibraryQuery(input: LibraryQueryInput): URLSearchParams {
  const params = new URLSearchParams({ brandId: input.brandId });
  if (input.collectionId) params.set('collectionId', input.collectionId);
  if (input.source && input.source !== 'all') params.set('source', input.source);
  if (input.kind && input.kind !== 'all') params.set('kind', input.kind);
  if (input.tags && input.tags.length > 0) params.set('tags', input.tags.join(','));
  if (input.sort && input.sort !== DEFAULT_LIBRARY_SORT) params.set('sort', input.sort);
  if (typeof input.offset === 'number') params.set('offset', String(input.offset));
  if (typeof input.limit === 'number') params.set('limit', String(input.limit));
  return params;
}

// Narrow a chip value to the contract source/kind (drops "all"). Used when
// threading filters into the search request body.
export function toContractSource(value?: SourceFilterValue | null): MediaSource | undefined {
  return value && value !== 'all' ? value : undefined;
}

export function toContractKind(value?: KindFilterValue | null): MediaKind | undefined {
  return value && value !== 'all' ? value : undefined;
}

export type LibraryTagOption = { tag: string; count: number };
