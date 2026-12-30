import {
  applyPlannerFutureFloor,
  deliveryConfirmationSchema,
  draftFormatCandidates,
  formatPlannerTimeOfDay,
  type OrganicMediaStage,
  organicUgcSpecSchema,
  PLANNER_DEFAULT_TIME_OF_DAY,
  PUBLISH_PLATFORM_LABELS,
  PUBLISH_PLATFORM_ORDER,
  parsePlannerTimeOfDay,
  parseSiblingClientKey,
  readPlannerLiveOrigin,
  plannerCompositionSchema,
  plannerDayIdInZone,
  plannerDraftHasCopy,
  plannerInstantFromDayTime,
  plannerTimeOfDayInZone,
  publishFailureNoticeSchema,
  publishOptionsByPlatformSchema,
  resolveOrganicMediaStage,
  resolvePlannerTimeZone,
  toPlannerTimeLabel,
} from '@continuum/contracts';
import {
  makeCalendarDay,
  UNSCHEDULED_DAY_ID,
} from '@/components/organic/primitives/calendar-utils';
import type {
  OrganicCalendarDay,
  OrganicCalendarDraft,
  OrganicDraftStatus,
  PlannerPublishPause,
} from '@/components/organic/primitives/types';
import { groupMemberDrafts } from '@/lib/organic/groupDraft';
import type { OrganicPlatformKey } from '@/lib/organic/platforms';
import { isOrganicPlatformKey } from '@/lib/organic/platforms';
import { publishPlanSource } from '@/lib/organic/publishPlan';

/**
 * The titles quick-create gives a post before anyone names it, in every UI language
 * (messages/organic `newPlatformPost`, `newPost`, `contentIdea`; a test keeps them in step).
 * A row keeps the title in the language and platform it was created with, so a reader in
 * another language, or after the platform changed, must still recognise it as a default.
 */
export const DEFAULT_TITLE_WORDS = [
  { platformPost: 'New {platform} post', post: 'New post', idea: 'Content idea' },
  { platformPost: 'Nueva publicación para {platform}', post: 'Nueva publicación', idea: 'Idea de contenido' },
  { platformPost: 'Nova publicação para {platform}', post: 'Nova publicação', idea: 'Ideia de conteúdo' },
] as const;

// calendar-draft-persistence's own fallback for a row with no title anywhere.
const UNTITLED_FALLBACK = 'Saved draft';

export type DefaultTitleKind = 'post' | 'idea';

/** Which default a title is ('post' for any "New … post", 'idea'), or null for a real title. */
export function defaultDraftTitleKind(title: string): DefaultTitleKind | null {
  const trimmed = title.trim();
  if (trimmed === '' || trimmed === UNTITLED_FALLBACK) return 'post';
  for (const words of DEFAULT_TITLE_WORDS) {
    if (trimmed === words.idea) return 'idea';
    if (trimmed === words.post) return 'post';
    const [before, after] = words.platformPost.split('{platform}') as [string, string];
    const platform = trimmed.slice(before.length, trimmed.length - after.length);
    if (
      trimmed.startsWith(before) &&
      trimmed.endsWith(after) &&
      trimmed.length > before.length + after.length &&
      PUBLISH_PLATFORM_ORDER.some((key) => PUBLISH_PLATFORM_LABELS[key] === platform)
    ) {
      return 'post';
    }
  }
  return null;
}

/**
 * A manual post that holds nothing a person wrote or chose to keep: no row yet, a default
 * title, and no copy, idea, brief, media or hashtags. Opening "New post" and walking away
 * leaves exactly this, and saving it would put a blank "New Instagram post" on the calendar.
 * A placeholder is an explicit "post here" and is never blank in this sense.
 */
export function isBlankManualDraft(draft: OrganicCalendarDraft): boolean {
  if (draft.origin !== 'manual' || draft.backendDraftId) return false;
  if (draft.status !== 'draft' && draft.status !== 'scheduled') return false;
  if (defaultDraftTitleKind(draft.title) === null) return false;
  const written = [
    draft.captionPreview,
    draft.summary,
    draft.creativeIdea,
    draft.brief,
    draft.creativeDirectionPrompt,
  ].some((text) => Boolean(text?.trim()));
  const media =
    draft.mediaCount > 0 ||
    Boolean(draft.publishingAssets?.length) ||
    Boolean(draft.mediaSuggestion?.assetUrl || draft.mediaSuggestion?.url);
  const tags = Object.values(draft.hashtags ?? {}).some((value) =>
    Array.isArray(value) ? value.length > 0 : Boolean(value),
  );
  return !written && !media && !tags;
}

type PersistedDraftStatus = 'draft' | 'scheduled' | 'published' | 'failed' | 'placeholder';

function asArray(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}

type HyperframeMediaSuggestion = NonNullable<
  NonNullable<OrganicCalendarDraft['mediaSuggestion']>['hyperframe']
>;

function restoreHyperframe(value: unknown): HyperframeMediaSuggestion | undefined {
  const obj = asRecord(value);
  if (Object.keys(obj).length === 0) return undefined;
  const mp4StatusRaw = readString(obj.mp4Status);
  const mp4Status =
    mp4StatusRaw === 'pending' || mp4StatusRaw === 'ready' || mp4StatusRaw === 'failed'
      ? mp4StatusRaw
      : null;
  return {
    generated: typeof obj.generated === 'boolean' ? obj.generated : null,
    compositionId: readString(obj.compositionId) ?? null,
    bucket: readString(obj.bucket) ?? null,
    htmlPath: readString(obj.htmlPath) ?? null,
    coverImageUrl: readString(obj.coverImageUrl) ?? null,
    coverPath: readString(obj.coverPath) ?? null,
    coverBase64: readString(obj.coverBase64) ?? null,
    mp4Bucket: readString(obj.mp4Bucket) ?? null,
    mp4Path: readString(obj.mp4Path) ?? null,
    mp4Url: readString(obj.mp4Url) ?? null,
    mp4Status,
    error: readString(obj.error) ?? null,
    spec: obj.spec ?? null,
  };
}

type ReelMediaSuggestion = NonNullable<
  NonNullable<OrganicCalendarDraft['mediaSuggestion']>['reel']
>;

function restoreReel(value: unknown): ReelMediaSuggestion | undefined {
  const obj = asRecord(value);
  if (Object.keys(obj).length === 0) return undefined;
  const roleOf = (raw: unknown): 'hook' | 'body' | 'cta' | null => {
    const r = readString(raw);
    return r === 'hook' || r === 'body' || r === 'cta' ? r : null;
  };
  return {
    generated: typeof obj.generated === 'boolean' ? obj.generated : null,
    url: readString(obj.url) ?? null,
    bucket: readString(obj.bucket) ?? null,
    signedUrl: readString(obj.signedUrl) ?? null,
    mimeType: readString(obj.mimeType) ?? null,
    durationSec: readNumber(obj.durationSec) ?? null,
    scenes: asArray(obj.scenes)
      .filter((s): s is Record<string, unknown> =>
        Boolean(s && typeof s === 'object' && !Array.isArray(s)),
      )
      .map((scene) => ({
        index: readNumber(scene.index) ?? null,
        role: roleOf(scene.role),
        prompt: readString(scene.prompt) ?? null,
        captionText: readString(scene.captionText) ?? null,
        durationSec: readNumber(scene.durationSec) ?? null,
        bucket: readString(scene.bucket) ?? null,
        clipUrl: readString(scene.clipUrl) ?? null,
        signedClipUrl: readString(scene.signedClipUrl) ?? null,
        assetId: readString(scene.assetId) ?? null,
        error: readString(scene.error) ?? null,
      })),
    composition: plannerCompositionSchema.safeParse(obj.composition).data ?? null,
    ugc: organicUgcSpecSchema.safeParse(obj.ugc).data ?? null,
    error: readString(obj.error) ?? null,
  };
}

function restoreStoryboard(
  value: unknown,
): NonNullable<OrganicCalendarDraft['mediaSuggestion']>['storyboard'] {
  const arr = asArray(value).filter((a): a is Record<string, unknown> =>
    Boolean(a && typeof a === 'object' && !Array.isArray(a)),
  );
  if (arr.length === 0) return undefined;
  return arr.map((item) => ({
    role: readString(item.role) ?? null,
    bucket: readString(item.bucket) ?? null,
    storagePath: readString(item.storagePath) ?? null,
    storageUrl: readString(item.storageUrl) ?? null,
    format: readString(item.format) ?? null,
    // Survives a reload: without it the join key is dropped on restore.
    sceneIndex: readNumber(item.sceneIndex) ?? null,
  }));
}

/**
 * The snapshot is the authority for a draft's media EXCEPT for the durable pair
 * (bucket + storage path). A snapshot is written once, at generation time, and it
 * carries the signed URL that was live then; content_json carries the bucket+path
 * that never expires. Picking one source wholesale meant a snapshot with any media
 * key at all shadowed the durable pair for good — so once its signed URL expired,
 * nothing could re-sign it and the draft rendered a broken image permanently.
 * Take the pair from content_json when the snapshot has no bucket of its own.
 */
function mergeDurableMediaPair(snapshotValue: unknown, placementValue: unknown): unknown {
  const snapshot = asRecord(snapshotValue);
  if (Object.keys(snapshot).length === 0) return placementValue;

  const placement = asRecord(placementValue);
  const durableBucket = readString(placement.bucket);
  const durablePath = readString(placement.url);
  if (readString(snapshot.bucket) || !durableBucket || !durablePath) return snapshotValue;

  return { ...snapshot, bucket: durableBucket, url: durablePath };
}

function restoreMediaSuggestion(value: unknown): OrganicCalendarDraft['mediaSuggestion'] {
  const obj = asRecord(value);
  if (Object.keys(obj).length === 0) return undefined;
  return {
    provider: readString(obj.provider) ?? null,
    model: readString(obj.model) ?? null,
    kind: readString(obj.kind) ?? null,
    prompt: readString(obj.prompt) ?? null,
    width: readNumber(obj.width) ?? null,
    height: readNumber(obj.height) ?? null,
    assetUrl: readString(obj.assetUrl) ?? readString(obj.url) ?? readString(obj.signedUrl) ?? null,
    // The durable pair (bucket + storage path). Keep them: they are what lets a scheduled
    // publish re-stage the media days later, long after any signed URL has expired.
    url: readString(obj.url) ?? null,
    bucket: readString(obj.bucket) ?? null,
    signedUrl: readString(obj.signedUrl) ?? null,
    // Preserve mediaStatus so a 'user_supplied' attach/apply survives the round-trip
    // — both the attach-wins guard and the refetch-merge protection key off it.
    mediaStatus: (readString(obj.mediaStatus) ?? undefined) as NonNullable<
      OrganicCalendarDraft['mediaSuggestion']
    >['mediaStatus'],
    textReady: typeof obj.textReady === 'boolean' ? obj.textReady : null,
    blueprintReady: typeof obj.blueprintReady === 'boolean' ? obj.blueprintReady : null,
    previewRevision: readString(obj.previewRevision) ?? null,
    ugc: organicUgcSpecSchema.safeParse(obj.ugc).data ?? null,
    alt: readString(obj.alt) ?? null,
    hyperframe: restoreHyperframe(obj.hyperframe) ?? null,
    reel: restoreReel(obj.reel) ?? null,
    storyboard: restoreStoryboard(obj.storyboard),
    // assetBase64 intentionally excluded — too large for Supabase round-trips
    assets: asArray(obj.assets)
      .filter((a): a is Record<string, unknown> =>
        Boolean(a && typeof a === 'object' && !Array.isArray(a)),
      )
      .map((item) => ({
        role: readString(item.role) ?? null,
        order: readNumber(item.order) ?? null,
        provider: readString(item.provider) ?? null,
        model: readString(item.model) ?? null,
        prompt: readString(item.prompt) ?? null,
        width: readNumber(item.width) ?? null,
        height: readNumber(item.height) ?? null,
        // Carry the slide's own URLs through. Dropping them left a refetched carousel with
        // slides that had no addressable media at all — the publish body could not name them,
        // so the post went out as a single image.
        url: readString(item.url) ?? null,
        assetUrl: readString(item.assetUrl) ?? null,
        signedUrl: readString(item.signedUrl) ?? null,
        bucket: readString(item.bucket) ?? null,
        // assetBase64 intentionally excluded — too large for Supabase round-trips
        mimeType: readString(item.mimeType) ?? null,
        error: readString(item.error) ?? null,
      })),
  };
}

function restorePublishingAssets(
  value: unknown,
  fallbackBucket: string | null,
): OrganicCalendarDraft['publishingAssets'] {
  const arr = asArray(value).filter((a): a is Record<string, unknown> =>
    Boolean(a && typeof a === 'object' && !Array.isArray(a)),
  );
  if (arr.length === 0) return undefined;
  return arr.map((item) => ({
    role: readString(item.role) ?? 'primary',
    kind: readString(item.kind) === 'video' ? ('video' as const) : ('image' as const),
    slideIndex: readNumber(item.slideIndex) ?? undefined,
    assetId: readString(item.assetId) ?? null,
    // Rows persisted without their own bucket (legacy single-image realizes,
    // restored with storageUrl: '') inherit the draft's durable mediaSuggestion
    // bucket so they can still enter the preview's re-sign filter.
    bucket: readString(item.bucket) ?? fallbackBucket,
    storagePath: readString(item.storagePath) ?? '',
    storageUrl: readString(item.storageUrl) ?? '',
    mimeType: readString(item.mimeType) ?? undefined,
    width: readNumber(item.width) ?? undefined,
    height: readNumber(item.height) ?? undefined,
  }));
}

function restoreHashtags(value: unknown): OrganicCalendarDraft['hashtags'] {
  const obj = asRecord(value);
  if (Object.keys(obj).length === 0) return undefined;
  const high = readStringArray(obj.high);
  const medium = readStringArray(obj.medium);
  const low = readStringArray(obj.low);
  if (high.length === 0 && medium.length === 0 && low.length === 0) return undefined;
  return { high, medium, low };
}

function restoreAssetHints(value: unknown): OrganicCalendarDraft['assetHints'] {
  const arr = asArray(value).filter((a): a is Record<string, unknown> =>
    Boolean(a && typeof a === 'object' && !Array.isArray(a)),
  );
  if (arr.length === 0) return undefined;
  return arr.map((item) => ({
    role: readString(item.role) ?? '',
    suggestion: readString(item.suggestion) ?? '',
  }));
}

export type PersistedOrganicDraftRow = {
  id: string;
  /** The row's platform column — what it publishes on. */
  platform?: string | null;
  status: string | null;
  scheduled_date: string | null;
  slot_data: unknown;
  platform_account_id: string | null;
  platform_post_id?: string | null;
  instagram_post_id?: string | null;
  updated_at?: string | null;
  // Backend-generated drafts (createPost + bulk) carry the rich content here
  // (the CalendarPlacement) rather than in slot_data.draftSnapshot.
  content_json?: unknown;
  // Non-null for drafts that belong to a bulk plan — the "planned" provenance tag.
  content_plan_id?: string | null;
  // Authoritative enrichment ladder stamped by the backend on every persist.
  // Legacy rows (pre-column) are null; we derive a fallback from content_json.
  media_stage?: string | null;
  // Immutable per-brand identity (UNIQUE (brand_id, client_key)). Legacy rows are
  // null; we fall back to the snapshot/row id when mapping.
  client_key?: string | null;
  // Shared by every sibling row of a fanned-out multi-platform post. Null for the
  // ordinary single-platform case — a group of one.
  group_id?: string | null;
  // Set by the Backend's list (not a column) when the payment lock holds the post: the words
  // the planner shows in place of the status, already in the caller's role.
  publish_pause?: unknown;
};

/**
 * The least a list row must be before the mapper reads it: an object with a non-empty string
 * id. The list is untrusted JSON, and one row that is `null`, a string or id-less must cost
 * that row, never the brand's whole calendar.
 */
export function isPersistedDraftRowLike(value: unknown): value is PersistedOrganicDraftRow {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const id = (value as { id?: unknown }).id;
  return typeof id === 'string' && id.length > 0;
}

export type PersistedDraftWritePayload = {
  brand_id: string;
  // First-class platform keying column (mirrors the backend persist path) so the
  // planner can key drafts by (brand_id, platform, scheduled_date).
  platform: string;
  platform_account_id: string;
  status: PersistedDraftStatus;
  scheduled_date: string | null;
  slot_data: Record<string, unknown>;
  // Canonical per-brand identity for UPSERT (brand_id, client_key) — keeps the
  // autosave from inserting a second row for the same logical draft.
  client_key: string;
  /**
   * The chosen moment was already past, so `scheduled_date` was floored forward to
   * now + guard. Not a column: the caller tells the user their post moved.
   */
  scheduledDateFloored: boolean;
};

export type PersistedCalendarEntry = {
  dayId: string;
  draft: OrganicCalendarDraft;
};

const FALLBACK_PLATFORM: OrganicPlatformKey = 'instagram';
const UNASSIGNED_PLATFORM_ACCOUNT_ID = 'unassigned';
const PERSISTABLE_STATUS_SET = new Set<PersistedDraftStatus>([
  'draft',
  'scheduled',
  'published',
  'failed',
  'placeholder',
]);

function asRecord(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
  return value as Record<string, unknown>;
}

function readString(value: unknown): string | null {
  return typeof value === 'string' && value.trim().length > 0 ? value : null;
}

function readStringArray(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.filter((item): item is string => typeof item === 'string' && item.trim().length > 0);
}

function readNumber(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

function normalizeLocalStatus(status: OrganicDraftStatus): PersistedDraftStatus {
  if (status === 'streaming') return 'draft';
  if (
    status === 'draft' ||
    status === 'scheduled' ||
    status === 'published' ||
    status === 'failed' ||
    status === 'placeholder'
  ) {
    return status;
  }
  return 'draft';
}

export function normalizePersistedStatus(status: unknown): PersistedDraftStatus {
  if (typeof status === 'string' && PERSISTABLE_STATUS_SET.has(status as PersistedDraftStatus)) {
    return status as PersistedDraftStatus;
  }
  return 'draft';
}

function normalizePlatform(value: unknown): OrganicPlatformKey {
  if (typeof value === 'string' && isOrganicPlatformKey(value)) {
    return value;
  }
  return FALLBACK_PLATFORM;
}

/**
 * The chip label a stored instant reads as, in the viewer's zone.
 *
 * This replaces a regex that sliced the ISO string's literal `HH:MM` — i.e. read a
 * UTC wall clock — so every draft stored as a `+00` timestamptz rendered in the
 * wrong zone, and a midnight one rendered as the reported "12:00 AM".
 */
function timeLabelFromInstant(iso: string | null, timeZone?: string | null): string | null {
  if (!iso) return null;
  const timeOfDay = plannerTimeOfDayInZone(iso, timeZone);
  return timeOfDay ? toPlannerTimeLabel(timeOfDay) : null;
}

/** A stored canonical `HH:mm` as the chip label, or null when there isn't one. */
function toPlannerTimeLabelOrNull(timeOfDay: string | null): string | null {
  if (!timeOfDay) return null;
  return parsePlannerTimeOfDay(timeOfDay) ? toPlannerTimeLabel(timeOfDay) : null;
}

function mapSlotDataDraftId(slotData: Record<string, unknown>, rowId: string): string {
  return (
    readString(slotData.placementId) ?? readString(asRecord(slotData.draftSnapshot).id) ?? rowId
  );
}

/**
 * Resolve the calendar day a persisted row belongs on, across every persist
 * shape (manual slot_data, generated content_json, raw scheduled_date). Rows with
 * no resolvable date (a null scheduled_date from an agent/bulk write) collapse to
 * the UNSCHEDULED sentinel so they surface in the list instead of vanishing.
 *
 * `timeZone` is the planner's (brand) zone: agent/MCP rows carry no zone of their
 * own, and reading them in the browser's put a 6 PM Mexico City post on the next
 * day for anyone not sitting in that zone.
 */
export function resolvePersistedRowDayId(
  row: PersistedOrganicDraftRow,
  timeZone?: string | null,
): string {
  const slotData = asRecord(row.slot_data);
  const scheduleData = asRecord(slotData.schedule);
  const placementSchedule = asRecord(asRecord(row.content_json).schedule);
  const scheduledIso = readString(row.scheduled_date);
  return (
    readString(slotData.dayId) ??
    readString(scheduleData.dayId) ??
    // The instant before content_json's dayId: several backend writers derive that
    // dayId as `scheduledAt.slice(0, 10)` — a UTC day — so every post at or after
    // 6 PM in Mexico City (00:00Z) was filed under tomorrow.
    (scheduledIso
      ? plannerDayIdInZone(scheduledIso, readString(slotData.timeZone) ?? timeZone)
      : null) ??
    readString(placementSchedule.dayId) ??
    UNSCHEDULED_DAY_ID
  );
}

export function isDayIdInWeekRange(dayId: string, weekStartId: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dayId) || !/^\d{4}-\d{2}-\d{2}$/.test(weekStartId)) {
    return false;
  }

  const [year, month, day] = dayId.split('-').map(Number);
  const [weekYear, weekMonth, weekDay] = weekStartId.split('-').map(Number);
  const currentUtc = Date.UTC(year, month - 1, day);
  const weekUtc = Date.UTC(weekYear, weekMonth - 1, weekDay);
  const diffDays = Math.floor((currentUtc - weekUtc) / 86_400_000);
  return diffDays >= 0 && diffDays <= 6;
}

/**
 * The instant a draft's `(day, chip time)` pair names — never a bare calendar day.
 *
 * `scheduled_date` is a full `timestamptz` written verbatim. Writing `dayId` alone
 * let Postgres coerce it to midnight UTC, which discarded the time the user chose
 * on every autosave tick and made the panel render the draft back as "12:00 AM".
 * Composing here, with the same contracts function the reschedule gesture uses,
 * makes the two writers idempotent with respect to each other.
 */
function persistedScheduledDate(args: {
  dayId: string;
  timeLabel?: string | null;
  timeZone?: string | null;
  status: PersistedDraftStatus;
}): { scheduledDate: string; floored: boolean } {
  const timeOfDay = parsePlannerTimeOfDay(args.timeLabel);
  const composed = plannerInstantFromDayTime({
    dayId: args.dayId,
    timeOfDay: timeOfDay ? formatPlannerTimeOfDay(timeOfDay) : PLANNER_DEFAULT_TIME_OF_DAY,
    timeZone: args.timeZone,
  });
  // An unparseable day id is not a schedule we can improve on; keep the old
  // behaviour rather than inventing an instant.
  if (!composed) return { scheduledDate: args.dayId, floored: false };
  // The future floor exists to stop the publish poller firing the instant a row
  // lands, so it applies ONLY to a status that arms the poller. Flooring a plain
  // draft would silently relocate every past-dated draft to today — a user
  // backfilling last month's calendar would watch their work jump forward.
  if (args.status !== 'scheduled') return { scheduledDate: composed, floored: false };
  const scheduledDate = applyPlannerFutureFloor(composed);
  return { scheduledDate, floored: Date.parse(scheduledDate) !== Date.parse(composed) };
}

export function buildPersistedDraftPayload(args: {
  brandId: string;
  weekStartId: string;
  dayId: string;
  draft: OrganicCalendarDraft;
  platformAccountIds?: Partial<Record<OrganicPlatformKey, string>>;
  /** IANA zone the chip's time-of-day is read in. Defaults to the browser's. */
  timeZone?: string | null;
}): PersistedDraftWritePayload {
  const { brandId, weekStartId, dayId, draft, platformAccountIds = {}, timeZone } = args;
  const primaryPlatform = normalizePlatform(draft.platforms[0]);
  const platformAccountId =
    draft.targetAccountId ?? platformAccountIds[primaryPlatform] ?? UNASSIGNED_PLATFORM_ACCOUNT_ID;

  const status = normalizeLocalStatus(draft.status);
  // The row it was read from never goes back into that row; nor do the platform list, the
  // account and the group, which the row's own columns and its sibling rows hold (C2, A11).
  // Nor the payment lock's pause: the Backend reads it fresh on every list.
  const {
    planSource: _readFrom,
    platforms: _platforms,
    targetAccountId: _stamp,
    groupMembers: _members,
    publishPause: _pause,
    ...rest
  } = draft;
  const snapshot = { ...rest, status, backendDraftId: undefined };
  const resolvedTimeZone = resolvePlannerTimeZone(timeZone);
  const timeOfDay = parsePlannerTimeOfDay(draft.timeLabel);

  const schedule = persistedScheduledDate({
    dayId,
    timeLabel: draft.timeLabel,
    timeZone: resolvedTimeZone,
    status,
  });

  return {
    brand_id: brandId,
    platform: primaryPlatform,
    platform_account_id: platformAccountId,
    status,
    scheduled_date: schedule.scheduledDate,
    scheduledDateFloored: schedule.floored,
    // Stable identity == the draft's minted clientKey (fallback to its local id for
    // legacy drafts created before clientKey existed).
    client_key: draft.clientKey ?? draft.id,
    slot_data: {
      placementId: draft.id,
      weekStart: weekStartId,
      dayId,
      timeLabel: draft.timeLabel,
      // Canonical HH:mm beside the display label, so a re-read never has to infer
      // the time by slicing an ISO string (which reads a UTC wall clock).
      timeOfDay: timeOfDay ? formatPlannerTimeOfDay(timeOfDay) : null,
      timeZone: resolvedTimeZone,
      platform: primaryPlatform,
      // First-class: the enrichment ladder's generate-copy route grounds generation on
      // this trend. It must not have to reach into draftSnapshot, a frontend blob.
      trendId: draft.seedTrendId ?? null,
      draftSnapshot: snapshot,
      caption: draft.captionPreview,
      title: draft.title,
    },
  };
}

/**
 * Reconcile a server-authoritative day set with the local one WITHOUT dropping
 * in-flight local drafts. A freshly-constructed manual draft lives only in the
 * local store until the debounced autosave inserts it (~500ms); a refetch in that
 * window must not wipe it. We preserve only NEVER-persisted local drafts (no
 * backendDraftId) that the server hasn't echoed yet — a draft that already has a
 * backendDraftId but is absent from the server was deleted/out-of-range, so it is
 * intentionally NOT resurrected. A never-persisted draft on a day the server
 * scaffold doesn't yet cover (e.g. a manual draft on a far day, created before
 * its autosave landed) carries over on a re-created day so the refetch can't wipe
 * in-flight work.
 */
export function mergeUnsavedLocalDrafts(
  serverDays: OrganicCalendarDay[],
  localDays: OrganicCalendarDay[],
): OrganicCalendarDay[] {
  // Index server rows on EVERY identity axis. A logical draft can appear locally
  // as an optimistic copy whose `id` differs from the server row's mapped id; the
  // canonical link is `clientKey`. Deduping by id alone let the optimistic copy
  // survive and the autosave re-INSERT it — the duplicate-posts bug.
  const serverDraftIds = new Set<string>();
  const serverBackendIds = new Set<string>();
  const serverClientKeys = new Set<string>();
  serverDays.forEach((day) =>
    day.slots.forEach((slot) => {
      serverDraftIds.add(slot.id);
      if (slot.backendDraftId) serverBackendIds.add(slot.backendDraftId);
      if (slot.clientKey) serverClientKeys.add(slot.clientKey);
    }),
  );

  // A draft the user gave their own creative (AI Studio apply / manual attach) is
  // marked 'user_supplied'. The server row for an agent draft still carries the
  // OLD generated creative, so a refetch would clobber the applied one. Keep the
  // local user-supplied media (keyed on every identity axis) and splice it back
  // onto the matching server slot so the applied creative does not flicker away.
  // A member row's own draft counts too: a creative applied on the TikTok frame is that row's.
  const userSuppliedLocal = new Map<string, OrganicCalendarDraft>();
  for (const localDay of localDays) {
    for (const draft of localDay.slots.flatMap(groupMemberDrafts)) {
      if (draft.mediaSuggestion?.mediaStatus !== 'user_supplied') continue;
      if (draft.backendDraftId) userSuppliedLocal.set(draft.backendDraftId, draft);
      if (draft.clientKey) userSuppliedLocal.set(draft.clientKey, draft);
    }
  }
  const withLocalMedia = (slot: OrganicCalendarDraft): OrganicCalendarDraft => {
    const local =
      (slot.backendDraftId ? userSuppliedLocal.get(slot.backendDraftId) : undefined) ??
      (slot.clientKey ? userSuppliedLocal.get(slot.clientKey) : undefined);
    if (!local) return slot;
    return {
      ...slot,
      mediaSuggestion: local.mediaSuggestion,
      publishingAssets: local.publishingAssets,
      mediaCount: local.mediaCount,
    };
  };
  const preserveUserSuppliedMedia = (slot: OrganicCalendarDraft): OrganicCalendarDraft => {
    const card = withLocalMedia(slot);
    if (!card.groupMembers?.some((member) => member.draft)) return card;
    return {
      ...card,
      groupMembers: card.groupMembers.map((member) =>
        member.draft ? { ...member, draft: withLocalMedia(member.draft) } : member,
      ),
    };
  };
  const serverDaysWithLocalMedia =
    userSuppliedLocal.size === 0
      ? serverDays
      : serverDays.map((day) => ({ ...day, slots: day.slots.map(preserveUserSuppliedMedia) }));

  const unsavedByDayId = new Map<string, OrganicCalendarDraft[]>();
  for (const localDay of localDays) {
    for (const draft of localDay.slots) {
      if (draft.backendDraftId) continue;
      if (serverDraftIds.has(draft.id)) continue;
      // Already represented server-side under the canonical key — not unsaved.
      if (draft.clientKey && serverClientKeys.has(draft.clientKey)) continue;
      if (draft.clientKey && serverBackendIds.has(draft.clientKey)) continue;
      const pending = unsavedByDayId.get(localDay.id) ?? [];
      pending.push(draft);
      unsavedByDayId.set(localDay.id, pending);
    }
  }

  if (unsavedByDayId.size === 0) return serverDaysWithLocalMedia;

  const serverDayIds = new Set(serverDaysWithLocalMedia.map((day) => day.id));
  const merged = serverDaysWithLocalMedia.map((day) => {
    const pending = unsavedByDayId.get(day.id);
    return pending ? { ...day, slots: [...day.slots, ...pending] } : day;
  });

  const localById = new Map(localDays.map((day) => [day.id, day]));
  for (const [dayId, pending] of unsavedByDayId) {
    if (serverDayIds.has(dayId)) continue;
    const base = localById.get(dayId);
    merged.push(
      base ? { ...base, slots: [...pending] } : { ...makeCalendarDay(dayId), slots: [...pending] },
    );
  }
  return merged;
}

// Server-owned provenance. The agent/MCP pre-mint writes origin at slot_data.origin
// (top level); the manual flow writes it under draftSnapshot.origin. 'mcp' collapses
// to 'agent' — both are server-owned (the browser autosave must never write them).
function resolveDraftOrigin(value: unknown): OrganicCalendarDraft['origin'] {
  if (value === 'manual') return 'manual';
  if (value === 'agent' || value === 'mcp') return 'agent';
  return undefined;
}

function resolveMediaStage(
  columnValue: string | null | undefined,
  placement: Record<string, unknown>,
): OrganicMediaStage {
  return resolveOrganicMediaStage(
    columnValue,
    placement as Parameters<typeof resolveOrganicMediaStage>[1],
  );
}

// The contracts platform order, so a card's badges do not reshuffle between refetches
// (Supabase does not promise a stable row order).
function platformRank(platform: OrganicPlatformKey): number {
  const index = (PUBLISH_PLATFORM_ORDER as readonly string[]).indexOf(platform);
  return index === -1 ? PUBLISH_PLATFORM_ORDER.length : index;
}

/**
 * The source row of a group, if it can be identified.
 *
 * Fan-out gives siblings a derived key (`<sourceClientKey>::<platform>`) and leaves the
 * source's bare — so the member whose key carries no sibling suffix IS the source. It is
 * the right representative: the frontend autosave keys on the source's client_key, so
 * collapsing onto a sibling would make every autosave write to the wrong row.
 */
function findGroupSourceEntry(entries: PersistedCalendarEntry[]): PersistedCalendarEntry {
  const source = entries.find(
    (entry) => !entry.draft.clientKey || parseSiblingClientKey(entry.draft.clientKey) === null,
  );
  return source ?? entries[0];
}

/**
 * Collapse fanned-out sibling rows into ONE calendar entry per group.
 *
 * A multi-platform post is N rows sharing a `group_id`; without this the planner renders
 * N identical cards. The card is the source row's draft with the members' platforms as its
 * `platforms`; every other member keeps its own mapped draft in `groupMembers[].draft`, which
 * is what the frame for that platform shows and edits.
 *
 * Grouping is keyed on `(dayId, groupId)`, never `groupId` alone. Siblings can be
 * rescheduled apart, and a group spanning two days is genuinely two cards — merging them
 * would make one of the days silently lose its post.
 */
// The store addresses a member by its draft id, so it must not collide with the card's
// (legacy siblings copied the source's placement id).
function memberDraft(
  draft: OrganicCalendarDraft,
  card: OrganicCalendarDraft,
): OrganicCalendarDraft {
  return draft.id === card.id ? { ...draft, id: `${card.id}::${draft.platforms[0]}` } : draft;
}

export function collapseDraftGroups(entries: PersistedCalendarEntry[]): PersistedCalendarEntry[] {
  const groups = new Map<string, PersistedCalendarEntry[]>();
  for (const entry of entries) {
    const groupId = entry.draft.groupId;
    if (!groupId) continue;
    const key = `${entry.dayId}::${groupId}`;
    const bucket = groups.get(key) ?? [];
    bucket.push(entry);
    groups.set(key, bucket);
  }

  const collapsedByEntry = new Map<PersistedCalendarEntry, PersistedCalendarEntry>();
  const absorbed = new Set<PersistedCalendarEntry>();

  for (const members of groups.values()) {
    if (members.length < 2) continue;

    const source = findGroupSourceEntry(members);
    const groupMembers = members
      .flatMap((entry) =>
        (entry.draft.groupMembers ?? []).map((member) =>
          entry === source ? member : { ...member, draft: memberDraft(entry.draft, source.draft) },
        ),
      )
      .sort((a, b) => platformRank(a.platform) - platformRank(b.platform));

    const platforms: OrganicPlatformKey[] = [];
    for (const member of groupMembers) {
      if (!platforms.includes(member.platform)) platforms.push(member.platform);
    }

    collapsedByEntry.set(source, {
      dayId: source.dayId,
      draft: { ...source.draft, platforms, groupMembers },
    });
    for (const entry of members) {
      if (entry !== source) absorbed.add(entry);
    }
  }

  return entries
    .filter((entry) => !absorbed.has(entry))
    .map((entry) => collapsedByEntry.get(entry) ?? entry);
}

/** The Backend's `publish_pause`, or undefined for anything that is not one. */
function readPublishPause(value: unknown): PlannerPublishPause | undefined {
  const pause = asRecord(value);
  const label = readString(pause.label);
  if (!label) return undefined;
  if (pause.state !== 'paused' && pause.state !== 'needs_new_time') return undefined;
  const short = readString(pause.short);
  return short ? { state: pause.state, label, short } : { state: pause.state, label };
}

export function mapPersistedRowToCalendarEntry(
  row: PersistedOrganicDraftRow,
  days: OrganicCalendarDay[],
  /** The planner's (brand) zone, for rows that stored none of their own. */
  timeZone?: string | null,
): PersistedCalendarEntry | null {
  if (!row.id) return null;

  const slotData = asRecord(row.slot_data);
  const generation = asRecord(slotData.generation);
  const inspiration = asRecord(generation.competitorInspiration);
  const snapshot = asRecord(slotData.draftSnapshot);
  // Backend-generated drafts (createPost + bulk) have no draftSnapshot; their
  // content lives in content_json (the CalendarPlacement). Resolve from both
  // shapes so generated content places on the grid instead of being dropped.
  const placement = asRecord(row.content_json);
  const placementContent = asRecord(placement.content);
  const placementCopy = asRecord(placement.copy);
  const placementPlatform = asRecord(placement.platform);
  const placementCreative = asRecord(placement.creative);
  const placementSchedule = asRecord(placement.schedule);
  const scheduledIso = readString(row.scheduled_date);

  const rowTimeZone = readString(slotData.timeZone) ?? timeZone;
  const dayId = resolvePersistedRowDayId(row, timeZone);
  const day = days.find((item) => item.id === dayId);
  if (!day) return null;
  const isUnscheduled = dayId === UNSCHEDULED_DAY_ID;

  // One row, one platform: the column, then what older rows stamped in slot_data. A browser
  // platform list (`draftSnapshot.platforms`) is never read — the group's rows are the list.
  const platform = normalizePlatform(
    readString(row.platform) ??
      readString(asRecord(slotData.platform).name) ??
      slotData.platform ??
      placementPlatform.name,
  );
  const stamp = readString(row.platform_account_id);
  const accountId = stamp && stamp !== UNASSIGNED_PLATFORM_ACCOUNT_ID ? stamp : null;

  const draftId = mapSlotDataDraftId(slotData, row.id);
  const status = normalizePersistedStatus(row.status);
  const clientKey = readString(row.client_key) ?? readString(snapshot.clientKey) ?? draftId;
  const groupId = readString(row.group_id) ?? null;

  const mediaSuggestion = restoreMediaSuggestion(
    mergeDurableMediaPair(snapshot.mediaSuggestion, placementCreative.mediaSuggestion),
  );

  const draft: OrganicCalendarDraft = {
    id: draftId,
    backendDraftId: row.id,
    updatedAt: readString(row.updated_at) ?? null,
    // Canonical identity from the column (fallback: snapshot, else the local id).
    clientKey,
    groupId,
    // A group of one until collapseDraftGroups merges the siblings. Stamping it here
    // (rather than only on grouped rows) is what lets every consumer read groupMembers
    // without a "not grouped" branch.
    groupMembers: [{ backendDraftId: row.id, platform, status, clientKey, accountId }],
    title:
      readString(snapshot.title) ??
      readString(slotData.title) ??
      readString(placementContent.titleTopic) ??
      // An approved plan placement carries only its brief until copy is written.
      readString(slotData.brief) ??
      'Saved draft',
    summary: readString(snapshot.summary) ?? '',
    // content_json-first, matching the caption's ordering and for the same reason:
    // it is the column the field-edit route writes, so it is where a user's chosen
    // time actually lives. The slot/snapshot values are older browser-authored
    // echoes; the instant is the last resort and is read in the viewer's zone.
    timeLabel:
      toPlannerTimeLabelOrNull(readString(placementSchedule.timeOfDay)) ??
      toPlannerTimeLabelOrNull(readString(slotData.timeOfDay)) ??
      readString(slotData.timeLabel) ??
      readString(snapshot.timeLabel) ??
      timeLabelFromInstant(scheduledIso, rowTimeZone) ??
      day.suggestedTimes[0] ??
      toPlannerTimeLabel(PLANNER_DEFAULT_TIME_OF_DAY),
    dateLabel: isUnscheduled ? '' : `${day.label}, ${day.dateLabel}`,
    needsScheduleTime: !scheduledIso && status !== 'published',
    status,
    mediaStage: resolveMediaStage(row.media_stage, placement),
    // "Does a caption exist", not "does content_json exist". The old predicate was
    // the latter, so a hand-typed caption (which lands in slot_data on a legacy
    // manual row) left the COPY chip unchecked, while a media-only attach checked it
    // with no copy written at all. The second clause covers those legacy rows.
    hasCopy: plannerDraftHasCopy(placement) || readString(slotData.caption) !== null,
    platforms: [platform],
    contentPlanId: readString(row.content_plan_id) ?? null,
    brief: readString(slotData.brief) ?? undefined,
    // The publisher's own order (snapshot first): a format edit rewrites the snapshot's format
    // too, and reading content first previewed a format the post would not go out as.
    format: draftFormatCandidates(row)[0] ?? 'Post',
    objective: readString(snapshot.objective) ?? readString(placementContent.objective) ?? 'Draft',
    // content_json-first: it is canonical for copy — the publisher and the
    // scheduled worker read it, and planner manual edits persist there. The
    // snapshot/slot values are older echoes kept only as fallbacks.
    captionPreview:
      readString(placementCopy.caption) ??
      readString(snapshot.captionPreview) ??
      readString(slotData.caption) ??
      '',
    tags: readStringArray(snapshot.tags),
    mediaCount: readNumber(snapshot.mediaCount) ?? 1,
    seedTrendId: readString(snapshot.seedTrendId) ?? undefined,
    inspirationSourceUrl:
      generation.source === 'competitor_inspiration'
        ? (readString(inspiration.permalink) ?? undefined)
        : undefined,
    origin: resolveDraftOrigin(snapshot.origin ?? slotData.origin),
    targetAccountId: accountId ?? undefined,
    creativeIdea: readString(snapshot.creativeIdea) ?? undefined,
    titleTopic: readString(snapshot.titleTopic) ?? undefined,
    target: readString(snapshot.target) ?? undefined,
    tone: readString(snapshot.tone) ?? undefined,
    cta: readString(snapshot.cta) ?? undefined,
    generationError: readString(snapshot.generationError) ?? undefined,
    publishError: readString(placement.publishError) ?? undefined,
    publishErrorCode: readString(placement.publishErrorCode) ?? undefined,
    publishFailure: publishFailureNoticeSchema.safeParse(placement.publishFailure).data,
    deliveryConfirmation: deliveryConfirmationSchema.safeParse(placement.deliveryConfirmation).data,
    publishPause: readPublishPause(row.publish_pause),
    liveOrigin: readPlannerLiveOrigin(placement) ?? undefined,
    platform_post_id: readString(row.platform_post_id) ?? null,
    instagram_post_id:
      readString(snapshot.instagram_post_id) ?? readString(row.instagram_post_id) ?? null,
    creativeDirectionPrompt:
      readString(placementCreative.creativeDirectionPrompt) ??
      readString(snapshot.creativeDirectionPrompt) ??
      undefined,
    thumbnailPrompt: readString(snapshot.thumbnailPrompt) ?? undefined,
    location: readString(snapshot.location) ?? undefined,
    slideCount: readNumber(snapshot.slideCount) ?? undefined,
    adjusted: typeof snapshot.adjusted === 'boolean' ? snapshot.adjusted : undefined,
    generationAttempts: readNumber(snapshot.generationAttempts) ?? undefined,
    mediaSuggestion,
    // content_json first: it is what the field route writes and the publisher sends. A
    // snapshot's media differing from it previewed one image and posted another; the snapshot
    // stays only for legacy rows with no content_json media, which the plan reports missing.
    publishingAssets: restorePublishingAssets(
      asArray(placement.publishingAssets).length > 0
        ? placement.publishingAssets
        : snapshot.publishingAssets,
      mediaSuggestion?.bucket ?? null,
    ),
    // Agent drafts have no draftSnapshot — their copy lives in content_json. Reading only the
    // snapshot is why they published with a caption but no hashtag block.
    hashtags: restoreHashtags(placementCopy.hashtags) ?? restoreHashtags(snapshot.hashtags),
    assetHints: restoreAssetHints(snapshot.assetHints),
    publishOptions: publishOptionsByPlatformSchema.safeParse(placement.publishOptions).data,
  };

  return {
    dayId,
    draft: {
      ...draft,
      planSource: publishPlanSource(
        { id: row.id, content_json: row.content_json ?? null, slot_data: row.slot_data },
        draft,
      ),
    },
  };
}
